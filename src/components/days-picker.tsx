import { WEEKDAYS } from "@/lib/types";

export function DaysPicker({ value = [] }: { value?: number[] }) {
  return (
    <div>
      <span className="label">Dias da semana</span>
      <div className="grid grid-cols-7 gap-1">
        {WEEKDAYS.map((d, i) => (
          <label key={d} className="cursor-pointer">
            <input type="checkbox" name="days" value={i} defaultChecked={value.includes(i)} className="peer sr-only" />
            <span className="block rounded-lg border border-line bg-surface-2 py-2 text-center text-xs font-medium text-muted peer-checked:border-accent peer-checked:bg-accent/15 peer-checked:text-accent">
              {d}
            </span>
          </label>
        ))}
      </div>
    </div>
  );
}
