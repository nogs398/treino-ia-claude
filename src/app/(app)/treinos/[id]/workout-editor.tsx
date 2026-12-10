"use client";
import { useMemo, useState, useTransition } from "react";
import { ArrowDown, ArrowUp, ChevronDown, Plus, Trash2 } from "lucide-react";
import type { Exercise, Workout, WorkoutExercise } from "@/lib/types";
import { MUSCLE_GROUPS } from "@/lib/types";
import { fmtKg, fmtReps, fmtRest } from "@/lib/format";
import { DaysPicker } from "@/components/days-picker";
import {
  addExerciseAction,
  archiveWorkoutAction,
  moveExerciseAction,
  removeExerciseAction,
  updateExerciseAction,
  updateWorkoutAction,
} from "../actions";

export function WorkoutEditor({ workout, catalog }: { workout: Workout; catalog: Exercise[] }) {
  const [pending, start] = useTransition();
  const ids = workout.workout_exercises.map((we) => we.id);

  function move(index: number, dir: -1 | 1) {
    const next = [...ids];
    const j = index + dir;
    if (j < 0 || j >= next.length) return;
    [next[index], next[j]] = [next[j], next[index]];
    start(() => moveExerciseAction(workout.id, next));
  }

  return (
    <div className="space-y-6">
      <details className="card">
        <summary className="flex cursor-pointer items-center justify-between text-sm font-semibold">
          Dados do treino <ChevronDown size={16} className="text-muted" />
        </summary>
        <form action={updateWorkoutAction.bind(null, workout.id)} className="mt-3 space-y-3">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="label">Nome</label>
              <input name="name" defaultValue={workout.name} className="input" required maxLength={20} />
            </div>
            <div className="col-span-2">
              <label className="label">Descrição</label>
              <input name="title" defaultValue={workout.title ?? ""} className="input" />
            </div>
          </div>
          <div>
            <label className="label">Grupos musculares</label>
            <input name="muscle_groups" defaultValue={workout.muscle_groups.join(", ")} className="input" />
          </div>
          <DaysPicker value={workout.days_of_week} />
          <div>
            <label className="label">Observações</label>
            <textarea name="notes" defaultValue={workout.notes ?? ""} rows={2} className="input" />
          </div>
          <div className="flex gap-2">
            <button className="btn-primary flex-1">Salvar</button>
            <button
              type="button"
              className="btn-danger"
              onClick={() => {
                if (confirm("Remover este treino do plano? O histórico de execuções é mantido.")) start(() => archiveWorkoutAction(workout.id));
              }}
            >
              <Trash2 size={16} />
            </button>
          </div>
        </form>
      </details>

      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">
          Exercícios ({workout.workout_exercises.length})
        </h2>
        <div className={`space-y-2 ${pending ? "opacity-60" : ""}`}>
          {workout.workout_exercises.map((we, i) => (
            <ExerciseRow
              key={we.id}
              we={we}
              index={i}
              total={ids.length}
              workoutId={workout.id}
              onMove={move}
            />
          ))}
          {workout.workout_exercises.length === 0 && (
            <p className="card text-center text-sm text-muted">Nenhum exercício ainda. Adicione abaixo ou peça ao Coach IA.</p>
          )}
        </div>
      </section>

      <AddExercise workoutId={workout.id} catalog={catalog} />
    </div>
  );
}

function ExerciseRow({
  we,
  index,
  total,
  workoutId,
  onMove,
}: {
  we: WorkoutExercise;
  index: number;
  total: number;
  workoutId: string;
  onMove: (i: number, dir: -1 | 1) => void;
}) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  return (
    <div className="card p-3">
      <div className="flex items-center gap-2">
        <div className="flex flex-col">
          <button type="button" aria-label="Subir" disabled={index === 0} onClick={() => onMove(index, -1)} className="p-1 text-muted disabled:opacity-20">
            <ArrowUp size={16} />
          </button>
          <button type="button" aria-label="Descer" disabled={index === total - 1} onClick={() => onMove(index, 1)} className="p-1 text-muted disabled:opacity-20">
            <ArrowDown size={16} />
          </button>
        </div>
        <button type="button" onClick={() => setOpen(!open)} className="min-w-0 flex-1 text-left">
          <p className="truncate font-semibold">{index + 1}. {we.exercise.name}</p>
          <p className="text-sm text-muted">
            {we.sets} × {fmtReps(we.reps_min, we.reps_max)} · {fmtRest(we.rest_seconds)}
            {we.target_load_kg ? ` · ${fmtKg(we.target_load_kg)}` : ""}
          </p>
          {we.notes && !open && <p className="mt-0.5 truncate text-xs text-muted/80">{we.notes}</p>}
        </button>
        <ChevronDown size={18} className={`text-muted transition ${open ? "rotate-180" : ""}`} />
      </div>
      {open && (
        <form
          action={(fd) => start(async () => { await updateExerciseAction(workoutId, we.id, fd); setOpen(false); })}
          className="mt-3 space-y-3 border-t border-line pt-3"
        >
          <ParamsFields we={we} />
          <div className="flex gap-2">
            <button className="btn-primary flex-1" disabled={pending}>Salvar</button>
            <button
              type="button"
              className="btn-danger"
              disabled={pending}
              onClick={() => {
                if (confirm(`Remover ${we.exercise.name} do treino? O histórico é mantido.`)) start(() => removeExerciseAction(workoutId, we.id));
              }}
            >
              <Trash2 size={16} /> Remover
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

function ParamsFields({ we }: { we?: Partial<WorkoutExercise> }) {
  return (
    <>
      <div className="grid grid-cols-4 gap-2">
        <div>
          <label className="label">Séries</label>
          <input name="sets" type="number" inputMode="numeric" min={1} max={20} defaultValue={we?.sets ?? 3} className="input px-2 text-center" />
        </div>
        <div>
          <label className="label">Reps mín</label>
          <input name="reps_min" type="number" inputMode="numeric" min={1} defaultValue={we?.reps_min ?? 8} className="input px-2 text-center" />
        </div>
        <div>
          <label className="label">Reps máx</label>
          <input name="reps_max" type="number" inputMode="numeric" min={1} defaultValue={we?.reps_max ?? 12} className="input px-2 text-center" />
        </div>
        <div>
          <label className="label">Desc. (s)</label>
          <input name="rest_seconds" type="number" inputMode="numeric" min={0} step={15} defaultValue={we?.rest_seconds ?? 90} className="input px-2 text-center" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="label">Carga atual (kg)</label>
          <input name="target_load_kg" type="number" inputMode="decimal" step="0.5" min={0} defaultValue={we?.target_load_kg ?? ""} className="input" />
        </div>
        <div>
          <label className="label">Técnica</label>
          <input name="technique" defaultValue={we?.technique ?? ""} placeholder="drop-set, bi-set..." className="input" />
        </div>
      </div>
      <div>
        <label className="label">Observações</label>
        <textarea name="notes" defaultValue={we?.notes ?? ""} rows={2} className="input" placeholder="Pegada, amplitude, ajuste do banco..." />
      </div>
    </>
  );
}

function AddExercise({ workoutId, catalog }: { workoutId: string; catalog: Exercise[] }) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Exercise | null>(null);
  const [group, setGroup] = useState("");
  const [pending, start] = useTransition();

  const matches = useMemo(() => {
    const q = query.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
    return catalog
      .filter((e) => (!group || e.muscle_group === group) && (!q || e.name.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "").includes(q)))
      .slice(0, 8);
  }, [catalog, query, group]);

  const exact = catalog.some((e) => e.name.toLowerCase() === query.trim().toLowerCase());

  return (
    <section className="card">
      <h2 className="mb-3 flex items-center gap-2 font-semibold"><Plus size={18} /> Adicionar exercício</h2>
      <form
        action={(fd) =>
          start(async () => {
            await addExerciseAction(workoutId, fd);
            setSelected(null);
            setQuery("");
          })
        }
        className="space-y-3"
      >
        {selected ? (
          <div className="flex items-center justify-between rounded-xl border border-accent/50 bg-accent/10 px-3 py-2.5">
            <div>
              <p className="font-semibold">{selected.name}</p>
              <p className="text-xs text-muted">{selected.muscle_group}</p>
            </div>
            <button type="button" className="text-sm text-muted" onClick={() => setSelected(null)}>Trocar</button>
            <input type="hidden" name="exercise_id" value={selected.id} />
          </div>
        ) : (
          <>
            <div className="grid grid-cols-5 gap-2">
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar exercício..." className="input col-span-3" />
              <select value={group} onChange={(e) => setGroup(e.target.value)} className="input col-span-2 px-2">
                <option value="">Todos</option>
                {MUSCLE_GROUPS.map((g) => <option key={g}>{g}</option>)}
              </select>
            </div>
            <ul className="max-h-60 divide-y divide-line overflow-y-auto rounded-xl border border-line">
              {matches.map((e) => (
                <li key={e.id}>
                  <button type="button" onClick={() => setSelected(e)} className="flex w-full justify-between px-3 py-2.5 text-left text-sm hover:bg-surface-2">
                    <span>{e.name}</span>
                    <span className="text-muted">{e.muscle_group}</span>
                  </button>
                </li>
              ))}
              {query.trim().length > 2 && !exact && (
                <li className="space-y-2 p-3">
                  <p className="text-sm">Criar <strong>{query.trim()}</strong> como novo exercício:</p>
                  <input type="hidden" name="exercise_name" value={query.trim()} />
                  <select name="muscle_group" className="input" defaultValue={group || "Outro"}>
                    {MUSCLE_GROUPS.map((g) => <option key={g}>{g}</option>)}
                  </select>
                </li>
              )}
            </ul>
          </>
        )}
        {(selected || (query.trim().length > 2 && !exact)) && (
          <>
            <ParamsFields />
            <button className="btn-primary w-full" disabled={pending}>{pending ? "Salvando..." : "Adicionar ao treino"}</button>
          </>
        )}
      </form>
    </section>
  );
}
