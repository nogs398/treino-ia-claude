import Link from "next/link";
import { notFound } from "next/navigation";
import { PartyPopper, Trash2 } from "lucide-react";
import { requireUser } from "@/lib/supabase/server";
import { getExerciseSessions } from "@/lib/data";
import { PageHeader, Stat } from "@/components/ui";
import { durationMin, fmtDateTime, fmtKg } from "@/lib/format";
import { COMPARISON_LABEL, compare } from "@/lib/progress";
import { ConfirmButton } from "@/components/confirm-button";
import { deleteSessionAction } from "../../sessao/actions";

export default async function SessionDetail({ params, searchParams }: PageProps<"/historico/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase } = await requireUser();
  const { data: session } = await supabase.from("workout_sessions").select("*").eq("id", id).maybeSingle();
  if (!session) notFound();
  const { data: sets } = await supabase
    .from("set_logs")
    .select("exercise_id, exercise_name, set_number, reps, weight_kg, is_warmup, created_at")
    .eq("session_id", id)
    .order("created_at");

  const byEx = new Map<string, { name: string; sets: { set_number: number; reps: number; weight_kg: number; is_warmup: boolean }[] }>();
  for (const s of sets ?? []) {
    const cur: { name: string; sets: { set_number: number; reps: number; weight_kg: number; is_warmup: boolean }[] } = byEx.get(s.exercise_id) ?? { name: s.exercise_name, sets: [] };
    cur.sets.push({ ...s, weight_kg: Number(s.weight_kg) });
    byEx.set(s.exercise_id, cur);
  }

  // Comparação de cada exercício com a sessão anterior
  const comparisons = new Map<string, string>();
  await Promise.all(
    [...byEx.keys()].map(async (exId) => {
      const hist = await getExerciseSessions(supabase, exId);
      const idx = hist.findIndex((h) => h.session_id === id);
      if (idx >= 0) comparisons.set(exId, COMPARISON_LABEL[compare(hist[idx], hist[idx - 1])]);
    }),
  );

  const volume = (sets ?? []).filter((s) => !s.is_warmup).reduce((a, s) => a + s.reps * Number(s.weight_kg), 0);
  const mins = durationMin(session.started_at, session.finished_at);

  return (
    <>
      <PageHeader back="/historico" title={session.workout_name} subtitle={fmtDateTime(session.started_at)} />
      {sp.concluido && (
        <div className="card mb-4 flex items-center gap-3 border-accent/40 bg-accent/10">
          <PartyPopper className="text-accent" />
          <p className="text-sm">Treino salvo! Pergunte ao <Link href="/assistente" className="font-semibold text-accent underline">Coach IA</Link> como foi sua evolução.</p>
        </div>
      )}
      <div className="mb-5 grid grid-cols-3 gap-2">
        <Stat label="Séries" value={sets?.length ?? 0} />
        <Stat label="Volume" value={`${Math.round(volume).toLocaleString("pt-BR")}`} hint="kg totais" />
        <Stat label="Duração" value={mins ? `${mins}′` : "—"} hint={session.perceived_effort ? `esforço ${session.perceived_effort}/10` : undefined} />
      </div>
      {session.notes && <p className="card mb-4 text-sm text-muted">“{session.notes}”</p>}
      <div className="space-y-3">
        {[...byEx.entries()].map(([exId, ex]) => {
          const cmp = comparisons.get(exId);
          return (
            <div key={exId} className="card">
              <div className="flex items-start justify-between gap-2">
                <Link href={`/evolucao?exercicio=${exId}`} className="font-semibold hover:text-accent">{ex.name}</Link>
                {cmp && (
                  <span className={`chip shrink-0 ${cmp.includes("aumentou") || cmp.includes("Mais") ? "border-up/40 text-up" : cmp.includes("diminuiu") || cmp.includes("Menos") ? "border-down/40 text-down" : ""}`}>
                    {cmp}
                  </span>
                )}
              </div>
              <ul className="mt-2 space-y-1 text-sm">
                {ex.sets.sort((a, b) => a.set_number - b.set_number).map((s) => (
                  <li key={s.set_number} className="flex justify-between text-muted">
                    <span>Série {s.set_number}{s.is_warmup ? " (aquec.)" : ""}</span>
                    <span className="tabular-nums text-text">{s.reps} reps — {fmtKg(s.weight_kg)}</span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
      <form action={deleteSessionAction.bind(null, id)} className="mt-8">
        <ConfirmButton message="Excluir este treino do histórico? Isso não pode ser desfeito." className="btn-danger w-full"><Trash2 size={16} /> Excluir este registro</ConfirmButton>
      </form>
    </>
  );
}
