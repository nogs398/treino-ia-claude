"use client";
import { useActionState } from "react";
import type { Profile } from "@/lib/types";
import { EXPERIENCE_LABEL, GOAL_LABEL } from "@/lib/types";
import { saveProfileAction, type ProfileState } from "./actions";

export function ProfileForm({ profile }: { profile: Profile | null }) {
  const [state, action, pending] = useActionState<ProfileState, FormData>(saveProfileAction, {});
  const p = profile;
  return (
    <form action={action} className="card space-y-3">
      <div>
        <label className="label">Nome</label>
        <input name="full_name" defaultValue={p?.full_name ?? ""} className="input" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label">Nascimento</label>
          <input name="birth_date" type="date" defaultValue={p?.birth_date ?? ""} className="input" />
        </div>
        <div>
          <label className="label">Sexo</label>
          <select name="sex" defaultValue={p?.sex ?? ""} className="input">
            <option value="">—</option>
            <option value="masculino">Masculino</option>
            <option value="feminino">Feminino</option>
            <option value="outro">Outro</option>
          </select>
        </div>
        <div>
          <label className="label">Altura (cm)</label>
          <input name="height_cm" type="number" inputMode="decimal" step="0.5" defaultValue={p?.height_cm ?? ""} className="input" />
        </div>
        <div>
          <label className="label">Peso atual (kg)</label>
          <input name="current_weight_kg" type="number" inputMode="decimal" step="0.1" defaultValue={p?.current_weight_kg ?? ""} className="input" />
        </div>
        <div>
          <label className="label">Objetivo</label>
          <select name="goal" defaultValue={p?.goal ?? ""} className="input">
            <option value="">—</option>
            {Object.entries(GOAL_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Experiência</label>
          <select name="experience_level" defaultValue={p?.experience_level ?? ""} className="input">
            <option value="">—</option>
            {Object.entries(EXPERIENCE_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Dias por semana</label>
          <input name="days_per_week" type="number" inputMode="numeric" min={1} max={7} defaultValue={p?.days_per_week ?? ""} className="input" />
        </div>
        <div>
          <label className="label">Minutos por treino</label>
          <input name="session_minutes" type="number" inputMode="numeric" min={15} max={240} step={5} defaultValue={p?.session_minutes ?? ""} className="input" />
        </div>
      </div>
      <div>
        <label className="label">Restrições e limitações</label>
        <textarea name="restrictions" rows={2} defaultValue={p?.restrictions ?? ""} className="input" placeholder="Ex.: dor no joelho esquerdo, evitar agachamento profundo" />
      </div>
      <div>
        <label className="label">Preferências</label>
        <textarea name="preferences" rows={2} defaultValue={p?.preferences ?? ""} className="input" placeholder="Ex.: prefiro halteres, academia sem hack machine" />
      </div>
      {state.error && <p className="text-sm text-down">{state.error}</p>}
      {state.ok && <p className="text-sm text-up">Perfil salvo.</p>}
      <button className="btn-primary w-full" disabled={pending}>{pending ? "Salvando..." : "Salvar perfil"}</button>
    </form>
  );
}
