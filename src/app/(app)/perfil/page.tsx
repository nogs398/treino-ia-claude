import { LogOut, X } from "lucide-react";
import { requireUser } from "@/lib/supabase/server";
import { getProfile } from "@/lib/data";
import { PageHeader, Section } from "@/components/ui";
import { fmtDate } from "@/lib/format";
import { signOut } from "@/app/login/actions";
import { ProfileForm } from "./profile-form";
import { deleteMemoryAction, logWeightAction } from "./actions";

export default async function PerfilPage({ searchParams }: PageProps<"/perfil">) {
  const sp = await searchParams;
  const { supabase, user } = await requireUser();
  const [profile, { data: weights }, { data: memories }] = await Promise.all([
    getProfile(supabase, user.id),
    supabase.from("body_weight_logs").select("id, weight_kg, measured_on").order("measured_on", { ascending: false }).limit(8),
    supabase.from("ai_memories").select("id, content, created_at").order("created_at", { ascending: false }),
  ]);

  return (
    <>
      <PageHeader title="Perfil" subtitle={user.email} />
      {sp.bemvindo && (
        <p className="card mb-4 border-accent/40 bg-accent/10 text-sm">
          Bem-vindo! Preencha seu perfil — o Coach IA usa essas informações para montar e ajustar seus treinos.
        </p>
      )}
      <ProfileForm profile={profile} />

      <div className="mt-6">
        <Section title="Registro de peso">
          <form action={logWeightAction} className="card flex items-end gap-2">
            <div className="flex-1">
              <label className="label">Peso (kg)</label>
              <input name="weight_kg" type="number" inputMode="decimal" step="0.1" required className="input" />
            </div>
            <div className="flex-1">
              <label className="label">Data</label>
              <input name="measured_on" type="date" className="input" />
            </div>
            <button className="btn-ghost">Salvar</button>
          </form>
          {weights && weights.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-2">
              {weights.map((w) => (
                <li key={w.id} className="chip">{fmtDate(w.measured_on)} · {Number(w.weight_kg)} kg</li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      <Section title="O que o Coach IA lembra sobre você">
        {memories && memories.length ? (
          <ul className="card divide-y divide-line p-0">
            {memories.map((m) => (
              <li key={m.id} className="flex items-start gap-2 px-4 py-2.5 text-sm">
                <span className="flex-1">{m.content}</span>
                <form action={deleteMemoryAction.bind(null, m.id)}>
                  <button aria-label="Esquecer" className="p-1 text-muted hover:text-down"><X size={16} /></button>
                </form>
              </li>
            ))}
          </ul>
        ) : (
          <p className="card text-sm text-muted">Nada ainda. Conforme vocês conversam, o coach guarda aqui fatos importantes (lesões, preferências, rotina).</p>
        )}
      </Section>

      <form action={signOut}>
        <button className="btn-ghost w-full"><LogOut size={16} /> Sair</button>
      </form>
    </>
  );
}
