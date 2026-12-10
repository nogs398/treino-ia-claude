"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/supabase/server";
import * as ops from "@/lib/plan-ops";

async function ctx() {
  const { supabase, user } = await requireUser();
  return { supabase, userId: user.id, source: "user" as const, reason: null };
}

const str = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" && v.trim() !== "" ? v.trim() : null;
};
const num = (f: FormData, k: string) => {
  const v = str(f, k);
  if (v === null) return null;
  const n = Number(v.replace(",", "."));
  return Number.isFinite(n) ? n : null;
};
const days = (f: FormData) => f.getAll("days").map(Number).filter((n) => n >= 0 && n <= 6);
const groups = (f: FormData) =>
  (str(f, "muscle_groups") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

export async function createPlanAction(formData: FormData) {
  const c = await ctx();
  const name = str(formData, "name") ?? "Meu plano";
  const count = Math.min(Math.max(num(formData, "workouts") ?? 3, 1), 7);
  const letters = "ABCDEFG".slice(0, count).split("");
  await ops.createPlan(c, {
    name,
    goal: str(formData, "goal"),
    workouts: letters.map((l) => ({ name: l })),
  });
  revalidatePath("/", "layout");
  redirect("/treinos");
}

export async function activatePlanAction(planId: string) {
  const c = await ctx();
  await c.supabase.from("workout_plans").update({ is_active: false, last_modified_by: "user" }).eq("is_active", true);
  await c.supabase.from("workout_plans").update({ is_active: true, last_modified_by: "user", last_change_reason: "Reativado" }).eq("id", planId);
  revalidatePath("/", "layout");
}

export async function renamePlanAction(planId: string, formData: FormData) {
  const c = await ctx();
  await c.supabase
    .from("workout_plans")
    .update({ name: str(formData, "name") ?? "Meu plano", goal: str(formData, "goal"), last_modified_by: "user" })
    .eq("id", planId);
  revalidatePath("/treinos");
}

export async function addWorkoutAction(planId: string, formData: FormData) {
  const c = await ctx();
  const id = await ops.addWorkout(c, planId, {
    name: str(formData, "name") ?? "Novo",
    title: str(formData, "title"),
    muscle_groups: groups(formData),
    days_of_week: days(formData),
  });
  revalidatePath("/treinos");
  redirect(`/treinos/${id}`);
}

export async function updateWorkoutAction(workoutId: string, formData: FormData) {
  const c = await ctx();
  await ops.updateWorkout(c, workoutId, {
    name: str(formData, "name") ?? "Treino",
    title: str(formData, "title"),
    muscle_groups: groups(formData),
    days_of_week: days(formData),
    notes: str(formData, "notes"),
  });
  revalidatePath("/", "layout");
}

export async function archiveWorkoutAction(workoutId: string) {
  const c = await ctx();
  await ops.archiveWorkout(c, workoutId);
  revalidatePath("/", "layout");
  redirect("/treinos");
}

function exerciseParams(f: FormData): ops.ExerciseParams {
  return {
    sets: num(f, "sets") ?? 3,
    reps_min: num(f, "reps_min") ?? 8,
    reps_max: num(f, "reps_max") ?? num(f, "reps_min") ?? 12,
    rest_seconds: num(f, "rest_seconds") ?? 90,
    target_load_kg: num(f, "target_load_kg"),
    technique: str(f, "technique"),
    notes: str(f, "notes"),
  };
}

export async function addExerciseAction(workoutId: string, formData: FormData) {
  const c = await ctx();
  const exerciseId = str(formData, "exercise_id");
  const name = str(formData, "exercise_name");
  if (!exerciseId && !name) return;
  await ops.addExercise(c, workoutId, {
    exercise_id: exerciseId ?? undefined,
    name: name ?? undefined,
    muscle_group: str(formData, "muscle_group") ?? undefined,
    ...exerciseParams(formData),
  });
  revalidatePath(`/treinos/${workoutId}`);
}

export async function updateExerciseAction(workoutId: string, workoutExerciseId: string, formData: FormData) {
  const c = await ctx();
  await ops.updateExercise(c, workoutExerciseId, exerciseParams(formData));
  revalidatePath(`/treinos/${workoutId}`);
}

export async function removeExerciseAction(workoutId: string, workoutExerciseId: string) {
  const c = await ctx();
  await ops.removeExercise(c, workoutExerciseId);
  revalidatePath(`/treinos/${workoutId}`);
}

export async function moveExerciseAction(workoutId: string, orderedIds: string[]) {
  const c = await ctx();
  await ops.reorderExercises(c, workoutId, orderedIds);
  revalidatePath(`/treinos/${workoutId}`);
}
