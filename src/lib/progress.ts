/**
 * Cálculos de progressão. Funções puras — usadas pelas telas e pela IA.
 */

export interface LoggedSet {
  session_id: string;
  set_number: number;
  reps: number;
  weight_kg: number;
  is_warmup?: boolean;
  rpe?: number | null;
  created_at?: string;
}

export interface SessionPerformance {
  session_id: string;
  date: string;
  sets: { set_number: number; reps: number; weight_kg: number; rpe?: number | null }[];
  top_weight: number;
  reps_at_top: number;
  total_reps: number;
  volume: number;
  est_1rm: number;
}

export type Comparison =
  | "primeira_vez"
  | "carga_aumentou"
  | "carga_diminuiu"
  | "mais_reps"
  | "menos_reps"
  | "manteve";

export const COMPARISON_LABEL: Record<Comparison, string> = {
  primeira_vez: "Primeiro registro",
  carga_aumentou: "Carga aumentou",
  carga_diminuiu: "Carga diminuiu",
  mais_reps: "Mais repetições com a mesma carga",
  menos_reps: "Menos repetições com a mesma carga",
  manteve: "Manteve o desempenho",
};

/** 1RM estimado (Epley). Para 1 rep devolve a própria carga. */
export function estimate1RM(weight: number, reps: number): number {
  if (reps <= 0 || weight <= 0) return 0;
  if (reps === 1) return weight;
  return round(weight * (1 + reps / 30));
}

export function round(n: number, d = 1) {
  const f = 10 ** d;
  return Math.round(n * f) / f;
}

/** Agrupa séries (de um exercício) por sessão, em ordem cronológica. */
export function summarizeSessions(
  sets: LoggedSet[],
  sessionDates: Record<string, string>,
): SessionPerformance[] {
  const bySession = new Map<string, LoggedSet[]>();
  for (const s of sets) {
    if (s.is_warmup) continue;
    const arr = bySession.get(s.session_id) ?? [];
    arr.push(s);
    bySession.set(s.session_id, arr);
  }
  const result: SessionPerformance[] = [];
  for (const [session_id, list] of bySession) {
    list.sort((a, b) => a.set_number - b.set_number);
    const top_weight = Math.max(...list.map((s) => Number(s.weight_kg)));
    const reps_at_top = Math.max(...list.filter((s) => Number(s.weight_kg) === top_weight).map((s) => s.reps));
    const total_reps = list.reduce((a, s) => a + s.reps, 0);
    const volume = round(list.reduce((a, s) => a + s.reps * Number(s.weight_kg), 0));
    const est_1rm = Math.max(...list.map((s) => estimate1RM(Number(s.weight_kg), s.reps)));
    result.push({
      session_id,
      date: sessionDates[session_id] ?? list[0].created_at ?? "",
      sets: list.map((s) => ({ set_number: s.set_number, reps: s.reps, weight_kg: Number(s.weight_kg), rpe: s.rpe })),
      top_weight,
      reps_at_top,
      total_reps,
      volume,
      est_1rm,
    });
  }
  return result.sort((a, b) => a.date.localeCompare(b.date));
}

export function compare(current: SessionPerformance, previous?: SessionPerformance): Comparison {
  if (!previous) return "primeira_vez";
  if (current.top_weight > previous.top_weight) return "carga_aumentou";
  if (current.top_weight < previous.top_weight) return "carga_diminuiu";
  if (current.reps_at_top > previous.reps_at_top) return "mais_reps";
  if (current.reps_at_top < previous.reps_at_top) return "menos_reps";
  return "manteve";
}

export interface ExerciseProgress {
  sessions_count: number;
  last?: SessionPerformance & { comparison: Comparison };
  previous?: SessionPerformance;
  best_weight?: { weight_kg: number; reps: number; date: string };
  best_1rm?: { value: number; date: string };
  best_volume?: { value: number; date: string };
  change_1rm_4w?: number | null; // % de variação
  change_1rm_12w?: number | null;
  trend: "subindo" | "estavel" | "caindo" | "insuficiente";
}

function pctChangeSince(sessions: SessionPerformance[], days: number): number | null {
  if (sessions.length < 2) return null;
  const last = sessions[sessions.length - 1];
  const cutoff = new Date(new Date(last.date).getTime() - days * 86400000).toISOString();
  const baseline = [...sessions].reverse().find((s) => s.date <= cutoff) ?? sessions[0];
  if (baseline === last || baseline.est_1rm === 0) return null;
  return round(((last.est_1rm - baseline.est_1rm) / baseline.est_1rm) * 100);
}

export function analyzeProgress(sessions: SessionPerformance[]): ExerciseProgress {
  if (sessions.length === 0) return { sessions_count: 0, trend: "insuficiente" };
  const last = sessions[sessions.length - 1];
  const previous = sessions[sessions.length - 2];
  let bestW = sessions[0], best1 = sessions[0], bestV = sessions[0];
  for (const s of sessions) {
    if (s.top_weight > bestW.top_weight || (s.top_weight === bestW.top_weight && s.reps_at_top > bestW.reps_at_top)) bestW = s;
    if (s.est_1rm > best1.est_1rm) best1 = s;
    if (s.volume > bestV.volume) bestV = s;
  }
  const c4 = pctChangeSince(sessions, 28);
  const c12 = pctChangeSince(sessions, 84);
  const ref = c4 ?? c12;
  const trend: ExerciseProgress["trend"] =
    sessions.length < 3 || ref === null ? "insuficiente" : ref > 2 ? "subindo" : ref < -2 ? "caindo" : "estavel";
  return {
    sessions_count: sessions.length,
    last: { ...last, comparison: compare(last, previous) },
    previous,
    best_weight: { weight_kg: bestW.top_weight, reps: bestW.reps_at_top, date: bestW.date },
    best_1rm: { value: best1.est_1rm, date: best1.date },
    best_volume: { value: bestV.volume, date: bestV.date },
    change_1rm_4w: c4,
    change_1rm_12w: c12,
    trend,
  };
}
