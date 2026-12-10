import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getActivePlan, getProfile } from "@/lib/data";
import { buildSystemPrompt } from "@/lib/ai/system-prompt";
import { TOOLS, runTool } from "@/lib/ai/tools";
import { loadHistory, saveMessage, toParam, type StoredMessage } from "@/lib/ai/conversation";

export const maxDuration = 120;

const MODEL = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";
const MAX_TOOL_ROUNDS = 8;

const bodySchema = z.object({
  conversationId: z.string().uuid().nullable().optional(),
  message: z.string().min(1).max(4000),
});

export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  const userId = auth.user.id;

  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ error: "ANTHROPIC_API_KEY não configurada no servidor." }, { status: 500 });
  }

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Requisição inválida" }, { status: 400 });
  const { message } = parsed.data;

  // Conversa
  let conversationId = parsed.data.conversationId ?? null;
  if (conversationId) {
    const { data } = await supabase.from("ai_conversations").select("id").eq("id", conversationId).maybeSingle();
    if (!data) return NextResponse.json({ error: "Conversa não encontrada" }, { status: 404 });
  } else {
    const { data, error } = await supabase
      .from("ai_conversations")
      .insert({ user_id: userId, title: message.slice(0, 60) })
      .select("id")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    conversationId = data.id as string;
  }

  // Contexto
  const [profile, plan, memoriesRes, lastSessionRes, history] = await Promise.all([
    getProfile(supabase, userId),
    getActivePlan(supabase),
    supabase.from("ai_memories").select("content").order("created_at", { ascending: true }).limit(50),
    supabase.from("workout_sessions").select("workout_name, started_at").order("started_at", { ascending: false }).limit(1).maybeSingle(),
    loadHistory(supabase, conversationId),
  ]);
  const last = lastSessionRes.data;
  const system = buildSystemPrompt({
    profile,
    plan,
    memories: (memoriesRes.data ?? []).map((m) => m.content),
    lastSessionSummary: last ? `${last.workout_name} em ${new Date(last.started_at).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}` : null,
  });

  const newMessages: StoredMessage[] = [];
  const pendingActionIds: string[] = [];

  const userBlocks: Anthropic.ContentBlockParam[] = [{ type: "text", text: message }];
  newMessages.push(await saveMessage(supabase, userId, conversationId, "user", userBlocks));

  // Junta com a última mensagem se ela também for do usuário (ex.: nota de aprovação)
  const messages: Anthropic.MessageParam[] = history;
  const lastMsg = messages[messages.length - 1];
  if (lastMsg?.role === "user") (lastMsg.content as Anthropic.ContentBlockParam[]).push(...userBlocks);
  else messages.push({ role: "user", content: userBlocks });

  const anthropic = new Anthropic();
  const tools: Anthropic.Tool[] = TOOLS.map((t, i) => (i === TOOLS.length - 1 ? { ...t, cache_control: { type: "ephemeral" } } : t));

  try {
    for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
      const response = await anthropic.messages.create({
        model: MODEL,
        max_tokens: 4096,
        system,
        tools,
        messages,
      });

      const assistantBlocks = toParam(response.content);
      if (assistantBlocks.length === 0) break;
      messages.push({ role: "assistant", content: assistantBlocks });
      newMessages.push(await saveMessage(supabase, userId, conversationId, "assistant", assistantBlocks));

      if (response.stop_reason !== "tool_use") break;

      const results: Anthropic.ToolResultBlockParam[] = [];
      for (const block of response.content) {
        if (block.type !== "tool_use") continue;
        try {
          const { result, pendingActionId } = await runTool(
            { supabase, userId, conversationId },
            block.name,
            (block.input ?? {}) as Record<string, unknown>,
          );
          if (pendingActionId) pendingActionIds.push(pendingActionId);
          results.push({ type: "tool_result", tool_use_id: block.id, content: JSON.stringify(result) });
        } catch (err) {
          results.push({
            type: "tool_result",
            tool_use_id: block.id,
            is_error: true,
            content: err instanceof Error ? err.message : "Erro ao executar ferramenta",
          });
        }
      }
      messages.push({ role: "user", content: results });
      newMessages.push(await saveMessage(supabase, userId, conversationId, "user", results));
    }
  } catch (err) {
    console.error("Claude API error", err);
    const msg = err instanceof Anthropic.APIError ? `Erro na IA (${err.status}): ${err.message}` : "Erro ao falar com a IA.";
    return NextResponse.json({ conversationId, messages: newMessages, pendingActions: [], error: msg }, { status: 502 });
  } finally {
    await supabase.from("ai_conversations").update({ updated_at: new Date().toISOString() }).eq("id", conversationId);
  }

  const { data: pendingActions } = pendingActionIds.length
    ? await supabase.from("ai_pending_actions").select("*").in("id", pendingActionIds)
    : { data: [] };

  return NextResponse.json({ conversationId, messages: newMessages, pendingActions: pendingActions ?? [] });
}
