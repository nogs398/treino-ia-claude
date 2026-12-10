"use client";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { Check, ChevronLeft, Minus, Plus, Timer, TrendingDown, TrendingUp, X } from "lucide-react";
import { cn, fmtDate, fmtReps, fmtRest } from "@/lib/format";
import { deleteSessionAction, deleteSetAction, finishSessionAction, logSetAction } from "../actions";

export interface RunnerExercise {
  workoutExerciseId: string | null;
  exerciseId: string;
  name: string;
  sets: number;
  repsMin: number;
  repsMax: number;
  restSeconds: number;
  targetLoad: number | null;
  technique: string | null;
  notes: string | null;
}

interface Logged {
  id: string;
  exercise_id: string;
  set_number: number;
  reps: number;
  weight_kg: number;
}

type LastPerf = Record<string, { date: string; sets: { set_number: number; reps: number; weight_kg: number }[] }>;

interface Row {
  setNumber: number;
  weight: string;
  reps: string;
  logId: string | null;
  saving: boolean;
  error?: string;
}

export function SessionRunner({
  session,
  exercises,
  logged,
  last,
}: {
  session: { id: string; name: string; startedAt: string };
  exercises: RunnerExercise[];
  logged: Logged[];
  last: LastPerf;
}) {
  const [rest, setRest] = useState<{ until: number; total: number } | null>(null);
  const [finishing, setFinishing] = useState(false);

  const doneSets = useRef(new Set(logged.map((l) => `${l.exercise_id}:${l.set_number}`)));
  const [doneCount, setDoneCount] = useState(logged.length);
  const totalPlanned = exercises.reduce((a, e) => a + Math.max(e.sets, 1), 0);

  return (
    <div className="-mt-5 pb-32">
      <div className="sticky top-12 z-20 -mx-4 border-b border-line bg-bg/90 px-4 py-3 backdrop-blur-lg">
        <div className="flex items-center justify-between gap-3">
          <Link href="/treinos" className="text-muted" aria-label="Sair">
            <ChevronLeft size={22} />
          </Link>
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{session.name}</p>
            <p className="text-xs text-muted">
              <Elapsed since={session.startedAt} /> · {doneCount}/{totalPlanned} séries
            </p>
          </div>
          <button className="btn-primary px-3 py-2" onClick={() => setFinishing(true)}>
            Finalizar
          </button>
        </div>
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-surface-2">
          <div className="h-full bg-accent transition-all" style={{ width: `${Math.min(100, (doneCount / Math.max(totalPlanned, 1)) * 100)}%` }} />
        </div>
      </div>

      <div className="mt-4 space-y-4">
        {exercises.map((ex, i) => (
          <ExerciseCard
            key={ex.exerciseId}
            index={i}
            ex={ex}
            sessionId={session.id}
            logged={logged.filter((l) => l.exercise_id === ex.exerciseId)}
            last={last[ex.exerciseId]}
            onSetDone={(setNumber, done) => {
              const key = `${ex.exerciseId}:${setNumber}`;
              if (done) doneSets.current.add(key);
              else doneSets.current.delete(key);
              setDoneCount(doneSets.current.size);
              if (done && ex.restSeconds > 0) setRest({ until: Date.now() + ex.restSeconds * 1000, total: ex.restSeconds });
            }}
          />
        ))}
        {exercises.length === 0 && <p className="card text-center text-muted">Este treino não tem exercícios.</p>}
      </div>

      {rest && <RestTimer rest={rest} onChange={setRest} />}
      {finishing && <FinishSheet sessionId={session.id} hasSets={doneCount > 0} onClose={() => setFinishing(false)} />}
    </div>
  );
}

function ExerciseCard({
  ex,
  index,
  sessionId,
  logged,
  last,
  onSetDone,
}: {
  ex: RunnerExercise;
  index: number;
  sessionId: string;
  logged: Logged[];
  last?: LastPerf[string];
  onSetDone: (setNumber: number, done: boolean) => void;
}) {
  const initialRows = useMemo<Row[]>(() => {
    const count = Math.max(ex.sets, logged.length ? Math.max(...logged.map((l) => l.set_number)) : 0, 1);
    return Array.from({ length: count }, (_, k) => {
      const n = k + 1;
      const l = logged.find((x) => x.set_number === n);
      const prev = last?.sets.find((s) => s.set_number === n) ?? last?.sets[last.sets.length - 1];
      const weight = l?.weight_kg ?? prev?.weight_kg ?? ex.targetLoad ?? "";
      return {
        setNumber: n,
        weight: weight === "" ? "" : String(weight),
        reps: l ? String(l.reps) : "",
        logId: l?.id ?? null,
        saving: false,
      };
    });
  }, [ex, logged, last]);

  const [rows, setRows] = useState<Row[]>(initialRows);
  const [, start] = useTransition();
  const allDone = rows.every((r) => r.logId);

  function update(i: number, patch: Partial<Row>) {
    setRows((rs) => rs.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  }

  function toggle(i: number) {
    const row = rows[i];
    if (row.logId) {
      const id = row.logId;
      update(i, { logId: null });
      onSetDone(row.setNumber, false);
      start(() => deleteSetAction(id));
      return;
    }
    const prev = last?.sets.find((s) => s.set_number === row.setNumber);
    const reps = row.reps === "" ? (prev?.reps ?? ex.repsMax) : Number(row.reps);
    const weight = Number((row.weight || "0").replace(",", "."));
    if (!Number.isFinite(reps) || !Number.isFinite(weight)) return;
    update(i, { saving: true, reps: String(reps), error: undefined });
    start(async () => {
      const res = await logSetAction({
        sessionId,
        exerciseId: ex.exerciseId,
        workoutExerciseId: ex.workoutExerciseId,
        exerciseName: ex.name,
        setNumber: row.setNumber,
        reps,
        weightKg: weight,
      });
      if ("error" in res) {
        update(i, { saving: false, error: "Falha ao salvar" });
        return;
      }
      update(i, { saving: false, logId: res.id });
      onSetDone(row.setNumber, true);
      // Propaga a carga para as próximas séries ainda não feitas, se vazias ou iguais à anterior
      setRows((rs) => rs.map((r, k) => (k > i && !r.logId && (r.weight === "" || r.weight === row.weight) ? { ...r, weight: String(weight) } : r)));
    });
  }

  function addSet() {
    setRows((rs) => [...rs, { setNumber: rs.length + 1, weight: rs[rs.length - 1]?.weight ?? "", reps: "", logId: null, saving: false }]);
  }

  function removeLastSet() {
    setRows((rs) => (rs.length > 1 && !rs[rs.length - 1].logId ? rs.slice(0, -1) : rs));
  }

  return (
    <div className={cn("card p-0", allDone && "border-accent/40")}>
      <div className="p-4 pb-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-medium text-muted">Exercício {index + 1}</p>
            <h3 className="text-lg font-bold leading-tight">{ex.name}</h3>
          </div>
          {allDone && <span className="chip border-accent/40 text-accent"><Check size={12} /> Feito</span>}
        </div>
        {ex.sets > 0 && (
          <p className="mt-1 text-sm text-muted">
            Meta: {ex.sets} × {fmtReps(ex.repsMin, ex.repsMax)} reps · descanso {fmtRest(ex.restSeconds)}
            {ex.technique ? ` · ${ex.technique}` : ""}
          </p>
        )}
        {ex.notes && <p className="mt-1 rounded-lg bg-surface-2 px-2 py-1 text-xs text-muted">{ex.notes}</p>}
        {last && (
          <p className="mt-2 text-xs text-muted">
            Última vez ({fmtDate(last.date)}): {last.sets.map((s) => `${s.weight_kg}kg×${s.reps}`).join(" · ")}
          </p>
        )}
      </div>

      <div className="px-2 pb-2">
        <div className="grid grid-cols-[2rem_1fr_1fr_3rem] gap-2 px-2 pb-1 text-[11px] font-medium uppercase tracking-wide text-muted">
          <span>Série</span>
          <span className="text-center">kg</span>
          <span className="text-center">Reps</span>
          <span />
        </div>
        {rows.map((r, i) => {
          const prev = last?.sets.find((s) => s.set_number === r.setNumber);
          const delta = r.logId && prev ? deltaOf(Number(r.weight), Number(r.reps), prev) : null;
          return (
            <div key={r.setNumber} className={cn("grid grid-cols-[2rem_1fr_1fr_3rem] items-center gap-2 rounded-xl px-2 py-1", r.logId && "bg-accent/10")}>
              <span className="text-center font-semibold tabular-nums text-muted">{r.setNumber}</span>
              <input
                type="number"
                inputMode="decimal"
                step="0.5"
                min={0}
                value={r.weight}
                disabled={!!r.logId}
                placeholder={prev ? String(prev.weight_kg) : "0"}
                onChange={(e) => update(i, { weight: e.target.value })}
                className="input h-11 px-1 text-center text-lg font-semibold tabular-nums disabled:opacity-90"
              />
              <div className="relative">
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={r.reps}
                  disabled={!!r.logId}
                  placeholder={prev ? String(prev.reps) : ex.repsMax ? String(ex.repsMax) : "0"}
                  onChange={(e) => update(i, { reps: e.target.value })}
                  className="input h-11 px-1 text-center text-lg font-semibold tabular-nums disabled:opacity-90"
                />
                {delta && (
                  <span className={cn("absolute -top-1.5 right-1 rounded-full px-1 text-[10px] font-bold", delta === "up" ? "bg-up text-bg" : delta === "down" ? "bg-down text-bg" : "bg-surface-2 text-muted")}>
                    {delta === "up" ? <TrendingUp size={10} /> : delta === "down" ? <TrendingDown size={10} /> : "="}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => toggle(i)}
                disabled={r.saving}
                aria-label={r.logId ? "Desmarcar série" : "Concluir série"}
                className={cn(
                  "flex h-11 w-12 items-center justify-center rounded-xl border transition",
                  r.logId ? "border-accent bg-accent text-accent-ink" : "border-line bg-surface-2 text-muted",
                  r.saving && "animate-pulse",
                )}
              >
                <Check size={22} strokeWidth={3} />
              </button>
              {r.error && <p className="col-span-4 text-xs text-down">{r.error}</p>}
            </div>
          );
        })}
        <div className="mt-1 flex justify-center gap-2 pb-1">
          <button type="button" onClick={removeLastSet} className="btn px-3 py-1.5 text-xs text-muted"><Minus size={14} /> Série</button>
          <button type="button" onClick={addSet} className="btn px-3 py-1.5 text-xs text-muted"><Plus size={14} /> Série</button>
        </div>
      </div>
    </div>
  );
}

function deltaOf(weight: number, reps: number, prev: { weight_kg: number; reps: number }): "up" | "down" | "same" {
  if (weight > prev.weight_kg) return "up";
  if (weight < prev.weight_kg) return "down";
  if (reps > prev.reps) return "up";
  if (reps < prev.reps) return "down";
  return "same";
}

function Elapsed({ since }: { since: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const s = Math.max(0, Math.floor((now - new Date(since).getTime()) / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return <span suppressHydrationWarning className="tabular-nums">{h ? `${h}:` : ""}{String(m).padStart(2, "0")}:{String(sec).padStart(2, "0")}</span>;
}

function RestTimer({ rest, onChange }: { rest: { until: number; total: number }; onChange: (r: { until: number; total: number } | null) => void }) {
  const [now, setNow] = useState(() => Date.now());
  const fired = useRef(false);
  useEffect(() => {
    fired.current = false;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [rest.until]);
  const left = Math.max(0, Math.ceil((rest.until - now) / 1000));
  useEffect(() => {
    if (left === 0 && !fired.current) {
      fired.current = true;
      if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate?.([200, 100, 200]);
    }
  }, [left]);
  const pct = Math.min(100, ((rest.total - left) / rest.total) * 100);
  return (
    <div className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 backdrop-blur-lg">
      <div className="h-1 bg-surface-2">
        <div className="h-full bg-accent transition-all" style={{ width: `${pct}%` }} />
      </div>
      <div className="mx-auto flex max-w-2xl items-center gap-3 px-4 py-3">
        <Timer className={left === 0 ? "text-accent" : "text-muted"} />
        <div className="flex-1">
          <p className="text-xs text-muted">{left === 0 ? "Descanso concluído" : "Descanso"}</p>
          <p className="text-2xl font-bold tabular-nums">
            {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
          </p>
        </div>
        <button className="btn-ghost px-3" onClick={() => onChange({ until: Math.max(Date.now(), rest.until - 15000), total: rest.total })}>−15s</button>
        <button className="btn-ghost px-3" onClick={() => onChange({ until: rest.until + 15000, total: rest.total + 15 })}>+15s</button>
        <button className="btn-ghost px-3" aria-label="Fechar" onClick={() => onChange(null)}><X size={18} /></button>
      </div>
    </div>
  );
}

function FinishSheet({ sessionId, hasSets, onClose }: { sessionId: string; hasSets: boolean; onClose: () => void }) {
  const [effort, setEffort] = useState(7);
  const [pending, start] = useTransition();
  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/60" onClick={onClose}>
      <div className="safe-bottom mx-auto w-full max-w-2xl rounded-t-3xl border-t border-line bg-surface p-5" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-xl font-bold">Finalizar treino</h2>
        {hasSets ? (
          <form action={finishSessionAction.bind(null, sessionId)} className="mt-4 space-y-4">
            <div>
              <label className="label">Esforço percebido: {effort}/10</label>
              <input type="range" name="perceived_effort" min={1} max={10} value={effort} onChange={(e) => setEffort(Number(e.target.value))} className="w-full accent-[var(--color-accent)]" />
              <div className="flex justify-between text-xs text-muted"><span>Leve</span><span>Máximo</span></div>
            </div>
            <div>
              <label className="label">Como foi? (opcional)</label>
              <textarea name="notes" rows={3} className="input" placeholder="Senti o ombro no supino, dormi mal..." />
            </div>
            <button className="btn-primary w-full py-3">Salvar treino</button>
          </form>
        ) : (
          <div className="mt-4 space-y-3">
            <p className="text-sm text-muted">Nenhuma série registrada. Deseja descartar esta sessão?</p>
            <button className="btn-danger w-full" disabled={pending} onClick={() => start(() => deleteSessionAction(sessionId))}>
              Descartar sessão
            </button>
          </div>
        )}
        <button className="btn w-full text-muted" onClick={onClose}>Continuar treinando</button>
      </div>
    </div>
  );
}
