import Link from "next/link";
import { Bot, Pencil, Play, Plus } from "lucide-react";
import { requireUser } from "@/lib/supabase/server";
import { getActivePlan } from "@/lib/data";
import { Empty, PageHeader, Section } from "@/components/ui";
import { GOAL_LABEL, WEEKDAYS, type Goal } from "@/lib/types";
import { fmtDate } from "@/lib/format";
import { activatePlanAction, addWorkoutAction, createPlanAction, renamePlanAction } from "./actions";
import { startSessionAction } from "../sessao/actions";
import { DaysPicker } from "@/components/days-picker";

export default async function TreinosPage() {
  const { supabase } = await requireUser();
  const plan = await getActivePlan(supabase);
  const { data: oldPlans } = await supabase
    .from("workout_plans")
    .select("id, name, started_on, is_active")
    .eq("is_active", false)
    .is("archived_at", null)
    .order("created_at", { ascending: false })
    .limit(10);

  return (
    <>
      <PageHeader
        title="Meus treinos"
        subtitle={plan ? `${plan.name}${plan.goal ? ` · ${GOAL_LABEL[plan.goal as Goal] ?? plan.goal}` : ""}` : "Nenhum plano ativo"}
      />

      {!plan ? (
        <div className="space-y-4">
          <Empty
            title="Vamos montar seu treino"
            action={
              <Link href="/assistente?q=Quero%20que%20voc%C3%AA%20monte%20um%20treino%20para%20mim%20considerando%20meu%20perfil" className="btn-primary">
                <Bot size={18} /> Pedir ao Coach IA
              </Link>
            }
          >
            Peça para o Coach IA criar um plano com base no seu perfil, ou crie manualmente abaixo.
          </Empty>
          <form action={createPlanAction} className="card space-y-3">
            <p className="font-semibold">Criar manualmente</p>
            <div>
              <label className="label">Nome do plano</label>
              <input name="name" className="input" placeholder="ABC Hipertrofia" required />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Objetivo</label>
                <select name="goal" className="input" defaultValue="hipertrofia">
                  {Object.entries(GOAL_LABEL).map(([v, l]) => (
                    <option key={v} value={v}>{l}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">Nº de treinos</label>
                <input name="workouts" type="number" min={1} max={7} defaultValue={3} className="input" />
              </div>
            </div>
            <button className="btn-primary w-full">Criar plano</button>
          </form>
        </div>
      ) : (
        <>
          <div className="space-y-3">
            {plan.workouts.map((w) => (
              <div key={w.id} className="card">
                <div className="flex items-start gap-3">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-xl font-black text-accent">
                    {w.name}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{w.title || `Treino ${w.name}`}</p>
                    <p className="text-sm text-muted">
                      {w.workout_exercises.length} exercícios
                      {w.days_of_week.length > 0 && ` · ${w.days_of_week.map((d) => WEEKDAYS[d]).join(", ")}`}
                    </p>
                    {w.muscle_groups.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {w.muscle_groups.map((g) => (
                          <span key={g} className="chip">{g}</span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
                {w.workout_exercises.length > 0 && (
                  <ol className="mt-3 space-y-1 border-t border-line pt-3 text-sm text-muted">
                    {w.workout_exercises.map((we, i) => (
                      <li key={we.id} className="flex justify-between gap-2">
                        <span className="truncate">{i + 1}. {we.exercise.name}</span>
                        <span className="shrink-0 tabular-nums">{we.sets}×{we.reps_min === we.reps_max ? we.reps_min : `${we.reps_min}-${we.reps_max}`}</span>
                      </li>
                    ))}
                  </ol>
                )}
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Link href={`/treinos/${w.id}`} className="btn-ghost">
                    <Pencil size={16} /> Editar
                  </Link>
                  <form action={startSessionAction.bind(null, w.id)}>
                    <button className="btn-primary w-full" disabled={w.workout_exercises.length === 0}>
                      <Play size={16} /> Treinar
                    </button>
                  </form>
                </div>
              </div>
            ))}
          </div>

          <Section title="Adicionar treino">
            <form action={addWorkoutAction.bind(null, plan.id)} className="card mt-2 space-y-3">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="label">Nome</label>
                  <input name="name" className="input" placeholder="D" required maxLength={20} />
                </div>
                <div className="col-span-2">
                  <label className="label">Descrição</label>
                  <input name="title" className="input" placeholder="Ombros e abdômen" />
                </div>
              </div>
              <div>
                <label className="label">Grupos musculares (separados por vírgula)</label>
                <input name="muscle_groups" className="input" placeholder="Ombros, Abdômen" />
              </div>
              <DaysPicker />
              <button className="btn-ghost w-full">
                <Plus size={16} /> Adicionar treino
              </button>
            </form>
          </Section>

          <Section title="Plano">
            <form action={renamePlanAction.bind(null, plan.id)} className="card flex flex-wrap items-end gap-2">
              <div className="min-w-40 flex-1">
                <label className="label">Nome do plano</label>
                <input name="name" defaultValue={plan.name} className="input" />
              </div>
              <div className="w-36">
                <label className="label">Objetivo</label>
                <select name="goal" defaultValue={plan.goal ?? ""} className="input">
                  <option value="">—</option>
                  {Object.entries(GOAL_LABEL).map(([v, l]) => (
                    <option key={v} value={v}>{l}</option>
                  ))}
                </select>
              </div>
              <button className="btn-ghost">Salvar</button>
            </form>
            <details className="card mt-2">
              <summary className="cursor-pointer text-sm font-semibold">Começar um plano novo</summary>
              <p className="mt-2 text-sm text-muted">O plano atual fica guardado e seu histórico continua intacto.</p>
              <form action={createPlanAction} className="mt-3 space-y-3">
                <input name="name" className="input" placeholder="Nome do novo plano" required />
                <div className="grid grid-cols-2 gap-3">
                  <select name="goal" className="input" defaultValue="hipertrofia">
                    {Object.entries(GOAL_LABEL).map(([v, l]) => (
                      <option key={v} value={v}>{l}</option>
                    ))}
                  </select>
                  <input name="workouts" type="number" min={1} max={7} defaultValue={3} className="input" aria-label="Nº de treinos" />
                </div>
                <button className="btn-ghost w-full">Criar e ativar</button>
              </form>
            </details>
          </Section>
        </>
      )}

      {oldPlans && oldPlans.length > 0 && (
        <Section title="Planos anteriores">
          <ul className="card divide-y divide-line p-0">
            {oldPlans.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-2 px-4 py-3">
                <div>
                  <p className="font-medium">{p.name}</p>
                  <p className="text-xs text-muted">desde {fmtDate(p.started_on, { day: "2-digit", month: "short", year: "numeric" })}</p>
                </div>
                <form action={activatePlanAction.bind(null, p.id)}>
                  <button className="btn-ghost px-3 py-1.5 text-xs">Reativar</button>
                </form>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}
