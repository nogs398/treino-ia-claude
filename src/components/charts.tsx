"use client";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

// Paleta validada (contraste, daltonismo) para fundo escuro
const SERIES = { a: "#7fae0f", b: "#3b8be0" };
const GRID = "#262b33";
const AXIS = "#8b93a1";

const tooltipStyle = {
  contentStyle: { background: "#1c2027", border: "1px solid #262b33", borderRadius: 12, fontSize: 12, color: "#eef1f5" },
  labelStyle: { color: "#8b93a1", marginBottom: 4 },
  itemStyle: { color: "#eef1f5", padding: 0 },
  cursor: { stroke: "#8b93a1", strokeDasharray: "3 3" },
};

const fmtShort = (d: string) => new Date(d).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" });

export function ProgressChart({ data }: { data: { date: string; top: number; e1rm: number }[] }) {
  return (
    <div>
      <div className="mb-2 flex gap-4 text-xs text-muted">
        <span className="flex items-center gap-1.5"><i className="inline-block h-0.5 w-4 rounded" style={{ background: SERIES.a }} /> Carga máxima</span>
        <span className="flex items-center gap-1.5"><i className="inline-block h-0.5 w-4 rounded border-t-2 border-dashed" style={{ borderColor: SERIES.b }} /> 1RM estimado</span>
      </div>
      <div className="h-56">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
            <CartesianGrid stroke={GRID} vertical={false} />
            <XAxis dataKey="date" tickFormatter={fmtShort} stroke={AXIS} fontSize={11} tickLine={false} axisLine={false} minTickGap={24} />
            <YAxis stroke={AXIS} fontSize={11} tickLine={false} axisLine={false} domain={["dataMin - 5", "dataMax + 5"]} unit="kg" width={52} />
            <Tooltip {...tooltipStyle} labelFormatter={(l) => fmtShort(String(l))} formatter={(v, n) => [`${v} kg`, n === "top" ? "Carga máxima" : "1RM estimado"]} />
            <Line type="monotone" dataKey="top" stroke={SERIES.a} strokeWidth={2} dot={{ r: 4, strokeWidth: 2, stroke: "#14171c", fill: SERIES.a }} activeDot={{ r: 6 }} />
            <Line type="monotone" dataKey="e1rm" stroke={SERIES.b} strokeWidth={2} strokeDasharray="5 4" dot={false} activeDot={{ r: 5 }} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function SingleLineChart({ data, unit, label }: { data: { date: string; value: number }[]; unit: string; label: string }) {
  return (
    <div className="h-44">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="date" tickFormatter={fmtShort} stroke={AXIS} fontSize={11} tickLine={false} axisLine={false} minTickGap={24} />
          <YAxis stroke={AXIS} fontSize={11} tickLine={false} axisLine={false} domain={["dataMin - 2", "dataMax + 2"]} width={52} unit={unit} />
          <Tooltip {...tooltipStyle} labelFormatter={(l) => fmtShort(String(l))} formatter={(v) => [`${v} ${unit}`, label]} />
          <Line type="monotone" dataKey="value" stroke={SERIES.a} strokeWidth={2} dot={{ r: 4, strokeWidth: 2, stroke: "#14171c", fill: SERIES.a }} activeDot={{ r: 6 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function WeeklyBars({ data, goal }: { data: { week: string; count: number }[]; goal?: number | null }) {
  return (
    <div className="h-36">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 4, left: -28, bottom: 0 }} barCategoryGap={4}>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="week" tickFormatter={fmtShort} stroke={AXIS} fontSize={10} tickLine={false} axisLine={false} interval="preserveStartEnd" />
          <YAxis allowDecimals={false} stroke={AXIS} fontSize={11} tickLine={false} axisLine={false} domain={[0, Math.max(goal ?? 0, ...data.map((d) => d.count), 1)]} />
          <Tooltip
            {...tooltipStyle}
            cursor={{ fill: "rgba(255,255,255,0.04)" }}
            labelFormatter={(l) => `Semana de ${fmtShort(String(l))}`}
            formatter={(v) => [`${v} treino(s)${goal ? ` de ${goal}` : ""}`, "Treinos"]}
          />
          <Bar dataKey="count" fill={SERIES.a} radius={[4, 4, 0, 0]} maxBarSize={28} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
