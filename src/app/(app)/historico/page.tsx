import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { requireUser } from "@/lib/supabase/server";
import { Empty, PageHeader } from "@/components/ui";
import { durationMin, fmtDate } from "@/lib/format";

export default async function HistoricoPage() {
  const { supabase } = await requireUser();
  const { data: sessions } = await supabase
    .from("workout_sessions")
    .select("id, workout_name, started_at, finished_at, perceived_effort, set_logs(count)")
    .order("started_at", { ascending: false })
    .limit(100);

  const rows = (sessions ?? []) as unknown as {
    id: string;
    workout_name: string;
    started_at: string;
    finished_at: string | null;
    perceived_effort: number | null;
    set_logs: { count: number }[];
  }[];

  // Agrupa por mês
  const groups = new Map<string, typeof rows>();
  for (const s of rows) {
    const key = fmtDate(s.started_at, { month: "long", year: "numeric" });
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }

  return (
    <>
      <PageHeader title="Histórico" subtitle={`${rows.length} treinos registrados`} />
      {rows.length === 0 && <Empty title="Nenhum treino ainda">Quando você concluir um treino ele aparecerá aqui.</Empty>}
      {[...groups.entries()].map(([month, list]) => (
        <section key={month} className="mb-5">
          <h2 className="mb-2 text-sm font-semibold capitalize text-muted">{month} · {list.length}</h2>
          <ul className="card divide-y divide-line p-0">
            {list.map((s) => {
              const href = s.finished_at ? `/historico/${s.id}` : `/sessao/${s.id}`;
              const mins = durationMin(s.started_at, s.finished_at);
              return (
                <li key={s.id}>
                  <Link href={href} className="flex items-center gap-3 px-4 py-3 hover:bg-surface-2">
                    <div className="w-10 text-center">
                      <p className="text-lg font-bold leading-none">{fmtDate(s.started_at, { day: "2-digit" })}</p>
                      <p className="text-[11px] uppercase text-muted">{fmtDate(s.started_at, { weekday: "short" }).replace(".", "")}</p>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{s.workout_name}</p>
                      <p className="text-xs text-muted">
                        {s.set_logs?.[0]?.count ?? 0} séries
                        {mins ? ` · ${mins} min` : ""}
                        {s.perceived_effort ? ` · esforço ${s.perceived_effort}/10` : ""}
                        {!s.finished_at && " · em andamento"}
                      </p>
                    </div>
                    <ChevronRight size={18} className="text-muted" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </>
  );
}
