/* eslint-disable react-hooks/purity -- Server Component renderizado por requisição; usar o horário atual é intencional. */
import Link from "next/link";
import { Bot, Flame, Play, TrendingUp } from "lucide-react";
import { requireUser } from "@/lib/supabase/server";
import { getActivePlan, getProfile, pickNextWorkout } from "@/lib/data";
import { summarizeSessions, round, type LoggedSet } from "@/lib/progress";
import { fmtDate, durationMin } from "@/lib/format";
import { Section, Stat } from "@/components/ui";
import { WeeklyBars } from "@/components/charts";
import { WEEKDAYS, type WorkoutSession } from "@/lib/types";
import { startSessionAction } from "./sessao/actions";

const DAY = 86400000;

function weekStart(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}

export default async function DashboardPage() {
  const { supabase, user } = await requireUser();
  const since90 = new Date(Date.now() - 90 * DAY).toISOString();

  const [profile, plan, { data: sessionsRaw }, { data: setsRaw }, { data: weights }] = await Promise.all([
    getProfile(supabase, user.id),
    getActivePlan(supabase),
    supabase.from("workout_sessions").select("id, workout_id, workout_name, started_at, finished_at, perceived_effort, notes").gte("started_at", since90).order("started_at", { ascending: false }),
    supabase
      .from("set_logs")
      .select("session_id, exercise_id, exercise_name, set_number, reps, weight_kg, is_warmup, created_at")
      .gte("created_at", since90)
      .limit(5000),
    supabase.from("body_weight_logs").select("weight_kg, measured_on").order("measured_on", { ascending: false }).limit(30),
  ]);

  const sessions = (sessionsRaw ?? []) as WorkoutSession[];
  const sets = setsRaw ?? [];
  const lastSession = sessions.find((s) => s.finished_at) ?? sessions[0] ?? null;
  const openSession = sessions.find((s) => !s.finished_at && Date.now() - new Date(s.started_at).getTime() < 6 * 3600 * 1000);
  const next = pickNextWorkout(plan, lastSession);

  // Mês atual
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const thisMonth = sessions.filter((s) => new Date(s.started_at).getTime() >= monthStart).length;

  // Frequência semanal (8 semanas)
  const ws = weekStart(now);
  const weeks = Array.from({ length: 8 }, (_, i) => {
    const start = new Date(ws.getTime() - (7 - i) * 7 * DAY);
    const end = start.getTime() + 7 * DAY;
    return {
      week: start.toISOString(),
      count: sessions.filter((s) => {
        const t = new Date(s.started_at).getTime();
        return t >= start.getTime() && t < end;
      }).length,
    };
  });
  const completedWeeks = weeks.slice(0, -1);
  const avgWeek = round(completedWeeks.reduce((a, w) => a + w.count, 0) / completedWeeks.length);

  // Comparativo 30d x 30d anteriores
  const sessionDate: Record<string, string> = {};
  sessions.forEach((s) => (sessionDate[s.id] = s.started_at));
  const t30 = Date.now() - 30 * DAY;
  const t60 = Date.now() - 60 * DAY;
  const inRange = (iso: string, a: number, b: number) => {
    const t = new Date(iso).getTime();
    return t >= a && t < b;
  };
  const vol = (a: number, b: number) =>
    sets.filter((x) => !x.is_warmup && inRange(sessionDate[x.session_id] ?? x.created_at, a, b)).reduce((acc, x) => acc + x.reps * Number(x.weight_kg), 0);
  const cnt = (a: number, b: number) => sessions.filter((s) => inRange(s.started_at, a, b)).length;
  const volNow = vol(t30, Date.now() + DAY);
  const volPrev = vol(t60, t30);
  const volDelta = volPrev > 0 ? round(((volNow - volPrev) / volPrev) * 100) : null;
  const sesNow = cnt(t30, Date.now() + DAY);
  const sesPrev = cnt(t60, t30);

  // Exercícios com maior progressão (1RM estimado, 90 dias)
  const byEx = new Map<string, { name: string; sets: LoggedSet[] }>();
  for (const s of sets) {
    const cur: { name: string; sets: LoggedSet[] } = byEx.get(s.exercise_id) ?? { name: s.exercise_name, sets: [] };
    cur.sets.push({ ...s, weight_kg: Number(s.weight_kg) });
    byEx.set(s.exercise_id, cur);
  }
  const progression = [...byEx.entries()]
    .map(([id, { name, sets }]) => {
      const perf = summarizeSessions(sets, sessionDate);
      if (perf.length < 2) return null;
      const first = perf[0], last = perf[perf.length - 1];
      if (!first.est_1rm) return null;
      return { id, name, pct: round(((last.est_1rm - first.est_1rm) / first.est_1rm) * 100), from: first.top_weight, to: last.top_weight };
    })
    .filter((x): x is NonNullable<typeof x> => !!x && x.pct > 0)
    .sort((a, b) => b.pct - a.pct)
    .slice(0, 5);

  const w0 = weights?.[0], wOld = weights?.[weights.length - 1];
  const weightDelta = w0 && wOld && w0 !== wOld ? round(Number(w0.weight_kg) - Number(wOld.weight_kg)) : null;
  const firstName = profile?.full_name?.split(" ")[0];
  const profileIncomplete = !profile?.goal || !profile?.days_per_week;

  return (
    <>
      <header className="mb-5">
        <p className="text-sm text-muted">{fmtDate(new Date().toISOString(), { weekday: "long", day: "numeric", month: "long" })}</p>
        <h1 className="text-2xl font-bold tracking-tight">Olá{firstName ? `, ${firstName}` : ""} 👋</h1>
      </header>

      {profileIncomplete && (
        <Link href="/perfil" className="card mb-4 block border-warn/40 bg-warn/10 text-sm">
          <strong>Complete seu perfil</strong> — objetivo, dias disponíveis e restrições ajudam o Coach IA a montar seus treinos.
        </Link>
      )}

      {openSession ? (
        <Link href={`/sessao/${openSession.id}`} className="card mb-4 flex items-center gap-3 border-accent/50 bg-accent/10">
          <Flame className="text-accent" />
          <div className="flex-1">
            <p className="font-semibold">Treino em andamento</p>
            <p className="text-sm text-muted">{openSession.workout_name}</p>
          </div>
          <span className="btn-primary px-3 py-1.5">Continuar</span>
        </Link>
      ) : next ? (
        <div className="card mb-4 overflow-hidden border-accent/30 bg-gradient-to-br from-accent/15 to-transparent">
          <p className="text-xs font-semibold uppercase tracking-wide text-accent">Próximo treino</p>
          <div className="mt-1 flex items-center gap-3">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-accent text-2xl font-black text-accent-ink">{next.name}</div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-lg font-bold">{next.title || `Treino ${next.name}`}</p>
              <p className="text-sm text-muted">
                {next.workout_exercises.length} exercícios
                {next.days_of_week.length ? ` · ${next.days_of_week.map((d) => WEEKDAYS[d]).join(", ")}` : ""}
              </p>
            </div>
          </div>
          <form action={startSessionAction.bind(null, next.id)} className="mt-3">
            <button className="btn-primary w-full py-3 text-base" disabled={next.workout_exercises.length === 0}>
              <Play size={18} /> Começar treino
            </button>
          </form>
        </div>
      ) : (
        <div className="card mb-4">
          <p className="font-semibold">Você ainda não tem um plano de treino</p>
          <p className="mt-1 text-sm text-muted">Peça ao Coach IA para montar um com base no seu perfil.</p>
          <Link href="/assistente?q=Quero%20que%20voc%C3%AA%20monte%20um%20treino%20para%20mim%20considerando%20meu%20perfil" className="btn-primary mt-3 w-full">
            <Bot size={18} /> Montar meu treino com IA
          </Link>
        </div>
      )}

      <div className="mb-6 grid grid-cols-2 gap-2">
        <Stat label="Treinos no mês" value={thisMonth} hint={`${sessions.length} nos últimos 90 dias`} />
        <Stat
          label="Média semanal"
          value={avgWeek}
          hint={profile?.days_per_week ? `meta: ${profile.days_per_week}/semana` : "últimas 7 semanas"}
          tone={profile?.days_per_week ? (avgWeek >= profile.days_per_week ? "up" : "down") : undefined}
        />
        <Stat
          label="Último treino"
          value={<span className="text-lg">{lastSession ? fmtDate(lastSession.started_at, { weekday: "short", day: "2-digit", month: "short" }) : "—"}</span>}
          hint={lastSession ? `${lastSession.workout_name}${durationMin(lastSession.started_at, lastSession.finished_at) ? ` · ${durationMin(lastSession.started_at, lastSession.finished_at)} min` : ""}` : undefined}
        />
        <Stat
          label="Peso corporal"
          value={w0 ? `${Number(w0.weight_kg)} kg` : profile?.current_weight_kg ? `${profile.current_weight_kg} kg` : "—"}
          hint={weightDelta !== null ? `${weightDelta > 0 ? "+" : ""}${weightDelta} kg desde ${fmtDate(wOld!.measured_on)}` : undefined}
        />
      </div>

      <Section title="Frequência semanal">
        <div className="card">
          <WeeklyBars data={weeks} goal={profile?.days_per_week} />
        </div>
      </Section>

      <Section title="Últimos 30 dias × 30 anteriores">
        <div className="grid grid-cols-2 gap-2">
          <Stat label="Sessões" value={sesNow} hint={`antes: ${sesPrev}`} tone={sesNow > sesPrev ? "up" : sesNow < sesPrev ? "down" : undefined} />
          <Stat
            label="Volume total"
            value={`${Math.round(volNow / 1000).toLocaleString("pt-BR")} t`}
            hint={volDelta !== null ? `${volDelta > 0 ? "+" : ""}${volDelta}% vs. anterior` : "sem base de comparação"}
            tone={volDelta !== null ? (volDelta >= 0 ? "up" : "down") : undefined}
          />
        </div>
      </Section>

      <Section title="Maior progressão (90 dias)" action={<Link href="/evolucao" className="text-sm text-accent">Ver tudo</Link>}>
        {progression.length ? (
          <ul className="card divide-y divide-line p-0">
            {progression.map((p) => (
              <li key={p.id}>
                <Link href={`/evolucao?exercicio=${p.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-surface-2">
                  <TrendingUp size={18} className="text-up" />
                  <span className="min-w-0 flex-1 truncate">{p.name}</span>
                  <span className="text-sm text-muted tabular-nums">{p.from}→{p.to} kg</span>
                  <span className="w-14 text-right font-semibold text-up tabular-nums">+{p.pct}%</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="card text-sm text-muted">Registre pelo menos duas sessões de um exercício para ver a progressão.</p>
        )}
      </Section>
    </>
  );
}
