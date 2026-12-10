"use client";
import { useRouter } from "next/navigation";

export function ExercisePicker({ options, value }: { options: { id: string; name: string }[]; value?: string }) {
  const router = useRouter();
  return (
    <select className="input" value={value ?? ""} onChange={(e) => router.push(`/evolucao?exercicio=${e.target.value}`)}>
      {options.map((o) => (
        <option key={o.id} value={o.id}>{o.name}</option>
      ))}
    </select>
  );
}
