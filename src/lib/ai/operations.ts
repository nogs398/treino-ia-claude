import "server-only";
import { z } from "zod";
import * as ops from "../plan-ops";

/**
 * Operações que a IA pode PROPOR. Só são executadas depois que o usuário
 * aprova o cartão na interface (ver /api/chat/actions/[id]).
 */

const exerciseParams = {
  sets: z.number().int().min(1).max(20).optional(),
  reps_min: z.number().int().min(1).max(100).optional(),
  reps_max: z.number().int().min(1).max(100).optional(),
  rest_seconds: z.number().int().min(0).max(900).optional(),
  target_load_kg: z.number().min(0).max(1000).nullable().optional(),
  technique: z.string().max(200).nullable().optional(),
  notes: z.string().max(500).nullable().optional(),
};

const exerciseRef = {
  exercise_id: z.string().uuid().optional(),
  exercise_name: z.string().min(2).max(120).optional(),
  muscle_group: z.string().max(60).optional(),
  equipment: z.string().max(60).nullable().optional(),
};

const exerciseInput = z
  .object({ ...exerciseRef, ...exerciseParams })
  .refine((e) => e.exercise_id || e.exercise_name, "Informe exercise_id ou exercise_name");

const workoutInput = z.object({
  name: z.string().min(1).max(20),
  title: z.string().max(80).nullable().optional(),
  muscle_groups: z.array(z.string().max(40)).max(12).optional(),
  days_of_week: z.array(z.number().int().min(0).max(6)).max(7).optional(),
  notes: z.string().max(500).nullable().optional(),
  exercises: z.array(exerciseInput).max(20).optional(),
});

export const operationSchema = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("create_plan"),
    name: z.string().min(1).max(80),
    goal: z.string().max(40).nullable().optional(),
    notes: z.string().max(1000).nullable().optional(),
    workouts: z.array(workoutInput).min(1).max(7),
  }),
  z.object({ op: z.literal("add_workout"), plan_id: z.string().uuid().optional(), workout: workoutInput }),
  z.object({
    op: z.literal("update_workout"),
    workout_id: z.string().uuid(),
    name: z.string().min(1).max(20).optional(),
    title: z.string().max(80).nullable().optional(),
    muscle_groups: z.array(z.string()).optional(),
    days_of_week: z.array(z.number().int().min(0).max(6)).optional(),
    notes: z.string().max(500).nullable().optional(),
  }),
  z.object({ op: z.literal("archive_workout"), workout_id: z.string().uuid() }),
  z.object({
    op: z.literal("add_exercise"),
    workout_id: z.string().uuid(),
    position: z.number().int().min(0).optional(),
    ...exerciseRef,
    ...exerciseParams,
  }),
  z.object({ op: z.literal("update_exercise"), workout_exercise_id: z.string().uuid(), ...exerciseParams }),
  z.object({ op: z.literal("replace_exercise"), workout_exercise_id: z.string().uuid(), ...exerciseRef, ...exerciseParams }),
  z.object({ op: z.literal("remove_exercise"), workout_exercise_id: z.string().uuid() }),
  z.object({ op: z.literal("reorder_exercises"), workout_id: z.string().uuid(), ordered_ids: z.array(z.string().uuid()).min(1) }),
  z.object({
    op: z.literal("update_profile"),
    goal: z.enum(["hipertrofia", "emagrecimento", "forca", "condicionamento", "saude", "outro"]).optional(),
    experience_level: z.enum(["iniciante", "intermediario", "avancado"]).optional(),
    days_per_week: z.number().int().min(1).max(7).optional(),
    session_minutes: z.number().int().min(15).max(240).optional(),
    restrictions: z.string().max(1000).nullable().optional(),
    preferences: z.string().max(1000).nullable().optional(),
    current_weight_kg: z.number().min(20).max(400).optional(),
  }),
]);

export const proposalSchema = z.object({
  summary: z.string().min(3).max(300),
  reason: z.string().max(1500).optional(),
  operations: z.array(operationSchema).min(1).max(40),
});

export type Operation = z.infer<typeof operationSchema>;
export type Proposal = z.infer<typeof proposalSchema>;

function ref(o: { exercise_id?: string; exercise_name?: string; muscle_group?: string; equipment?: string | null }): ops.ExerciseRef {
  return { exercise_id: o.exercise_id, name: o.exercise_name, muscle_group: o.muscle_group, equipment: o.equipment };
}

function params(o: ops.ExerciseParams): ops.ExerciseParams {
  const { sets, reps_min, reps_max, rest_seconds, target_load_kg, technique, notes } = o;
  return { sets, reps_min, reps_max, rest_seconds, target_load_kg, technique, notes };
}

export async function executeOperation(ctx: ops.OpCtx, op: Operation): Promise<string> {
  switch (op.op) {
    case "create_plan": {
      const r = await ops.createPlan(ctx, {
        name: op.name,
        goal: op.goal,
        notes: op.notes,
        workouts: op.workouts.map((w) => ({ ...w, exercises: w.exercises?.map((e) => ({ ...ref(e), ...params(e) })) })),
      });
      return `Plano "${op.name}" criado com ${r.workout_ids.length} treino(s) e ativado.`;
    }
    case "add_workout": {
      let planId = op.plan_id;
      if (!planId) {
        const { data } = await ctx.supabase.from("workout_plans").select("id").eq("is_active", true).maybeSingle();
        if (!data) throw new Error("Nenhum plano ativo para adicionar o treino");
        planId = data.id;
      }
      await ops.addWorkout(ctx, planId!, {
        ...op.workout,
        exercises: op.workout.exercises?.map((e) => ({ ...ref(e), ...params(e) })),
      });
      return `Treino ${op.workout.name} adicionado.`;
    }
    case "update_workout": {
      const { op: _op, workout_id, ...patch } = op;
      void _op;
      await ops.updateWorkout(ctx, workout_id, patch);
      return "Treino atualizado.";
    }
    case "archive_workout":
      await ops.archiveWorkout(ctx, op.workout_id);
      return "Treino arquivado (histórico preservado).";
    case "add_exercise":
      await ops.addExercise(ctx, op.workout_id, { ...ref(op), ...params(op), position: op.position });
      return `${op.exercise_name ?? "Exercício"} adicionado.`;
    case "update_exercise":
      await ops.updateExercise(ctx, op.workout_exercise_id, params(op));
      return "Exercício atualizado.";
    case "replace_exercise":
      await ops.replaceExercise(ctx, op.workout_exercise_id, ref(op), params(op));
      return `Exercício substituído por ${op.exercise_name ?? "novo exercício"}.`;
    case "remove_exercise":
      await ops.removeExercise(ctx, op.workout_exercise_id);
      return "Exercício removido do treino (histórico preservado).";
    case "reorder_exercises":
      await ops.reorderExercises(ctx, op.workout_id, op.ordered_ids);
      return "Ordem dos exercícios atualizada.";
    case "update_profile": {
      const { op: _op, ...patch } = op;
      void _op;
      await ops.updateProfile(ctx, patch);
      if (patch.current_weight_kg) {
        await ctx.supabase
          .from("body_weight_logs")
          .upsert({ user_id: ctx.userId, weight_kg: patch.current_weight_kg, measured_on: new Date().toISOString().slice(0, 10) }, { onConflict: "user_id,measured_on" });
      }
      return "Perfil atualizado.";
    }
  }
}

/** Descrição legível de cada operação para o cartão de aprovação. */
export function describeOperation(op: Operation): string {
  switch (op.op) {
    case "create_plan":
      return `Criar plano "${op.name}" com ${op.workouts.length} treino(s): ${op.workouts
        .map((w) => `${w.name}${w.title ? ` (${w.title})` : ""} — ${w.exercises?.length ?? 0} exercícios`)
        .join("; ")}`;
    case "add_workout":
      return `Adicionar treino ${op.workout.name}${op.workout.title ? ` (${op.workout.title})` : ""} com ${op.workout.exercises?.length ?? 0} exercícios`;
    case "update_workout":
      return `Atualizar dados do treino${op.name ? ` → ${op.name}` : ""}`;
    case "archive_workout":
      return "Arquivar treino";
    case "add_exercise":
      return `Adicionar ${op.exercise_name ?? "exercício"}${fmtParams(op)}`;
    case "update_exercise":
      return `Ajustar exercício${fmtParams(op)}`;
    case "replace_exercise":
      return `Substituir por ${op.exercise_name ?? "outro exercício"}${fmtParams(op)}`;
    case "remove_exercise":
      return "Remover exercício do treino";
    case "reorder_exercises":
      return "Reordenar exercícios";
    case "update_profile":
      return "Atualizar perfil";
  }
}

function fmtParams(o: ops.ExerciseParams) {
  const parts: string[] = [];
  if (o.sets) parts.push(`${o.sets} séries`);
  if (o.reps_min) parts.push(`${o.reps_min}${o.reps_max && o.reps_max !== o.reps_min ? `–${o.reps_max}` : ""} reps`);
  if (o.rest_seconds !== undefined) parts.push(`${o.rest_seconds}s descanso`);
  if (o.target_load_kg) parts.push(`${o.target_load_kg} kg`);
  return parts.length ? ` (${parts.join(", ")})` : "";
}
