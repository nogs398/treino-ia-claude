import Link from "next/link";
import { TrendingDown, TrendingUp, Minus } from "lucide-react";
import { requireUser } from "@/lib/supabase/server";
import { getExerciseProgress } from "@/lib/data";
import { Empty, PageHeader, Section, Stat } from "@/components/ui";
import { ProgressChart, SingleLineChart } from "@/components/charts";
import { ExercisePicker } from "@/components/exercise-picker";
import { COMPARISON_LABEL } from "@/lib/progress";
import { fmtDate, fmtKg } from "@/lib/format";

export default async function EvolucaoPage({ searchParams }: PageProps<"/evolucao">) {
  const sp = await searchParams;
  const { supabase } = await requireUser();

  const [{ data: logs }, { data: weights }] = await Promise.all([
    supabase.from("set_logs").select("exercise_id, exercise_name, created_at").order("created_at", { ascending: false }).limit(3000),
    supabase.from("body_weight_logs").select("weight_kg, measured_on").order("measured_on").limit(365),
  ]);

  const options = new Map<string, { id: string; name: string; count: number }>();
  for (const l of logs ?? []) {
    const cur = options.get(l.exercise_id);
    if (cur) cur.count++;
    else options.set(l.exercise_id, { id: l.exercise_id, name: l.exercise_name, count: 1 });
  }
  const list = [...options.values()].sort((a, b) => a.name.localeCompare(b.name));
  const selectedId = typeof sp.exercicio === "string" && options.has(sp.exercicio) ? sp.exercicio : [...options.values()].sort((a, b) => b.count - a.count)[0]?.id;
  const selected = selectedId ? await getExerciseProgress(supabase, selectedId) : null;
  const p = selected?.progress;

  const TrendIcon = p?.trend === "subindo" ? TrendingUp : p?.trend === "caindo" ? TrendingDown : Minus;

  return (
    <>
      <PageHeader title="Evolução" subtitle="Progressão de cargas e desempenho" />

      {list.length === 0 ? (
        <Empty title="Sem dados ainda" action={<Link href="/treinos" className="btn-primary">Ir para os treinos</Link>}>
          Registre seus treinos para acompanhar a progressão de cada exercício.
        </Empty>
      ) : (
        <>
          <ExercisePicker options={list} value={selectedId} />
          {selected && p && p.last && (
            <div className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-2">
                <Stat
                  label="Última sessão"
                  value={fmtKg(p.last.top_weight)}
                  hint={`${p.last.reps_at_top} reps · ${COMPARISON_LABEL[p.last.comparison]}`}
                  tone={p.last.comparison === "carga_aumentou" || p.last.comparison === "mais_reps" ? "up" : p.last.comparison === "carga_diminuiu" || p.last.comparison === "menos_reps" ? "down" : undefined}
                />
                <Stat label="Melhor carga" value={fmtKg(p.best_weight?.weight_kg)} hint={`${p.best_weight?.reps} reps · ${fmtDate(p.best_weight?.date)}`} />
                <Stat label="1RM estimado (recorde)" value={fmtKg(p.best_1rm?.value)} hint={fmtDate(p.best_1rm?.date)} />
                <Stat
                  label="Tendência (4 sem.)"
                  value={
                    <span className="inline-flex items-center gap-1">
                      <TrendIcon size={20} className={p.trend === "subindo" ? "text-up" : p.trend === "caindo" ? "text-down" : "text-muted"} />
                      {p.change_1rm_4w != null ? `${p.change_1rm_4w > 0 ? "+" : ""}${p.change_1rm_4w}%` : "—"}
                    </span>
                  }
                  hint={p.change_1rm_12w != null ? `12 sem.: ${p.change_1rm_12w > 0 ? "+" : ""}${p.change_1rm_12w}%` : `${p.sessions_count} sessões`}
                />
              </div>

              <div className="card">
                <h2 className="mb-2 font-semibold">Carga ao longo do tempo (kg)</h2>
                {selected.sessions.length > 1 ? (
                  <ProgressChart data={selected.sessions.map((s) => ({ date: s.date, top: s.top_weight, e1rm: s.est_1rm }))} />
                ) : (
                  <p className="py-8 text-center text-sm text-muted">Registre mais uma sessão para ver o gráfico.</p>
                )}
              </div>

              <div className="card overflow-x-auto p-0">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs uppercase tracking-wide text-muted">
                    <tr className="border-b border-line">
                      <th className="px-4 py-2 font-medium">Data</th>
                      <th className="px-2 py-2 font-medium">Séries</th>
                      <th className="px-2 py-2 text-right font-medium">Volume</th>
                      <th className="px-4 py-2 text-right font-medium">1RM est.</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...selected.sessions].reverse().slice(0, 20).map((s) => (
                      <tr key={s.session_id} className="border-b border-line/60 last:border-0">
                        <td className="px-4 py-2 whitespace-nowrap"><Link href={`/historico/${s.session_id}`} className="hover:text-accent">{fmtDate(s.date)}</Link></td>
                        <td className="px-2 py-2 text-muted">{s.sets.map((x) => `${x.weight_kg}×${x.reps}`).join(" · ")}</td>
                        <td className="px-2 py-2 text-right tabular-nums">{Math.round(s.volume)}</td>
                        <td className="px-4 py-2 text-right tabular-nums">{s.est_1rm}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-xs text-muted">1RM estimado pela fórmula de Epley. Séries de aquecimento são ignoradas.</p>
            </div>
          )}
        </>
      )}

      <div className="mt-8">
        <Section title="Peso corporal" action={<Link href="/perfil" className="text-sm text-accent">Registrar</Link>}>
          <div className="card">
            {weights && weights.length > 1 ? (
              <SingleLineChart unit="kg" label="Peso" data={weights.map((w) => ({ date: w.measured_on, value: Number(w.weight_kg) }))} />
            ) : (
              <p className="py-6 text-center text-sm text-muted">Registre seu peso no perfil para acompanhar a evolução.</p>
            )}
          </div>
        </Section>
      </div>
    </>
  );
}
