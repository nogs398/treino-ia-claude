import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import type { Supabase } from "../supabase/server";

export const SYSTEM_NOTE_PREFIX = "[Sistema]";

export interface StoredMessage {
  id: string;
  role: "user" | "assistant";
  content: Anthropic.ContentBlockParam[];
  created_at: string;
}

/** Carrega o histórico em formato aceito pela API (começando em uma mensagem de texto do usuário). */
export async function loadHistory(supabase: Supabase, conversationId: string, maxMessages = 40) {
  const { data } = await supabase
    .from("ai_messages")
    .select("id, role, content, created_at")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .limit(maxMessages);
  const rows = ((data ?? []) as StoredMessage[]).reverse();

  // Não pode começar com tool_result órfão nem com mensagem do assistente
  while (rows.length && (rows[0].role !== "user" || rows[0].content.some((b) => b.type === "tool_result"))) rows.shift();

  // Junta mensagens consecutivas do mesmo papel
  const merged: Anthropic.MessageParam[] = [];
  for (const r of rows) {
    const last = merged[merged.length - 1];
    if (last && last.role === r.role) {
      (last.content as Anthropic.ContentBlockParam[]).push(...r.content);
    } else {
      merged.push({ role: r.role, content: [...r.content] });
    }
  }

  // Remove tool_use sem tool_result correspondente (ex.: requisição interrompida)
  for (let i = 0; i < merged.length; i++) {
    const m = merged[i];
    if (m.role !== "assistant") continue;
    const blocks = m.content as Anthropic.ContentBlockParam[];
    const next = merged[i + 1];
    const answered = new Set(
      next ? (next.content as Anthropic.ContentBlockParam[]).flatMap((b) => (b.type === "tool_result" ? [b.tool_use_id] : [])) : [],
    );
    const kept = blocks.filter((b) => b.type !== "tool_use" || answered.has(b.id));
    m.content = kept.length ? kept : [{ type: "text", text: "(sem resposta)" }];
    if (next) {
      const keptIds = new Set(kept.flatMap((b) => (b.type === "tool_use" ? [b.id] : [])));
      next.content = (next.content as Anthropic.ContentBlockParam[]).filter((b) => b.type !== "tool_result" || keptIds.has(b.tool_use_id));
      if ((next.content as Anthropic.ContentBlockParam[]).length === 0) next.content = [{ type: "text", text: "(continuar)" }];
    }
  }
  return merged;
}

export async function saveMessage(
  supabase: Supabase,
  userId: string,
  conversationId: string,
  role: "user" | "assistant",
  content: Anthropic.ContentBlockParam[],
) {
  const { data, error } = await supabase
    .from("ai_messages")
    .insert({ user_id: userId, conversation_id: conversationId, role, content })
    .select("id, role, content, created_at")
    .single();
  if (error) throw new Error(error.message);
  return data as StoredMessage;
}

/** Remove campos que a API devolve mas não aceita de volta. */
export function toParam(blocks: Anthropic.ContentBlock[]): Anthropic.ContentBlockParam[] {
  return blocks.flatMap((b): Anthropic.ContentBlockParam[] => {
    if (b.type === "text") return [{ type: "text", text: b.text }];
    if (b.type === "tool_use") return [{ type: "tool_use", id: b.id, name: b.name, input: b.input }];
    return [];
  });
}
