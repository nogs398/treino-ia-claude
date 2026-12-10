import { notFound } from "next/navigation";
import { Play } from "lucide-react";
import { requireUser } from "@/lib/supabase/server";
import { getWorkout } from "@/lib/data";
import { PageHeader } from "@/components/ui";
import type { Exercise } from "@/lib/types";
import { WorkoutEditor } from "./workout-editor";
import { startSessionAction } from "../../sessao/actions";

export default async function WorkoutPage({ params }: PageProps<"/treinos/[id]">) {
  const { id } = await params;
  const { supabase } = await requireUser();
  const [workout, { data: catalog }, { data: changes }] = await Promise.all([
    getWorkout(supabase, id),
    supabase.from("exercises").select("id, user_id, name, muscle_group, equipment").order("muscle_group").order("name"),
    supabase
      .from("workout_changes")
      .select("id, entity_type, action, source, reason, created_at, after")
      .or(`entity_id.eq.${id},after->>workout_id.eq.${id}`)
      .order("created_at", { ascending: false })
      .limit(15),
  ]);
  if (!workout) notFound();

  return (
    <>
      <PageHeader
        back="/treinos"
        title={`Treino ${workout.name}`}
        subtitle={workout.title ?? undefined}
        action={
          <form action={startSessionAction.bind(null, workout.id)}>
            <button className="btn-primary" disabled={workout.workout_exercises.length === 0}>
              <Play size={16} /> Treinar
            </button>
          </form>
        }
      />
      <WorkoutEditor workout={workout} catalog={(catalog ?? []) as Exercise[]} />

      {changes && changes.length > 0 && (
        <details className="card mt-6">
          <summary className="cursor-pointer text-sm font-semibold">Histórico de alterações</summary>
          <ul className="mt-3 space-y-2 text-sm">
            {changes.map((c) => (
              <li key={c.id} className="flex gap-2">
                <span className={`chip shrink-0 ${c.source === "ai" ? "border-accent/40 text-accent" : ""}`}>{c.source === "ai" ? "IA" : "Você"}</span>
                <span className="text-muted">
                  {new Date(c.created_at).toLocaleDateString("pt-BR")} ·{" "}
                  {c.action === "create" ? "criou" : c.action === "archive" ? "removeu" : "alterou"}{" "}
                  {c.entity_type === "workout_exercises" ? "exercício" : "treino"}
                  {c.reason ? ` — ${c.reason}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
