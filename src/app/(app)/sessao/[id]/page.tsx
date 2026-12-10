import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/supabase/server";
import { getLastPerformance, getWorkout } from "@/lib/data";
import { SessionRunner, type RunnerExercise } from "./session-runner";

export default async function SessionPage({ params }: PageProps<"/sessao/[id]">) {
  const { id } = await params;
  const { supabase } = await requireUser();
  const { data: session } = await supabase.from("workout_sessions").select("*").eq("id", id).maybeSingle();
  if (!session) notFound();
  if (session.finished_at) redirect(`/historico/${id}`);

  const [{ data: logged }, workout] = await Promise.all([
    supabase.from("set_logs").select("id, exercise_id, workout_exercise_id, exercise_name, set_number, reps, weight_kg, is_warmup").eq("session_id", id),
    session.workout_id ? getWorkout(supabase, session.workout_id) : Promise.resolve(null),
  ]);

  const exercises: RunnerExercise[] = (workout?.workout_exercises ?? []).map((we) => ({
    workoutExerciseId: we.id,
    exerciseId: we.exercise_id,
    name: we.exercise.name,
    sets: we.sets,
    repsMin: we.reps_min,
    repsMax: we.reps_max,
    restSeconds: we.rest_seconds,
    targetLoad: we.target_load_kg === null ? null : Number(we.target_load_kg),
    technique: we.technique,
    notes: we.notes,
  }));

  // Exercícios registrados que não estão mais no treino (ex.: treino alterado no meio)
  for (const l of logged ?? []) {
    if (!exercises.some((e) => e.exerciseId === l.exercise_id)) {
      exercises.push({
        workoutExerciseId: l.workout_exercise_id,
        exerciseId: l.exercise_id,
        name: l.exercise_name,
        sets: 0,
        repsMin: 0,
        repsMax: 0,
        restSeconds: 90,
        targetLoad: null,
        technique: null,
        notes: null,
      });
    }
  }

  const last = await getLastPerformance(supabase, exercises.map((e) => e.exerciseId), id);

  return (
    <SessionRunner
      session={{ id: session.id, name: session.workout_name, startedAt: session.started_at }}
      exercises={exercises}
      logged={(logged ?? []).map((l) => ({ ...l, weight_kg: Number(l.weight_kg) }))}
      last={last}
    />
  );
}
