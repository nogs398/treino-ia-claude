import "server-only";
import type { Supabase } from "./supabase/server";

/**
 * Operações de escrita no planejamento. Usadas tanto pelas telas (source "user")
 * quanto pela IA após aprovação (source "ai"). Todas passam pelo RLS do usuário.
 */

export interface OpCtx {
  supabase: Supabase;
  userId: string;
  source: "user" | "ai";
  reason?: string | null;
}

export interface ExerciseRef {
  exercise_id?: string;
  name?: string;
  muscle_group?: string;
  equipment?: string | null;
}

export interface ExerciseParams {
  sets?: number;
  reps_min?: number;
  reps_max?: number;
  rest_seconds?: number;
  target_load_kg?: number | null;
  technique?: string | null;
  notes?: string | null;
}

export interface WorkoutInput {
  name: string;
  title?: string | null;
  muscle_groups?: string[];
  days_of_week?: number[];
  notes?: string | null;
  exercises?: (ExerciseRef & ExerciseParams)[];
}

function meta(ctx: OpCtx) {
  return { user_id: ctx.userId, last_modified_by: ctx.source, last_change_reason: ctx.reason ?? null };
}

function check<T>(res: { data: T; error: { message: string } | null }, what: string): NonNullable<T> {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  if (res.data === null || res.data === undefined) throw new Error(`${what}: registro não encontrado`);
  return res.data as NonNullable<T>;
}

/** Encontra exercício no catálogo (global ou do usuário) ou cria um próprio. */
export async function ensureExercise(ctx: OpCtx, ref: ExerciseRef): Promise<string> {
  if (ref.exercise_id) {
    const { data } = await ctx.supabase.from("exercises").select("id").eq("id", ref.exercise_id).maybeSingle();
    if (data) return data.id;
  }
  const name = ref.name?.trim();
  if (!name) throw new Error("Exercício sem id ou nome");
  const { data: found } = await ctx.supabase
    .from("exercises")
    .select("id, user_id")
    .ilike("name", name.replace(/[%_]/g, "\\$&"))
    .limit(2);
  if (found && found.length) {
    return (found.find((f) => f.user_id === ctx.userId) ?? found[0]).id;
  }
  const created = await ctx.supabase
    .from("exercises")
    .insert({ user_id: ctx.userId, name, muscle_group: ref.muscle_group ?? "Outro", equipment: ref.equipment ?? null })
    .select("id")
    .single();
  return check(created, "Criar exercício").id;
}

function exerciseRow(p: ExerciseParams) {
  const reps_min = p.reps_min ?? 8;
  return {
    sets: p.sets ?? 3,
    reps_min,
    reps_max: Math.max(p.reps_max ?? Math.max(reps_min, 12), reps_min),
    rest_seconds: p.rest_seconds ?? 90,
    target_load_kg: p.target_load_kg ?? null,
    technique: p.technique ?? null,
    notes: p.notes ?? null,
  };
}

async function nextPosition(ctx: OpCtx, table: "workouts" | "workout_exercises", col: string, id: string) {
  const { data } = await ctx.supabase
    .from(table)
    .select("position")
    .eq(col, id)
    .is("archived_at", null)
    .order("position", { ascending: false })
    .limit(1);
  return data && data.length ? data[0].position + 1 : 0;
}

export async function createPlan(ctx: OpCtx, input: { name: string; goal?: string | null; notes?: string | null; workouts?: WorkoutInput[] }) {
  // Desativa o plano atual (fica preservado no histórico)
  check(
    await ctx.supabase
      .from("workout_plans")
      .update({ is_active: false, last_modified_by: ctx.source, last_change_reason: ctx.reason ?? "Substituído por novo plano" })
      .eq("is_active", true),
    "Desativar plano atual",
  );
  const plan = check(
    await ctx.supabase
      .from("workout_plans")
      .insert({ ...meta(ctx), name: input.name, goal: input.goal ?? null, notes: input.notes ?? null, is_active: true })
      .select("id")
      .single(),
    "Criar plano",
  );
  const workoutIds: string[] = [];
  for (const [i, w] of (input.workouts ?? []).entries()) {
    workoutIds.push(await addWorkout(ctx, plan.id, w, i));
  }
  return { plan_id: plan.id, workout_ids: workoutIds };
}

export async function addWorkout(ctx: OpCtx, planId: string, w: WorkoutInput, position?: number) {
  const pos = position ?? (await nextPosition(ctx, "workouts", "plan_id", planId));
  const created = check(
    await ctx.supabase
      .from("workouts")
      .insert({
        ...meta(ctx),
        plan_id: planId,
        name: w.name,
        title: w.title ?? null,
        muscle_groups: w.muscle_groups ?? [],
        days_of_week: w.days_of_week ?? [],
        notes: w.notes ?? null,
        position: pos,
      })
      .select("id")
      .single(),
    "Criar treino",
  );
  for (const [i, ex] of (w.exercises ?? []).entries()) {
    await addExercise(ctx, created.id, ex, i);
  }
  return created.id;
}

export async function updateWorkout(
  ctx: OpCtx,
  workoutId: string,
  patch: { name?: string; title?: string | null; muscle_groups?: string[]; days_of_week?: number[]; notes?: string | null },
) {
  check(await ctx.supabase.from("workouts").update({ ...patch, ...meta(ctx) }).eq("id", workoutId).select("id").single(), "Atualizar treino");
}

export async function archiveWorkout(ctx: OpCtx, workoutId: string) {
  check(
    await ctx.supabase.from("workouts").update({ archived_at: new Date().toISOString(), ...meta(ctx) }).eq("id", workoutId).select("id").single(),
    "Arquivar treino",
  );
}

export async function addExercise(ctx: OpCtx, workoutId: string, ex: ExerciseRef & ExerciseParams & { position?: number }, position?: number) {
  const exercise_id = await ensureExercise(ctx, ex);
  let pos = position ?? ex.position;
  if (pos === undefined) {
    pos = await nextPosition(ctx, "workout_exercises", "workout_id", workoutId);
  } else if (position === undefined) {
    // Inserção no meio: empurra os seguintes
    const { data: after } = await ctx.supabase
      .from("workout_exercises")
      .select("id, position")
      .eq("workout_id", workoutId)
      .is("archived_at", null)
      .gte("position", pos)
      .order("position", { ascending: false });
    for (const row of after ?? []) {
      await ctx.supabase.from("workout_exercises").update({ position: row.position + 1, ...meta(ctx) }).eq("id", row.id);
    }
  }
  const created = check(
    await ctx.supabase
      .from("workout_exercises")
      .insert({ ...meta(ctx), workout_id: workoutId, exercise_id, position: pos, ...exerciseRow(ex) })
      .select("id")
      .single(),
    "Adicionar exercício",
  );
  return created.id;
}

export async function updateExercise(ctx: OpCtx, workoutExerciseId: string, patch: ExerciseParams) {
  const clean = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
  check(
    await ctx.supabase.from("workout_exercises").update({ ...clean, ...meta(ctx) }).eq("id", workoutExerciseId).select("id").single(),
    "Atualizar exercício",
  );
}

export async function replaceExercise(ctx: OpCtx, workoutExerciseId: string, newEx: ExerciseRef, overrides: ExerciseParams = {}) {
  const old = check(
    await ctx.supabase.from("workout_exercises").select("*").eq("id", workoutExerciseId).single(),
    "Localizar exercício",
  );
  await removeExercise(ctx, workoutExerciseId);
  const exercise_id = await ensureExercise(ctx, newEx);
  const params = { ...exerciseRow(old), target_load_kg: null, notes: null, ...stripUndefined(overrides) };
  const created = check(
    await ctx.supabase
      .from("workout_exercises")
      .insert({ ...meta(ctx), workout_id: old.workout_id, exercise_id, position: old.position, ...params })
      .select("id")
      .single(),
    "Inserir substituto",
  );
  return created.id;
}

export async function removeExercise(ctx: OpCtx, workoutExerciseId: string) {
  check(
    await ctx.supabase
      .from("workout_exercises")
      .update({ archived_at: new Date().toISOString(), ...meta(ctx) })
      .eq("id", workoutExerciseId)
      .select("id")
      .single(),
    "Remover exercício",
  );
}

export async function reorderExercises(ctx: OpCtx, workoutId: string, orderedIds: string[]) {
  for (const [i, id] of orderedIds.entries()) {
    check(
      await ctx.supabase.from("workout_exercises").update({ position: i, ...meta(ctx) }).eq("id", id).eq("workout_id", workoutId).select("id").single(),
      "Reordenar",
    );
  }
}

export async function updateProfile(ctx: OpCtx, patch: Record<string, unknown>) {
  check(await ctx.supabase.from("profiles").update(patch).eq("id", ctx.userId).select("id").single(), "Atualizar perfil");
}

function stripUndefined<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}
