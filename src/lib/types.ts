export type Goal = "hipertrofia" | "emagrecimento" | "forca" | "condicionamento" | "saude" | "outro";
export type Experience = "iniciante" | "intermediario" | "avancado";

export interface Profile {
  id: string;
  full_name: string | null;
  birth_date: string | null;
  height_cm: number | null;
  current_weight_kg: number | null;
  sex: "masculino" | "feminino" | "outro" | null;
  goal: Goal | null;
  experience_level: Experience | null;
  days_per_week: number | null;
  session_minutes: number | null;
  restrictions: string | null;
  preferences: string | null;
}

export interface Exercise {
  id: string;
  user_id: string | null;
  name: string;
  muscle_group: string;
  equipment: string | null;
}

export interface WorkoutExercise {
  id: string;
  workout_id: string;
  exercise_id: string;
  position: number;
  sets: number;
  reps_min: number;
  reps_max: number;
  rest_seconds: number;
  target_load_kg: number | null;
  technique: string | null;
  notes: string | null;
  archived_at?: string | null;
  exercise: Exercise;
}

export interface Workout {
  id: string;
  plan_id: string;
  name: string;
  title: string | null;
  muscle_groups: string[];
  days_of_week: number[];
  position: number;
  notes: string | null;
  archived_at?: string | null;
  workout_exercises: WorkoutExercise[];
}

export interface WorkoutPlan {
  id: string;
  name: string;
  goal: string | null;
  notes: string | null;
  is_active: boolean;
  started_on: string;
  workouts: Workout[];
}

export interface WorkoutSession {
  id: string;
  workout_id: string | null;
  workout_name: string;
  started_at: string;
  finished_at: string | null;
  perceived_effort: number | null;
  notes: string | null;
}

export interface SetLog {
  id: string;
  session_id: string;
  exercise_id: string;
  workout_exercise_id: string | null;
  exercise_name: string;
  set_number: number;
  reps: number;
  weight_kg: number;
  rpe: number | null;
  is_warmup: boolean;
  created_at: string;
}

export const GOAL_LABEL: Record<Goal, string> = {
  hipertrofia: "Hipertrofia",
  emagrecimento: "Emagrecimento",
  forca: "Força",
  condicionamento: "Condicionamento",
  saude: "Saúde",
  outro: "Outro",
};

export const EXPERIENCE_LABEL: Record<Experience, string> = {
  iniciante: "Iniciante",
  intermediario: "Intermediário",
  avancado: "Avançado",
};

export const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

export const MUSCLE_GROUPS = [
  "Peito", "Costas", "Ombros", "Trapézio", "Bíceps", "Tríceps", "Antebraço",
  "Quadríceps", "Posterior de coxa", "Glúteos", "Adutores", "Panturrilha", "Abdômen", "Cardio", "Outro",
];
