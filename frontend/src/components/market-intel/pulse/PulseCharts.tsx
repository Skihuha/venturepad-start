// ── Market › Pulse: the charts ───────────────────────────────────────────────
// One y-axis each, colours by group in a fixed order (styles/pulse.css), labels in the
// text colour, legends that are also the tap targets (≥ 40px) for "tap to focus".
import { useMemo } from "react";
import {
  Bar, BarChart, CartesianGrid, ComposedChart, Line, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { Button } from "@/components/ui/button";
import { usd } from "@/lib/market-explorer";
import {
  GROUPS, grouped, monthLabel, pct, quarterLabel, rolling3, STAGE_STACK, type Group, type Pulse, type PulseMonth, type PulseQuarter, type PulseStages,
} from "@/lib/market-pulse";
import { useDraw } from "./ChartFrame";

const SLOT = (i: number) => `var(--pv-${(i % 6) + 1})`;
export const colourOf = (g: Group, i: number) => (g.none ? "var(--pv-none)" : SLOT(i));
const AXIS = { stroke: "var(--pv-axis)", tick: { fill: "var(--pv-ink-2)", fontSize: 12 }, tickLine: false } as const;
const TIP = {
  contentStyle: { background: "hsl(var(--popover))", border: "1px solid hsl(var(--border))", borderRadius: 8, fontSize: 12, color: "hsl(var(--popover-foreground))" },
  cursor: { fill: "var(--pv-band)" },
} as const;

/** Stage colours: the same everywhere (Funding trends, Lead investors). */
export const STAGE_COLOUR: Record<string, string> = {
  "Pre-Seed": "var(--pv-1)", Seed: "var(--pv-2)", "Series A": "var(--pv-3)", "Series B+": "var(--pv-4)", Other: "var(--pv-5)", "Not stated": "var(--pv-none)",
};

// ── Main chart by stage: stacked bars per month, 24 months ───────────────────
export function StageMonths({ stages, months, mode, onPick, picked, hidden, onToggle }: {
  stages: PulseStages; months: PulseMonth[]; mode: "rounds" | "usd"; onPick: (m: string) => void; picked: string | null;
  hidden: string[]; onToggle: (stage: string) => void;
}) {
  const draw = useDraw();
  const shown = STAGE_STACK.filter((s) => !hidden.includes(s));
  const data = useMemo(() => stages.months.map((m) => ({
    month: m.month, label: monthLabel(m.month, true),
    ...Object.fromEntries(STAGE_STACK.map((s) => [s, (mode === "rounds" ? m.rounds[s] : m.usd[s]) ?? 0])),
  })), [stages, mode]);
  const last = data[data.length - 1];
  const fmt = (v: number) => (mode === "usd" ? usd(v) : String(v));
  return (
    <div className="space-y-2">
      <div className="h-56 sm:h-72 -ml-2" role="img" aria-label={`${mode === "rounds" ? "Rounds" : "Dollars disclosed"} per month by stage, 24 months`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 12, right: 8, bottom: 0, left: 0 }} barCategoryGap="18%"
            onClick={(e) => { const p = (e as { activePayload?: { payload: { month: string } }[] } | null)?.activePayload?.[0]?.payload; if (p) onPick(p.month); }}>
            <CartesianGrid vertical={false} stroke="var(--pv-grid)" />
            <XAxis dataKey="label" {...AXIS} interval="preserveStartEnd" minTickGap={24} />
            <YAxis {...AXIS} width={mode === "usd" ? 52 : 32} allowDecimals={false} tickFormatter={(v: number) => fmt(v)} axisLine={false} />
            {last && <ReferenceArea x1={last.label} x2={last.label} fill="var(--pv-band)" ifOverflow="extendDomain"
              label={{ value: "so far", position: "insideTop", fill: "var(--pv-ink-2)", fontSize: 12 }} />}
            {picked && <ReferenceArea x1={monthLabel(picked, true)} x2={monthLabel(picked, true)} fill="var(--pv-band)" />}
            <Tooltip {...TIP} labelFormatter={(_l, p) => (p?.[0] ? monthLabel((p[0].payload as { month: string }).month) : "")}
              formatter={(v: number, name: string) => [fmt(Math.round(v)), name]} itemSorter={(i) => -STAGE_STACK.indexOf(i.dataKey as (typeof STAGE_STACK)[number])} />
            {shown.map((s, i) => (
              <Bar key={s} dataKey={s} name={s} stackId="st" fill={STAGE_COLOUR[s]} stroke="var(--pv-surface)" strokeWidth={1}
                radius={i === shown.length - 1 ? [3, 3, 0, 0] : 0} cursor="pointer" {...draw} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <ExitsRow months={months} />
      <div className="flex flex-wrap gap-1" role="group" aria-label="Stages shown">
        {STAGE_STACK.map((s) => {
          const on = !hidden.includes(s);
          return (
            <button key={s} type="button" aria-pressed={on} onClick={() => onToggle(s)}
              className={`min-h-10 inline-flex items-center gap-1.5 rounded-md px-2 text-xs ${on ? "text-foreground" : "text-muted-foreground line-through"} hover:bg-muted`}>
              <span className="w-3 h-3 rounded-sm" style={{ background: on ? STAGE_COLOUR[s] : "transparent", border: `2px solid ${STAGE_COLOUR[s]}` }} />{s}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ── Main chart: rounds (or dollars) per month, 24 months ─────────────────────
export function MainChart({ months, mode, onPick, picked }: {
  months: PulseMonth[]; mode: "rounds" | "usd"; onPick: (m: string) => void; picked: string | null;
}) {
  const draw = useDraw();
  const data = useMemo(() => {
    const vals = months.map((m) => (mode === "rounds" ? m.rounds : m.usd));
    const avg = rolling3(vals);
    return months.map((m, i) => ({ ...m, label: monthLabel(m.month, true), value: vals[i], avg: avg[i] }));
  }, [months, mode]);
  const last = data[data.length - 1];
  const fmt = (v: number) => (mode === "usd" ? usd(v) : String(v));
  return (
    <div className="space-y-2">
      <div className="h-56 sm:h-72 -ml-2" role="img" aria-label={`${mode === "rounds" ? "Rounds" : "Dollars disclosed"} per month for 24 months`}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 12, right: 16, bottom: 0, left: 0 }}
            onClick={(e) => { const p = (e as { activePayload?: { payload: PulseMonth }[] } | null)?.activePayload?.[0]?.payload; if (p) onPick(p.month); }}>
            <CartesianGrid vertical={false} stroke="var(--pv-grid)" />
            <XAxis dataKey="label" {...AXIS} interval="preserveStartEnd" minTickGap={24} />
            <YAxis {...AXIS} width={mode === "usd" ? 52 : 32} allowDecimals={false} tickFormatter={(v: number) => fmt(v)} axisLine={false} />
            {last && <ReferenceArea x1={last.label} x2={last.label} fill="var(--pv-band)" ifOverflow="extendDomain"
              label={{ value: "so far", position: "insideTop", fill: "var(--pv-ink-2)", fontSize: 12 }} />}
            {picked && <ReferenceArea x1={monthLabel(picked, true)} x2={monthLabel(picked, true)} fill="var(--pv-band)" />}
            <Tooltip {...TIP} formatter={(v: number, name: string) => [v == null ? "–" : fmt(Math.round(v)), name === "avg" ? "3-month average" : mode === "rounds" ? "Rounds" : "Dollars disclosed"]}
              labelFormatter={(_l, p) => (p?.[0] ? monthLabel((p[0].payload as PulseMonth).month) : "")} />
            <Line type="monotone" dataKey="avg" stroke="var(--pv-ink-2)" strokeWidth={2} strokeDasharray="4 4" dot={false} activeDot={false} {...draw} />
            <Line type="monotone" dataKey="value" stroke="var(--pv-1)" strokeWidth={2} {...draw}
              dot={(props: { cx?: number; cy?: number; index?: number }) => (props.index === data.length - 1 && props.cx != null && props.cy != null
                ? <circle key="today" cx={props.cx} cy={props.cy} r={5} fill="var(--pv-1)" stroke="var(--pv-surface)" strokeWidth={2} />
                : <g key={props.index} />)}
              activeDot={{ r: 6, stroke: "var(--pv-surface)", strokeWidth: 2 }} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <ExitsRow months={months} />
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5"><span className="inline-block w-4 h-0.5" style={{ background: "var(--pv-1)" }} />{mode === "rounds" ? "Rounds" : "Dollars disclosed"}</span>
        <span className="inline-flex items-center gap-1.5"><span className="inline-block w-4 border-t-2 border-dashed" style={{ borderColor: "var(--pv-ink-2)" }} />3-month average</span>
        <span>Shaded: this month so far</span>
      </div>
    </div>
  );
}

/** Exits on their own row under the main chart: a marker in each month with one. */
function ExitsRow({ months }: { months: PulseMonth[] }) {
  const total = months.reduce((s, m) => s + m.exits, 0);
  return (
    <div className="flex items-center gap-2">
      <span className="text-xs text-muted-foreground w-12 shrink-0">Exits</span>
      <div className="grid flex-1" style={{ gridTemplateColumns: `repeat(${months.length}, minmax(0, 1fr))` }} aria-label={`${total} exits in 24 months`}>
        {months.map((m) => (
          <div key={m.month} className="h-4 flex items-center justify-center" title={m.exits ? `${monthLabel(m.month)}: ${m.exits} ${m.exits === 1 ? "exit" : "exits"}` : undefined}>
            {m.exits > 0 && <span className="block rotate-45 w-2 h-2" style={{ background: "var(--pv-2)" }} />}
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Share of rounds per quarter, stacked to 100% ─────────────────────────────
export type ShareKind = "stage" | "instrument" | "size" | "lead";
export function shareRows(kind: ShareKind, quarters: PulseQuarter[]) {
  return quarters.map((q) => {
    const g = grouped(kind, q);
    const row: Record<string, number | string> = { quarter: quarterLabel(q.quarter), rounds: q.rounds };
    for (const k of Object.keys(g)) row[k] = q.rounds ? Math.round((g[k] / q.rounds) * 1000) / 10 : 0;
    for (const k of Object.keys(g)) row[`n:${k}`] = g[k];
    return row;
  });
}

export function ShareChart({ kind, quarters, active, onFocus }: {
  kind: ShareKind; quarters: PulseQuarter[]; active?: string | null; onFocus: (g: Group) => void;
}) {
  const draw = useDraw();
  const groups = GROUPS[kind];
  const rows = useMemo(() => shareRows(kind, quarters), [kind, quarters]);
  // Shares in the legend: the last 12 months (four quarters), so a partial quarter doesn't mislead.
  const recent = quarters.slice(-4);
  const recentN = recent.reduce((s, q) => s + q.rounds, 0);
  const recentBy = groups.map((g) => recent.reduce((s, q) => s + (grouped(kind, q)[g.key] ?? 0), 0));
  const present = groups.filter((_, i) => recentBy[i] > 0 || rows.some((r) => Number(r[groups[i].key]) > 0));
  return (
    <div className="space-y-2">
      <div className="h-44 -ml-2">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 4, right: 8, bottom: 0, left: 0 }} barCategoryGap="18%">
            <CartesianGrid vertical={false} stroke="var(--pv-grid)" />
            <XAxis dataKey="quarter" {...AXIS} interval="preserveStartEnd" minTickGap={12} tickFormatter={(q: string) => q.replace(" 20", " '")} />
            <YAxis {...AXIS} width={36} domain={[0, 100]} ticks={[0, 50, 100]} tickFormatter={(v: number) => `${v}%`} axisLine={false} />
            <Tooltip {...TIP} formatter={(v: number, name: string, item) => {
              const g = groups.find((x) => x.key === name);
              return [`${v}% (${(item.payload as Record<string, number>)[`n:${name}`]} of ${(item.payload as Record<string, number>).rounds})`, g?.label ?? name];
            }} />
            {groups.map((g, i) => (
              <Bar key={g.key} dataKey={g.key} stackId="s" fill={colourOf(g, i)} stroke="var(--pv-surface)" strokeWidth={1}
                fillOpacity={active && active !== g.key ? 0.35 : 1} onClick={() => onFocus(g)} cursor={g.none ? "default" : "pointer"} {...draw} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <Legend groups={groups} present={present} values={recentBy} total={recentN} active={active} onFocus={onFocus} caption="Last 12 months" />
    </div>
  );
}

/** Legend rows: colour, name, share, and a tap that focuses the tab on that group. */
export function Legend({ groups, present, values, total, active, onFocus, caption }: {
  groups: Group[]; present: Group[]; values: number[]; total: number; active?: string | null; onFocus: (g: Group) => void; caption: string;
}) {
  return (
    <div>
      <p className="text-xs text-muted-foreground mb-1">{caption}{total ? ` (${total} rounds)` : ""}</p>
      <ul className="grid grid-cols-2 gap-x-2">
        {groups.map((g, i) => present.includes(g) && (
          <li key={g.key}>
            <button type="button" disabled={g.none} onClick={() => onFocus(g)} aria-pressed={active === g.key}
              className={`w-full min-h-10 flex items-center gap-2 text-left text-xs rounded px-1 ${g.none ? "cursor-default" : "hover:bg-muted"} ${active === g.key ? "bg-muted font-semibold" : ""}`}>
              <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: colourOf(g, i) }} />
              <span className="truncate flex-1">{g.label}</span>
              <span className="tabular-nums text-muted-foreground">{total ? pct(values[i] / total) : "–"}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ── Countries: top 8, each with its own sparkline ────────────────────────────
export function CountrySparks({ countries, active, onFocus }: { countries: Pulse["countries"]; active?: string; onFocus: (code: string) => void }) {
  const max = Math.max(1, ...countries.flatMap((c) => c.quarters));
  return (
    <ul className="divide-y">
      {countries.map((c) => (
        <li key={c.country}>
          <button type="button" onClick={() => onFocus(c.country)} aria-pressed={active === c.country}
            className={`w-full min-h-11 grid grid-cols-[1fr_auto_88px] items-center gap-3 text-sm text-left px-1 hover:bg-muted rounded ${active === c.country ? "bg-muted font-semibold" : ""}`}>
            <span className="truncate">{c.name}</span>
            <span className="tabular-nums text-muted-foreground text-xs">{c.rounds} · {usd(c.usd)}</span>
            <Spark values={c.quarters} max={max} />
          </button>
        </li>
      ))}
    </ul>
  );
}

function Spark({ values, max }: { values: number[]; max: number }) {
  const w = 88, h = 24, step = values.length > 1 ? w / (values.length - 1) : w;
  const pts = values.map((v, i) => `${(i * step).toFixed(1)},${(h - 2 - (v / max) * (h - 4)).toFixed(1)}`);
  const lastPt = pts[pts.length - 1]?.split(",").map(Number);
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden className="overflow-visible">
      <polyline points={pts.join(" ")} fill="none" stroke="var(--pv-1)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      {lastPt && <circle cx={lastPt[0]} cy={lastPt[1]} r={2.5} fill="var(--pv-1)" />}
    </svg>
  );
}

// ── Sectors: last 6 months against the 6 before, one dumbbell each ───────────
export function SectorDumbbell({ sectors, active, onFocus }: { sectors: Pulse["sectors"]; active?: string; onFocus: (s: string) => void }) {
  const max = Math.max(1, ...sectors.flatMap((s) => [s.recent, s.before]));
  const sorted = [...sectors].sort((a, b) => (b.recent - b.before) - (a.recent - a.before));
  return (
    <div className="space-y-1">
      <ul>
        {sorted.map((s) => {
          const x1 = (s.before / max) * 100, x2 = (s.recent / max) * 100, up = s.recent >= s.before;
          return (
            <li key={s.sector}>
              <button type="button" onClick={() => onFocus(s.sector)} aria-pressed={active === s.sector}
                aria-label={`${s.sector}: ${s.recent} rounds in the last 6 months, ${s.before} in the 6 before`}
                className={`w-full min-h-10 grid grid-cols-[minmax(0,7.5rem)_1fr_auto] items-center gap-3 text-sm text-left px-1 hover:bg-muted rounded ${active === s.sector ? "bg-muted font-semibold" : ""}`}>
                <span className="truncate">{s.sector}</span>
                <span className="relative h-4">
                  <span className="absolute top-1/2 h-0.5 -translate-y-1/2" style={{ left: `${Math.min(x1, x2)}%`, width: `${Math.abs(x2 - x1)}%`, background: up ? "var(--pv-1)" : "var(--pv-2)" }} />
                  <span className="absolute top-1/2 w-2.5 h-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2" style={{ left: `${x1}%`, borderColor: "var(--pv-ink-2)", background: "var(--pv-surface)" }} />
                  <span className="absolute top-1/2 w-3 h-3 -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ left: `${x2}%`, background: up ? "var(--pv-1)" : "var(--pv-2)", boxShadow: "0 0 0 2px var(--pv-surface)" }} />
                </span>
                <span className="tabular-nums text-xs text-muted-foreground w-14 text-right">{s.before} → {s.recent}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="flex flex-wrap gap-x-4 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full border-2" style={{ borderColor: "var(--pv-ink-2)" }} />6 months before</span>
        <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full" style={{ background: "var(--pv-1)" }} />Last 6 months, up</span>
        <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full" style={{ background: "var(--pv-2)" }} />down</span>
      </p>
    </div>
  );
}

// ── Debt vs equity dollars per quarter (side by side, one axis) ──────────────
export function DebtEquity({ quarters }: { quarters: PulseQuarter[] }) {
  const draw = useDraw();
  const rows = quarters.map((q) => ({ quarter: quarterLabel(q.quarter), equity: q.equity_usd, debt: q.debt_usd }));
  return (
    <div className="space-y-2">
      <div className="h-44 -ml-2">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 4, right: 8, bottom: 0, left: 0 }} barGap={2}>
            <CartesianGrid vertical={false} stroke="var(--pv-grid)" />
            <XAxis dataKey="quarter" {...AXIS} interval="preserveStartEnd" minTickGap={12} tickFormatter={(q: string) => q.replace(" 20", " '")} />
            <YAxis {...AXIS} width={52} tickFormatter={(v: number) => usd(v)} axisLine={false} />
            <Tooltip {...TIP} formatter={(v: number, name: string) => [usd(v), name === "equity" ? "Equity, SAFEs and notes" : "Debt"]} />
            <Bar dataKey="equity" fill="var(--pv-1)" radius={[4, 4, 0, 0]} {...draw} />
            <Bar dataKey="debt" fill="var(--pv-2)" radius={[4, 4, 0, 0]} {...draw} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p className="flex flex-wrap gap-x-4 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: "var(--pv-1)" }} />Equity, SAFEs and notes</span>
        <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: "var(--pv-2)" }} />Debt</span>
      </p>
    </div>
  );
}

// ── One share per quarter (first-time raisers) ───────────────────────────────
export function QuarterShare({ quarters, value, label }: { quarters: PulseQuarter[]; value: (q: PulseQuarter) => number; label: string }) {
  const draw = useDraw();
  const rows = quarters.map((q) => ({ quarter: quarterLabel(q.quarter), share: q.rounds ? Math.round((value(q) / q.rounds) * 1000) / 10 : 0, n: value(q), of: q.rounds }));
  return (
    <div className="h-44 -ml-2">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ top: 16, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--pv-grid)" />
          <XAxis dataKey="quarter" {...AXIS} interval="preserveStartEnd" minTickGap={12} tickFormatter={(q: string) => q.replace(" 20", " '")} />
          <YAxis {...AXIS} width={36} domain={[0, 100]} ticks={[0, 50, 100]} tickFormatter={(v: number) => `${v}%`} axisLine={false} />
          <Tooltip {...TIP} formatter={(v: number, _n, item) => [`${v}% (${(item.payload as { n: number }).n} of ${(item.payload as { of: number }).of})`, label]} />
          <Bar dataKey="share" fill="var(--pv-3)" radius={[4, 4, 0, 0]} {...draw} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** A pair of switch buttons (rounds / dollars). */
export function Toggle<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-md border p-0.5 bg-muted/40">
      {options.map((o) => (
        <Button key={o.value} type="button" variant="ghost" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
          className={`h-10 px-3 text-xs sm:text-sm ${value === o.value ? "bg-background shadow font-semibold" : "text-muted-foreground"}`}>
          {o.label}
        </Button>
      ))}
    </div>
  );
}

