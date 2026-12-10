import "server-only";
import type { Supabase } from "./supabase/server";
import type { Profile, Workout, WorkoutPlan, WorkoutSession } from "./types";
import { analyzeProgress, summarizeSessions, type LoggedSet } from "./progress";
import { todayWeekday } from "./format";

export async function getProfile(supabase: Supabase, userId: string): Promise<Profile | null> {
  const { data } = await supabase.from("profiles").select("*").eq("id", userId).maybeSingle();
  return data as Profile | null;
}

const PLAN_SELECT =
  "id, name, goal, notes, is_active, started_on, workouts(id, plan_id, name, title, muscle_groups, days_of_week, position, notes, archived_at, workout_exercises(id, workout_id, exercise_id, position, sets, reps_min, reps_max, rest_seconds, target_load_kg, technique, notes, archived_at, exercise:exercises(id, user_id, name, muscle_group, equipment)))";

type RawPlan = WorkoutPlan & {
  workouts: (Workout & { archived_at: string | null; workout_exercises: (Workout["workout_exercises"][number] & { archived_at: string | null })[] })[];
};

function cleanPlan(raw: RawPlan): WorkoutPlan {
  return {
    ...raw,
    workouts: (raw.workouts ?? [])
      .filter((w) => !w.archived_at)
      .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name))
      .map((w) => ({
        ...w,
        workout_exercises: (w.workout_exercises ?? [])
          .filter((we) => !we.archived_at)
          .sort((a, b) => a.position - b.position),
      })),
  };
}

export async function getActivePlan(supabase: Supabase): Promise<WorkoutPlan | null> {
  const { data } = await supabase
    .from("workout_plans")
    .select(PLAN_SELECT)
    .eq("is_active", true)
    .is("archived_at", null)
    .maybeSingle();
  return data ? cleanPlan(data as unknown as RawPlan) : null;
}

export async function getWorkout(supabase: Supabase, workoutId: string): Promise<Workout | null> {
  const { data } = await supabase
    .from("workouts")
    .select(
      "id, plan_id, name, title, muscle_groups, days_of_week, position, notes, archived_at, workout_exercises(id, workout_id, exercise_id, position, sets, reps_min, reps_max, rest_seconds, target_load_kg, technique, notes, archived_at, exercise:exercises(id, user_id, name, muscle_group, equipment))",
    )
    .eq("id", workoutId)
    .maybeSingle();
  if (!data) return null;
  const w = data as unknown as RawPlan["workouts"][number];
  return {
    ...w,
    workout_exercises: w.workout_exercises.filter((we) => !we.archived_at).sort((a, b) => a.position - b.position),
  };
}

/** Desempenho por sessão de um exercício (mais antigo → mais recente). */
export async function getExerciseSessions(supabase: Supabase, exerciseId: string, limitSets = 2000) {
  const { data } = await supabase
    .from("set_logs")
    .select("session_id, set_number, reps, weight_kg, is_warmup, rpe, created_at, session:workout_sessions(started_at)")
    .eq("exercise_id", exerciseId)
    .order("created_at", { ascending: false })
    .limit(limitSets);
  const rows = (data ?? []) as unknown as (LoggedSet & { session: { started_at: string } | null })[];
  const dates: Record<string, string> = {};
  rows.forEach((r) => (dates[r.session_id] = r.session?.started_at ?? r.created_at ?? ""));
  return summarizeSessions(rows, dates);
}

export async function getExerciseProgress(supabase: Supabase, exerciseId: string) {
  const sessions = await getExerciseSessions(supabase, exerciseId);
  return { sessions, progress: analyzeProgress(sessions) };
}

/** Última sessão de cada exercício do treino — usado na tela de execução. */
export async function getLastPerformance(supabase: Supabase, exerciseIds: string[], excludeSessionId?: string) {
  if (exerciseIds.length === 0) return {};
  const { data } = await supabase
    .from("set_logs")
    .select("exercise_id, session_id, set_number, reps, weight_kg, is_warmup, created_at")
    .in("exercise_id", exerciseIds)
    .order("created_at", { ascending: false })
    .limit(600);
  const result: Record<string, { session_id: string; date: string; sets: { set_number: number; reps: number; weight_kg: number }[] }> = {};
  for (const r of data ?? []) {
    if (r.session_id === excludeSessionId || r.is_warmup) continue;
    const cur = result[r.exercise_id];
    if (!cur) result[r.exercise_id] = { session_id: r.session_id, date: r.created_at, sets: [] };
    if (result[r.exercise_id].session_id === r.session_id) {
      result[r.exercise_id].sets.push({ set_number: r.set_number, reps: r.reps, weight_kg: Number(r.weight_kg) });
    }
  }
  Object.values(result).forEach((v) => v.sets.sort((a, b) => a.set_number - b.set_number));
  return result;
}

export async function getRecentSessions(supabase: Supabase, limit = 20) {
  const { data } = await supabase
    .from("workout_sessions")
    .select("id, workout_id, workout_name, started_at, finished_at, perceived_effort, notes")
    .order("started_at", { ascending: false })
    .limit(limit);
  return (data ?? []) as WorkoutSession[];
}

/** Próximo treino: o do dia da semana, senão o seguinte ao último realizado. */
export function pickNextWorkout(plan: WorkoutPlan | null, lastSession: WorkoutSession | null): Workout | null {
  if (!plan || plan.workouts.length === 0) return null;
  const today = todayWeekday();
  const doneToday = lastSession && new Date(lastSession.started_at).toDateString() === new Date().toDateString();
  const scheduled = plan.workouts.find((w) => w.days_of_week.includes(today));
  if (scheduled && !(doneToday && lastSession?.workout_id === scheduled.id)) return scheduled;
  if (!lastSession?.workout_id) return plan.workouts[0];
  const idx = plan.workouts.findIndex((w) => w.id === lastSession.workout_id);
  return plan.workouts[(idx + 1) % plan.workouts.length] ?? plan.workouts[0];
}

export async function getTrainingFrequency(supabase: Supabase, days = 56) {
  const since = new Date(Date.now() - days * 86400000).toISOString();
  const { data } = await supabase
    .from("workout_sessions")
    .select("id, workout_name, started_at, finished_at")
    .gte("started_at", since)
    .order("started_at", { ascending: true });
  const sessions = data ?? [];
  const weeks: Record<string, number> = {};
  for (const s of sessions) {
    const d = new Date(s.started_at);
    const monday = new Date(d);
    monday.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    const key = monday.toISOString().slice(0, 10);
    weeks[key] = (weeks[key] ?? 0) + 1;
  }
  const byWorkout: Record<string, number> = {};
  sessions.forEach((s) => (byWorkout[s.workout_name] = (byWorkout[s.workout_name] ?? 0) + 1));
  const last = sessions[sessions.length - 1];
  return {
    period_days: days,
    total_sessions: sessions.length,
    avg_per_week: Math.round((sessions.length / (days / 7)) * 10) / 10,
    sessions_per_week: weeks,
    by_workout: byWorkout,
    days_since_last: last ? Math.floor((Date.now() - new Date(last.started_at).getTime()) / 86400000) : null,
  };
}
