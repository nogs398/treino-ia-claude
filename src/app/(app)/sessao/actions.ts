"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/supabase/server";

export async function startSessionAction(workoutId: string) {
  const { supabase, user } = await requireUser();
  // Reaproveita sessão aberta do mesmo treino iniciada nas últimas 6h
  const since = new Date(Date.now() - 6 * 3600 * 1000).toISOString();
  const { data: open } = await supabase
    .from("workout_sessions")
    .select("id")
    .eq("workout_id", workoutId)
    .is("finished_at", null)
    .gte("started_at", since)
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (open) redirect(`/sessao/${open.id}`);

  const { data: w } = await supabase.from("workouts").select("name, title").eq("id", workoutId).single();
  if (!w) redirect("/treinos");
  const { data, error } = await supabase
    .from("workout_sessions")
    .insert({ user_id: user.id, workout_id: workoutId, workout_name: w.title ? `${w.name} – ${w.title}` : `Treino ${w.name}` })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  redirect(`/sessao/${data.id}`);
}

const setSchema = z.object({
  sessionId: z.string().uuid(),
  exerciseId: z.string().uuid(),
  workoutExerciseId: z.string().uuid().nullable(),
  exerciseName: z.string().min(1),
  setNumber: z.number().int().min(1).max(50),
  reps: z.number().int().min(0).max(200),
  weightKg: z.number().min(0).max(1000),
  rpe: z.number().min(1).max(10).nullable().optional(),
  isWarmup: z.boolean().optional(),
});

export type SetInput = z.infer<typeof setSchema>;

export async function logSetAction(input: SetInput) {
  const { supabase, user } = await requireUser();
  const s = setSchema.parse(input);
  const { data, error } = await supabase
    .from("set_logs")
    .upsert(
      {
        user_id: user.id,
        session_id: s.sessionId,
        exercise_id: s.exerciseId,
        workout_exercise_id: s.workoutExerciseId,
        exercise_name: s.exerciseName,
        set_number: s.setNumber,
        reps: s.reps,
        weight_kg: s.weightKg,
        rpe: s.rpe ?? null,
        is_warmup: s.isWarmup ?? false,
      },
      { onConflict: "session_id,exercise_id,set_number" },
    )
    .select("id")
    .single();
  if (error) return { error: error.message };
  return { id: data.id as string };
}

export async function deleteSetAction(setId: string) {
  const { supabase } = await requireUser();
  await supabase.from("set_logs").delete().eq("id", setId);
}

export async function finishSessionAction(sessionId: string, formData: FormData) {
  const { supabase } = await requireUser();
  const effort = Number(formData.get("perceived_effort"));
  const notes = String(formData.get("notes") ?? "").trim();
  await supabase
    .from("workout_sessions")
    .update({
      finished_at: new Date().toISOString(),
      perceived_effort: effort >= 1 && effort <= 10 ? effort : null,
      notes: notes || null,
    })
    .eq("id", sessionId);
  revalidatePath("/", "layout");
  redirect(`/historico/${sessionId}?concluido=1`);
}

export async function deleteSessionAction(sessionId: string) {
  const { supabase } = await requireUser();
  await supabase.from("workout_sessions").delete().eq("id", sessionId);
  revalidatePath("/", "layout");
  redirect("/historico");
}
