import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import type { Supabase } from "../supabase/server";
import {
  getActivePlan,
  getExerciseProgress,
  getProfile,
  getRecentSessions,
  getTrainingFrequency,
} from "../data";
import { ageFrom } from "../format";
import { COMPARISON_LABEL } from "../progress";
import { describeOperation, proposalSchema, type Operation } from "./operations";

export interface ToolCtx {
  supabase: Supabase;
  userId: string;
  conversationId: string;
}

const exerciseProps = {
  exercise_id: { type: "string", description: "id do catálogo (use search_exercises). Preferível ao nome." },
  exercise_name: { type: "string", description: "Nome do exercício. Se não existir no catálogo, será criado." },
  muscle_group: { type: "string", description: "Grupo muscular (ex.: Peito, Costas, Quadríceps)" },
  equipment: { type: "string" },
  sets: { type: "integer", minimum: 1, maximum: 20 },
  reps_min: { type: "integer", minimum: 1, maximum: 100 },
  reps_max: { type: "integer", minimum: 1, maximum: 100 },
  rest_seconds: { type: "integer", minimum: 0, maximum: 900 },
  target_load_kg: { type: ["number", "null"], description: "Carga alvo. Só informe se houver base no histórico." },
  technique: { type: ["string", "null"], description: "Técnica avançada (drop-set, bi-set, rest-pause...)" },
  notes: { type: ["string", "null"] },
} as const;

const workoutProps = {
  type: "object",
  properties: {
    name: { type: "string", description: "Letra/nome curto: A, B, C..." },
    title: { type: "string", description: "Ex.: Peito, ombro e tríceps" },
    muscle_groups: { type: "array", items: { type: "string" } },
    days_of_week: { type: "array", items: { type: "integer", minimum: 0, maximum: 6 }, description: "0=domingo ... 6=sábado" },
    notes: { type: "string" },
    exercises: { type: "array", items: { type: "object", properties: exerciseProps } },
  },
  required: ["name"],
} as const;

export const TOOLS: Anthropic.Tool[] = [
  {
    name: "get_profile",
    description: "Retorna o perfil do usuário: idade, altura, peso, objetivo, experiência, dias disponíveis, restrições e preferências.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "get_active_plan",
    description:
      "Retorna o plano de treino ativo com todos os treinos (A, B, C...) e seus exercícios, incluindo os ids (workout_id, workout_exercise_id, exercise_id), séries, repetições, descanso, carga alvo e observações. Use antes de propor qualquer alteração.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "search_exercises",
    description: "Busca exercícios no catálogo por nome (parcial) e/ou grupo muscular. Use para obter exercise_id ao propor exercícios.",
    input_schema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Parte do nome, ex.: 'extensora', 'supino'" },
        muscle_group: { type: "string" },
      },
    },
  },
  {
    name: "get_exercise_progress",
    description:
      "Analisa a evolução real de um exercício: sessões (com todas as séries), última carga, comparação com a sessão anterior, melhor carga, melhor 1RM estimado, volume e tendência em 4 e 12 semanas. Informe exercise_id ou exercise_name.",
    input_schema: {
      type: "object",
      properties: {
        exercise_id: { type: "string" },
        exercise_name: { type: "string" },
        last_sessions: { type: "integer", minimum: 1, maximum: 30, description: "Quantas sessões detalhar (padrão 8)" },
      },
    },
  },
  {
    name: "get_training_frequency",
    description: "Frequência de treino: total de sessões, média semanal, sessões por semana, por treino e dias desde o último treino.",
    input_schema: { type: "object", properties: { days: { type: "integer", minimum: 7, maximum: 365 } } },
  },
  {
    name: "list_recent_sessions",
    description: "Lista as sessões de treino mais recentes, com os exercícios e séries realizados.",
    input_schema: { type: "object", properties: { limit: { type: "integer", minimum: 1, maximum: 20 } } },
  },
  {
    name: "save_memory",
    description:
      "Guarda um fato duradouro sobre o usuário para lembrar em conversas futuras (ex.: dor no ombro direito, prefere halteres, treina às 6h). Não use para dados que já estão no banco (cargas, treinos).",
    input_schema: { type: "object", properties: { content: { type: "string" } }, required: ["content"] },
  },
  {
    name: "propose_changes",
    description: `Propõe alterações no planejamento ou perfil. NADA é alterado imediatamente: o usuário vê um cartão e precisa aprovar.
Agrupe numa única proposta todas as operações de um mesmo pedido.
Operações (campo "op"):
- create_plan: {name, goal?, notes?, workouts:[{name, title?, muscle_groups?, days_of_week?, exercises:[{exercise_id|exercise_name, sets, reps_min, reps_max, rest_seconds, target_load_kg?, technique?, notes?}]}]} — desativa o plano atual (preservado) e ativa o novo.
- add_workout: {plan_id?, workout:{...como acima}}
- update_workout: {workout_id, name?, title?, muscle_groups?, days_of_week?, notes?}
- archive_workout: {workout_id}
- add_exercise: {workout_id, exercise_id|exercise_name, muscle_group?, position?, sets, reps_min, reps_max, rest_seconds, target_load_kg?, notes?}
- update_exercise: {workout_exercise_id, sets?, reps_min?, reps_max?, rest_seconds?, target_load_kg?, technique?, notes?}
- replace_exercise: {workout_exercise_id, exercise_id|exercise_name, ...parâmetros opcionais} — mantém posição e parâmetros se omitidos.
- remove_exercise: {workout_exercise_id}
- reorder_exercises: {workout_id, ordered_ids:[workout_exercise_id...]}
- update_profile: {goal?, experience_level?, days_per_week?, session_minutes?, restrictions?, preferences?, current_weight_kg?}`,
    input_schema: {
      type: "object",
      properties: {
        summary: { type: "string", description: "Título curto da proposta, ex.: 'Trocar cadeira extensora por agachamento búlgaro'" },
        reason: { type: "string", description: "Justificativa breve, baseada nos dados do usuário" },
        operations: {
          type: "array",
          items: {
            type: "object",
            properties: {
              op: {
                type: "string",
                enum: [
                  "create_plan", "add_workout", "update_workout", "archive_workout", "add_exercise",
                  "update_exercise", "replace_exercise", "remove_exercise", "reorder_exercises", "update_profile",
                ],
              },
              name: { type: "string" },
              goal: { type: "string" },
              plan_id: { type: "string" },
              workout_id: { type: "string" },
              workout_exercise_id: { type: "string" },
              position: { type: "integer" },
              workouts: { type: "array", items: workoutProps },
              workout: workoutProps,
              ordered_ids: { type: "array", items: { type: "string" } },
              title: { type: "string" },
              muscle_groups: { type: "array", items: { type: "string" } },
              days_of_week: { type: "array", items: { type: "integer" } },
              experience_level: { type: "string" },
              days_per_week: { type: "integer" },
              session_minutes: { type: "integer" },
              restrictions: { type: "string" },
              preferences: { type: "string" },
              current_weight_kg: { type: "number" },
              ...exerciseProps,
            },
            required: ["op"],
          },
        },
      },
      required: ["summary", "operations"],
    },
  },
];

type Input = Record<string, unknown>;

async function resolveExerciseId(ctx: ToolCtx, input: Input): Promise<{ id: string; name: string } | null> {
  if (typeof input.exercise_id === "string") {
    const { data } = await ctx.supabase.from("exercises").select("id, name").eq("id", input.exercise_id).maybeSingle();
    if (data) return data;
  }
  if (typeof input.exercise_name === "string") {
    const term = input.exercise_name.trim();
    const { data } = await ctx.supabase.from("exercises").select("id, name").ilike("name", `%${term}%`).limit(10);
    if (!data?.length) return null;
    // Prefere um exercício que já tenha registros
    const { data: logged } = await ctx.supabase.from("set_logs").select("exercise_id").in("exercise_id", data.map((d) => d.id)).limit(1);
    return data.find((d) => d.id === logged?.[0]?.exercise_id) ?? data.find((d) => d.name.toLowerCase() === term.toLowerCase()) ?? data[0];
  }
  return null;
}

/** Nomes legíveis para o cartão de aprovação. */
async function labelOperations(ctx: ToolCtx, operations: Operation[]) {
  const weIds = operations.flatMap((o) => ("workout_exercise_id" in o ? [o.workout_exercise_id] : []));
  const wIds = operations.flatMap((o) => ("workout_id" in o ? [o.workout_id] : []));
  const names: Record<string, string> = {};
  if (weIds.length) {
    const { data } = await ctx.supabase.from("workout_exercises").select("id, exercise:exercises(name), workout:workouts(name)").in("id", weIds);
    for (const r of (data ?? []) as unknown as { id: string; exercise: { name: string }; workout: { name: string } }[]) {
      names[r.id] = `${r.exercise?.name} (treino ${r.workout?.name})`;
    }
  }
  if (wIds.length) {
    const { data } = await ctx.supabase.from("workouts").select("id, name, title").in("id", wIds);
    for (const r of data ?? []) names[r.id] = `treino ${r.name}${r.title ? ` – ${r.title}` : ""}`;
  }
  return operations.map((op) => {
    let text = describeOperation(op);
    if ("workout_exercise_id" in op && names[op.workout_exercise_id]) {
      text =
        op.op === "replace_exercise"
          ? `${names[op.workout_exercise_id]} → ${op.exercise_name ?? "novo exercício"}`
          : `${text}: ${names[op.workout_exercise_id]}`;
    } else if ("workout_id" in op && names[op.workout_id]) {
      text = `${text} — ${names[op.workout_id]}`;
    }
    return text;
  });
}

export async function runTool(ctx: ToolCtx, name: string, input: Input): Promise<{ result: unknown; pendingActionId?: string }> {
  const { supabase, userId } = ctx;
  switch (name) {
    case "get_profile": {
      const p = await getProfile(supabase, userId);
      const { data: w } = await supabase.from("body_weight_logs").select("weight_kg, measured_on").order("measured_on", { ascending: false }).limit(5);
      return { result: p ? { ...p, age: ageFrom(p.birth_date), recent_weights: w ?? [] } : { error: "Perfil não encontrado" } };
    }
    case "get_active_plan": {
      const plan = await getActivePlan(supabase);
      if (!plan) return { result: { active_plan: null, message: "O usuário não tem plano de treino ativo." } };
      return {
        result: {
          plan_id: plan.id,
          name: plan.name,
          goal: plan.goal,
          started_on: plan.started_on,
          workouts: plan.workouts.map((w) => ({
            workout_id: w.id,
            name: w.name,
            title: w.title,
            muscle_groups: w.muscle_groups,
            days_of_week: w.days_of_week,
            exercises: w.workout_exercises.map((we) => ({
              workout_exercise_id: we.id,
              exercise_id: we.exercise_id,
              name: we.exercise.name,
              muscle_group: we.exercise.muscle_group,
              position: we.position,
              sets: we.sets,
              reps: `${we.reps_min}-${we.reps_max}`,
              rest_seconds: we.rest_seconds,
              target_load_kg: we.target_load_kg,
              technique: we.technique,
              notes: we.notes,
            })),
          })),
        },
      };
    }
    case "search_exercises": {
      let q = supabase.from("exercises").select("id, name, muscle_group, equipment").order("name").limit(40);
      if (typeof input.query === "string" && input.query) q = q.ilike("name", `%${input.query}%`);
      if (typeof input.muscle_group === "string" && input.muscle_group) q = q.ilike("muscle_group", `%${input.muscle_group}%`);
      const { data } = await q;
      return { result: data ?? [] };
    }
    case "get_exercise_progress": {
      const ex = await resolveExerciseId(ctx, input);
      if (!ex) return { result: { error: "Exercício não encontrado no catálogo." } };
      const { sessions, progress } = await getExerciseProgress(supabase, ex.id);
      if (sessions.length === 0) return { result: { exercise: ex.name, sessions_count: 0, message: "Nenhum registro de execução para este exercício." } };
      const n = typeof input.last_sessions === "number" ? input.last_sessions : 8;
      return {
        result: {
          exercise: ex.name,
          exercise_id: ex.id,
          ...progress,
          last_comparison: progress.last ? COMPARISON_LABEL[progress.last.comparison] : null,
          recent_sessions: sessions.slice(-n).map((s) => ({
            date: s.date.slice(0, 10),
            sets: s.sets.map((x) => `${x.reps}x${x.weight_kg}kg`).join(", "),
            top_weight: s.top_weight,
            reps_at_top: s.reps_at_top,
            volume: s.volume,
            est_1rm: s.est_1rm,
          })),
        },
      };
    }
    case "get_training_frequency": {
      const days = typeof input.days === "number" ? input.days : 56;
      return { result: await getTrainingFrequency(supabase, days) };
    }
    case "list_recent_sessions": {
      const limit = typeof input.limit === "number" ? input.limit : 5;
      const sessions = await getRecentSessions(supabase, limit);
      const ids = sessions.map((s) => s.id);
      const { data: sets } = ids.length
        ? await supabase.from("set_logs").select("session_id, exercise_name, set_number, reps, weight_kg, is_warmup").in("session_id", ids).order("set_number")
        : { data: [] };
      return {
        result: sessions.map((s) => {
          const byEx: Record<string, string[]> = {};
          (sets ?? [])
            .filter((x) => x.session_id === s.id)
            .forEach((x) => (byEx[x.exercise_name] ??= []).push(`${x.reps}x${Number(x.weight_kg)}kg${x.is_warmup ? " (aquec.)" : ""}`));
          return { date: s.started_at, workout: s.workout_name, finished: !!s.finished_at, effort: s.perceived_effort, notes: s.notes, exercises: byEx };
        }),
      };
    }
    case "save_memory": {
      const content = String(input.content ?? "").slice(0, 500);
      if (!content) return { result: { error: "Conteúdo vazio" } };
      await supabase.from("ai_memories").insert({ user_id: userId, content });
      return { result: { ok: true } };
    }
    case "propose_changes": {
      const parsed = proposalSchema.safeParse(input);
      if (!parsed.success) {
        return { result: { error: "Proposta inválida. Corrija e tente novamente.", issues: parsed.error.issues.slice(0, 10) } };
      }
      const details = await labelOperations(ctx, parsed.data.operations);
      const { data, error } = await supabase
        .from("ai_pending_actions")
        .insert({
          user_id: userId,
          conversation_id: ctx.conversationId,
          summary: parsed.data.summary,
          reason: parsed.data.reason ?? null,
          operations: parsed.data.operations,
          details,
        })
        .select("id")
        .single();
      if (error) return { result: { error: error.message } };
      return {
        result: {
          status: "aguardando_aprovacao",
          proposal_id: data.id,
          message: "Proposta exibida ao usuário como cartão de aprovação. Nada foi alterado ainda. Não repita a chamada; aguarde a decisão.",
        },
        pendingActionId: data.id,
      };
    }
    default:
      return { result: { error: `Ferramenta desconhecida: ${name}` } };
  }
}
