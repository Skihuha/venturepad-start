// ── Market › Leads: the charts ───────────────────────────────────────────────
// Ranked bars (div bars that grow once; reduced motion: no growth), grids shaded on one
// blue ramp, dots for round sizes on a log scale, and simple share/count bars. Names are
// links into Deals (that fund's led rounds); column headers focus the tab.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { usd } from "@/lib/market-explorer";
import { LEAD_STAGES, type Grid, type LeadRow } from "@/lib/market-leads";
import { useDraw } from "./ChartFrame";

const AXIS = { stroke: "var(--pv-axis)", tick: { fill: "var(--pv-ink-2)", fontSize: 12 }, tickLine: false } as const;
const TIP = {
  contentStyle: { background: "hsl(var(--popover))", border: "1px solid hsl(var(--border))", borderRadius: 8, fontSize: 12, color: "hsl(var(--popover-foreground))" },
  cursor: { fill: "var(--pv-band)" },
} as const;
import { STAGE_COLOUR } from "./PulseCharts";
export { STAGE_COLOUR };
const STAGE_ORDER = [...LEAD_STAGES, "Other", "Not stated"];

/** True after the first paint, so bars can grow from zero once. */
function useGrown() {
  const [g, setG] = useState(false);
  useEffect(() => { const t = requestAnimationFrame(() => setG(true)); return () => cancelAnimationFrame(t); }, []);
  return g;
}

/** Link to a fund's led rounds in Deals, keeping the tab's filters. */
export type DealsFor = (slug: string) => string;

// ── Ranking: rounds led in 12 months ────────────────────────────────────────
export function Ranking({ rows, split, dealsFor }: { rows: LeadRow[]; split: boolean; dealsFor: DealsFor }) {
  const grown = useGrown();
  const max = Math.max(1, ...rows.map((r) => r.rounds));
  const paceMax = Math.max(1, ...rows.flatMap((r) => r.pace));
  return (
    <div className="space-y-2">
      <ol className="space-y-1">
        {rows.map((r, i) => (
          <li key={r.id}>
            <Link to={dealsFor(r.slug)} className="grid grid-cols-[1.25rem_minmax(0,1fr)_auto] sm:grid-cols-[1.25rem_minmax(0,11rem)_1fr_auto_72px] items-center gap-x-2 gap-y-1 min-h-11 rounded px-1 hover:bg-muted text-sm">
              <span className="text-xs text-muted-foreground tabular-nums">{i + 1}</span>
              <span className="truncate font-medium">{r.name}</span>
              <span className="tabular-nums text-xs text-muted-foreground sm:order-last sm:hidden">{r.rounds}</span>
              <span className="col-span-3 sm:col-span-1 flex h-3 rounded-sm overflow-hidden" aria-label={`${r.rounds} rounds led`}>
                {(split ? STAGE_ORDER.filter((s) => r.stages[s]) : ["all"]).map((s) => (
                  <span key={s} className="pv-grow h-full" title={split ? `${s}: ${r.stages[s]}` : undefined}
                    style={{ width: grown ? `${((split ? r.stages[s] : r.rounds) / max) * 100}%` : "0%", background: split ? STAGE_COLOUR[s] : "var(--pv-1)", boxShadow: "inset -2px 0 0 var(--pv-surface)" }} />
                ))}
              </span>
              <span className="hidden sm:inline tabular-nums text-xs text-muted-foreground w-6 text-right">{r.rounds}</span>
              <span className="hidden sm:block"><Spark values={r.pace} max={paceMax} /></span>
            </Link>
          </li>
        ))}
      </ol>
      {split ? (
        <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {STAGE_ORDER.map((s) => <span key={s} className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: STAGE_COLOUR[s] }} />{s}</span>)}
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">Bars: rounds led in the last 12 months. On computers, the line beside each fund is rounds it led per quarter over 2 years.</p>
      )}
    </div>
  );
}

function Spark({ values, max }: { values: number[]; max: number }) {
  const w = 72, h = 20, step = values.length > 1 ? w / (values.length - 1) : w;
  const pts = values.map((v, i) => `${(i * step).toFixed(1)},${(h - 2 - (v / max) * (h - 4)).toFixed(1)}`);
  const last = pts[pts.length - 1]?.split(",").map(Number);
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden className="overflow-visible">
      <polyline points={pts.join(" ")} fill="none" stroke="var(--pv-1)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      {last && <circle cx={last[0]} cy={last[1]} r={2.5} fill="var(--pv-1)" />}
    </svg>
  );
}

// ── Grid: funds × countries or sectors, shade = rounds led ───────────────────
const step = (v: number, max: number) => (v <= 0 ? 0 : Math.min(5, Math.max(1, Math.ceil((v / max) * 5))));
export function HeatGrid({ grid, dealsFor, onColumn, active }: { grid: Grid; dealsFor: DealsFor; onColumn: (key: string) => void; active?: string }) {
  const max = Math.max(1, ...grid.rows.flatMap((r) => r.cells));
  // Phones: five columns fit at 390px without sideways scroll; computers show all.
  const cols = grid.columns.map((c, i) => ({ ...c, i, phone: i < 5 }));
  const hide = (phone: boolean) => (phone ? "" : "hidden sm:table-cell");
  return (
    <div className="space-y-2">
      <table className="w-full table-fixed text-xs">
        <thead>
          <tr>
            <th scope="col" className="w-[7.5rem] sm:w-44 text-left align-bottom pb-1 font-normal text-muted-foreground">Fund</th>
            {cols.map((c) => (
              <th key={c.key} scope="col" className={`p-0 ${hide(c.phone)}`}>
                <button type="button" onClick={() => onColumn(c.key)} aria-pressed={active === c.key} title={c.label}
                  className={`w-full h-24 px-0.5 pb-1 font-medium rounded hover:bg-muted flex items-end justify-center ${active === c.key ? "bg-muted" : ""}`}>
                  <span className="[writing-mode:vertical-rl] rotate-180 truncate max-h-[5.5rem] text-left">{c.label}</span>
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {grid.rows.map((r) => (
            <tr key={r.slug}>
              <th scope="row" className="text-left font-normal pr-1">
                <Link to={dealsFor(r.slug)} className="block truncate min-h-8 leading-8 hover:underline">{r.name}</Link>
              </th>
              {cols.map((c) => {
                const v = r.cells[c.i] ?? 0, s = step(v, max);
                return (
                  <td key={c.key} className={`p-[1px] ${hide(c.phone)}`}>
                    <div className="h-8 rounded-sm flex items-center justify-center tabular-nums" title={`${r.name} · ${c.label}: ${v}`}
                      style={{ background: s ? `var(--pv-seq-${s})` : "hsl(var(--muted))", color: s ? `var(--pv-seq-ink-${s})` : "hsl(var(--muted-foreground))" }}>
                      {v || ""}
                    </div>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        Fewer <span className="inline-flex">{[1, 2, 3, 4, 5].map((s) => <span key={s} className="w-4 h-2.5" style={{ background: `var(--pv-seq-${s})` }} />)}</span> More rounds led
      </p>
    </div>
  );
}

// ── Round sizes each fund leads: dots on a log scale, median marked ──────────
const LO = 1e5, HI = 5e8;
const xOf = (v: number) => Math.min(100, Math.max(0, ((Math.log10(Math.max(v, LO)) - Math.log10(LO)) / (Math.log10(HI) - Math.log10(LO))) * 100));
export function SizeDots({ rows, dealsFor }: { rows: { name: string; slug: string; amounts: number[]; median: number | null; led: number }[]; dealsFor: DealsFor }) {
  return (
    <div className="space-y-1">
      <ul>
        {rows.map((r) => (
          <li key={r.slug} className="grid grid-cols-[minmax(0,7.5rem)_1fr] sm:grid-cols-[minmax(0,10rem)_1fr] items-center gap-3 min-h-10">
            <Link to={dealsFor(r.slug)} className="truncate text-sm min-h-10 leading-10 hover:underline">{r.name}</Link>
            <span className="relative h-5" aria-label={`${r.name}: ${r.amounts.length} of ${r.led} led rounds have an amount; median ${usd(r.median)}`}>
              <span className="absolute inset-x-0 top-1/2 h-px" style={{ background: "var(--pv-grid)" }} />
              {r.amounts.map((a, i) => (
                <span key={i} className="absolute top-1/2 w-2.5 h-2.5 rounded-full -translate-x-1/2 -translate-y-1/2" title={usd(a)}
                  style={{ left: `${xOf(a)}%`, background: "var(--pv-1)", boxShadow: "0 0 0 2px var(--pv-surface)", opacity: 0.85 }} />
              ))}
              {r.median != null && <span className="absolute top-0 bottom-0 w-0.5 -translate-x-1/2" title={`Median ${usd(r.median)}`} style={{ left: `${xOf(r.median)}%`, background: "var(--pv-ink)" }} />}
            </span>
          </li>
        ))}
      </ul>
      <div className="grid grid-cols-[minmax(0,7.5rem)_1fr] sm:grid-cols-[minmax(0,10rem)_1fr] gap-3 text-xs text-muted-foreground">
        <span>Dot = a led round · bar = median</span>
        <span className="relative h-4">
          {[1e5, 1e6, 1e7, 1e8].map((v) => <span key={v} className="absolute -translate-x-1/2" style={{ left: `${xOf(v)}%` }}>{usd(v)}</span>)}
        </span>
      </div>
    </div>
  );
}

// ── Simple bars: a share per period, or a count per period ───────────────────
/** A lollipop in place of a bar: a 2px stem and a dot at the value. */
function Lollipop(props: { x?: number; y?: number; width?: number; height?: number; fill?: string }) {
  const { x = 0, y = 0, width = 0, height = 0, fill } = props;
  if (height <= 0) return null;
  const cx = x + width / 2;
  return (
    <g>
      <line x1={cx} x2={cx} y1={y + height} y2={y + 7} stroke={fill} strokeWidth={2} strokeLinecap="round" />
      <circle cx={cx} cy={y + 7} r={7} fill={fill} stroke="var(--pv-surface)" strokeWidth={2} />
    </g>
  );
}

export function PeriodBars({ rows, kind, label }: { rows: { period: string; value: number; n?: number; of?: number }[]; kind: "share" | "count"; label: string }) {
  const draw = useDraw();
  return (
    <div className="h-44 -ml-2">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ top: 12, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--pv-grid)" />
          <XAxis dataKey="period" {...AXIS} interval="preserveStartEnd" minTickGap={8} />
          <YAxis {...AXIS} width={36} axisLine={false} allowDecimals={false}
            {...(kind === "share" ? { domain: [0, 100], ticks: [0, 50, 100], tickFormatter: (v: number) => `${v}%` } : {})} />
          <Tooltip {...TIP} formatter={(v: number, _n, item) => {
            const p = item.payload as { n?: number; of?: number };
            return [kind === "share" ? `${v}%${p.of != null ? ` (${p.n} of ${p.of})` : ""}` : String(v), label];
          }} />
          <Bar dataKey="value" fill="var(--pv-1)" shape={Lollipop} {...draw} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
