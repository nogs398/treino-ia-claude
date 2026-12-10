"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/supabase/server";

const optNum = (min: number, max: number) =>
  z.preprocess((v) => (v === "" || v === null ? null : Number(String(v).replace(",", "."))), z.number().min(min).max(max).nullable());
const optStr = z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim() : null), z.string().max(1000).nullable());
const optEnum = <T extends [string, ...string[]]>(vals: T) => z.preprocess((v) => (v ? v : null), z.enum(vals).nullable());

const profileSchema = z.object({
  full_name: optStr,
  birth_date: z.preprocess((v) => (v ? v : null), z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable()),
  sex: optEnum(["masculino", "feminino", "outro"]),
  height_cm: optNum(80, 260),
  current_weight_kg: optNum(20, 400),
  goal: optEnum(["hipertrofia", "emagrecimento", "forca", "condicionamento", "saude", "outro"]),
  experience_level: optEnum(["iniciante", "intermediario", "avancado"]),
  days_per_week: optNum(1, 7),
  session_minutes: optNum(15, 240),
  restrictions: optStr,
  preferences: optStr,
});

export type ProfileState = { ok?: boolean; error?: string };

export async function saveProfileAction(_: ProfileState, formData: FormData): Promise<ProfileState> {
  const { supabase, user } = await requireUser();
  const parsed = profileSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Verifique os campos: " + parsed.error.issues.map((i) => i.path.join(".")).join(", ") };
  const { data: before } = await supabase.from("profiles").select("current_weight_kg").eq("id", user.id).single();
  const { error } = await supabase.from("profiles").upsert({ id: user.id, ...parsed.data });
  if (error) return { error: error.message };
  const w = parsed.data.current_weight_kg;
  if (w && Number(before?.current_weight_kg) !== w) {
    await supabase
      .from("body_weight_logs")
      .upsert({ user_id: user.id, weight_kg: w, measured_on: new Date().toISOString().slice(0, 10) }, { onConflict: "user_id,measured_on" });
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function logWeightAction(formData: FormData) {
  const { supabase, user } = await requireUser();
  const w = Number(String(formData.get("weight_kg") ?? "").replace(",", "."));
  const date = String(formData.get("measured_on") || new Date().toISOString().slice(0, 10));
  if (!(w >= 20 && w <= 400)) return;
  await supabase.from("body_weight_logs").upsert({ user_id: user.id, weight_kg: w, measured_on: date }, { onConflict: "user_id,measured_on" });
  const { data: latest } = await supabase.from("body_weight_logs").select("weight_kg").order("measured_on", { ascending: false }).limit(1).single();
  if (latest) await supabase.from("profiles").update({ current_weight_kg: latest.weight_kg }).eq("id", user.id);
  revalidatePath("/", "layout");
}

export async function deleteMemoryAction(id: string) {
  const { supabase } = await requireUser();
  await supabase.from("ai_memories").delete().eq("id", id);
  revalidatePath("/perfil");
}
