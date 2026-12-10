import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { executeOperation, operationSchema } from "@/lib/ai/operations";
import { saveMessage, SYSTEM_NOTE_PREFIX } from "@/lib/ai/conversation";

const bodySchema = z.object({ decision: z.enum(["approve", "reject"]) });

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  const userId = auth.user.id;

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Requisição inválida" }, { status: 400 });

  // Trava atômica: só uma requisição consegue sair de "pending"
  const newStatus = parsed.data.decision === "approve" ? "executed" : "rejected";
  const { data: action } = await supabase
    .from("ai_pending_actions")
    .update({ status: newStatus, resolved_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "pending")
    .select("*")
    .maybeSingle();
  if (!action) return NextResponse.json({ error: "Proposta não encontrada ou já resolvida" }, { status: 409 });

  if (parsed.data.decision === "reject") {
    await saveMessage(supabase, userId, action.conversation_id, "user", [
      { type: "text", text: `${SYSTEM_NOTE_PREFIX} O usuário REJEITOU a proposta "${action.summary}". Nada foi alterado.` },
    ]);
    return NextResponse.json({ status: "rejected", action: { ...action } });
  }

  const ctx = { supabase, userId, source: "ai" as const, reason: action.reason ?? action.summary };
  const results: string[] = [];
  let failure: string | null = null;
  const opsParsed = z.array(operationSchema).safeParse(action.operations);
  if (!opsParsed.success) {
    failure = "Operações inválidas";
  } else {
    for (const op of opsParsed.data) {
      try {
        results.push(await executeOperation(ctx, op));
      } catch (err) {
        failure = err instanceof Error ? err.message : "Erro desconhecido";
        break;
      }
    }
  }

  const status = failure ? "failed" : "executed";
  const result = { applied: results, error: failure };
  const { data: updated } = await supabase
    .from("ai_pending_actions")
    .update({ status, result })
    .eq("id", id)
    .select("*")
    .single();

  const note = failure
    ? `${SYSTEM_NOTE_PREFIX} O usuário aprovou "${action.summary}", mas a execução FALHOU: ${failure}. Operações aplicadas antes da falha: ${results.join(" | ") || "nenhuma"}.`
    : `${SYSTEM_NOTE_PREFIX} O usuário APROVOU "${action.summary}". Alterações aplicadas: ${results.join(" | ")}.`;
  await saveMessage(supabase, userId, action.conversation_id, "user", [{ type: "text", text: note }]);

  revalidatePath("/", "layout");
  return NextResponse.json({ status, action: updated, note });
}
