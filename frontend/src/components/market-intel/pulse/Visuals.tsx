// ── Market › the moving charts ───────────────────────────────────────────────
// Heartbeat (52 weeks, the line draws itself, the last week pulses, a ticker of the newest
// rounds), the stage stream (24 months of rounds by stage as a flowing streamgraph), the
// Africa pulse map (a bubble per country, rings on countries with a round in 30 days), the
// size swarm (every round of 12 months with an amount, one dot each, on a log scale), lead
// bubbles (who leads, packed, by type) and flow bands (who joins whose leads).
// Each is drawn in SVG at the real pixel width (text stays 12px), moves once on load with
// CSS only (styles/pulse.css; nothing moves under reduced motion), and sits in a ChartFrame
// with a table. Colours follow the entity: stages and investor types keep theirs everywhere.
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis } from "recharts";
import { usd } from "@/lib/market-explorer";
import { monthLabel, STAGE_STACK, type PulseRound, type PulseStages } from "@/lib/market-pulse";
import { logScale, pack, smoothPath, swarm, type VisualCountry, type VisualDot, type VisualWeek } from "@/lib/market-visuals";
import { AFRICA_TILES } from "@/components/market-intel/AfricaTileMap";
import type { Grid, LeadRow } from "@/lib/market-leads";
import { STAGE_COLOUR } from "./PulseCharts";

const TIP = {
  contentStyle: { background: "hsl(var(--popover))", border: "1px solid hsl(var(--border))", borderRadius: 8, fontSize: 12, color: "hsl(var(--popover-foreground))" },
} as const;

/** The element's width in pixels, kept up to date. */
function useWidth<T extends HTMLElement>(fallback = 340) {
  const ref = useRef<T>(null);
  const [w, setW] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(260, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}
const short = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

// ── Heartbeat: 52 weeks of rounds, live ──────────────────────────────────────
export function Heartbeat({ weeks, newest }: { weeks: VisualWeek[]; newest: PulseRound[] }) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const H = 120, pad = 8;
  const max = Math.max(1, ...weeks.map((w) => w.rounds));
  const pts = weeks.map((w, i) => ({ x: pad + (i / Math.max(1, weeks.length - 1)) * (W - pad * 2), y: H - 10 - (w.rounds / max) * (H - 30) }));
  const line = smoothPath(pts);
  const area = pts.length ? `${line} L${pts[pts.length - 1].x},${H - 10} L${pts[0].x},${H - 10} Z` : "";
  const last = weeks[weeks.length - 1], lp = pts[pts.length - 1];
  const full = weeks.slice(0, -1);
  const avg = full.length ? full.reduce((s, w) => s + w.rounds, 0) / full.length : 0;
  const ay = H - 10 - (avg / max) * (H - 30);
  return (
    <div className="space-y-3" data-testid="viz-heartbeat">
      <div className="flex flex-wrap items-end gap-x-6 gap-y-1">
        <p><span className="text-3xl font-semibold tabular-nums">{last?.rounds ?? 0}</span> <span className="text-sm text-muted-foreground">rounds this week so far</span></p>
        <p className="text-sm text-muted-foreground">Weekly average over the year: <span className="font-semibold text-foreground tabular-nums">{avg.toFixed(1)}</span></p>
      </div>
      <div ref={ref} className="w-full">
        <svg width={W} height={H} role="img" aria-label={`Rounds per week for 52 weeks; this week ${last?.rounds ?? 0}, average ${avg.toFixed(1)}`}>
          <defs>
            <linearGradient id="pv-hb-fill" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="var(--pv-1)" stopOpacity="0.35" />
              <stop offset="100%" stopColor="var(--pv-1)" stopOpacity="0" />
            </linearGradient>
          </defs>
          <line x1={pad} x2={W - pad} y1={ay} y2={ay} stroke="var(--pv-ink-2)" strokeDasharray="3 4" strokeWidth={1} />
          <text x={pad + 2} y={ay - 5} fontSize={12} fill="var(--pv-ink-2)" stroke="var(--pv-surface)" strokeWidth={3} paintOrder="stroke">weekly average</text>
          <path d={area} fill="url(#pv-hb-fill)" className="pv-reveal" />
          <path d={line} fill="none" stroke="var(--pv-1)" strokeWidth={2} pathLength={1} className="pv-line-draw" strokeLinejoin="round" />
          {lp && <>
            <circle cx={lp.x} cy={lp.y} r={5} fill="var(--pv-1)" className="pv-ping" />
            <circle cx={lp.x} cy={lp.y} r={5} fill="var(--pv-1)" stroke="var(--pv-surface)" strokeWidth={2} />
          </>}
        </svg>
      </div>
      {newest.length > 0 && (
        <div className="overflow-hidden rounded-md border bg-muted/30" aria-label="Newest rounds">
          <div className="pv-marquee">
            {[0, 1].map((k) => (
              <ul key={k} className="flex shrink-0" aria-hidden={k === 1}>
                {newest.map((r) => (
                  <li key={`${k}-${r.id}`}>
                    <Link to={`/market-intelligence?tab=deals&round=${r.id}`} tabIndex={k === 1 ? -1 : 0}
                      className="min-h-10 flex items-center gap-2 px-4 text-sm whitespace-nowrap hover:bg-muted">
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ background: STAGE_COLOUR[stageGroup(r.stage)] }} />
                      <span className="font-medium">{r.company}</span>
                      <span className="text-muted-foreground">{[r.stage, r.country].filter(Boolean).join(" · ")}{r.amount_usd ? ` · ${usd(r.amount_usd)}` : ""}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function stageGroup(stage: string | null): string {
  if (!stage) return "Not stated";
  if (stage === "Pre-Seed") return "Pre-Seed";
  if (stage === "Seed" || stage === "Pre-Series A") return "Seed";
  if (stage === "Series A" || stage === "Pre-Series B") return "Series A";
  if (["Series B", "Pre-Series C", "Series C", "Series D+", "Growth", "IPO"].includes(stage)) return "Series B+";
  return "Other";
}

// ── Stage stream: rounds per month by stage as a streamgraph ─────────────────
export function StageStream({ stages, mode, hidden, onToggle, onPick, height = 260 }: {
  stages: PulseStages; mode: "rounds" | "usd"; hidden: string[]; onToggle: (s: string) => void; onPick?: (month: string) => void; height?: number;
}) {
  const shown = STAGE_STACK.filter((s) => !hidden.includes(s));
  const data = useMemo(() => stages.months.map((m) => ({
    month: m.month, label: monthLabel(m.month, true),
    ...Object.fromEntries(STAGE_STACK.map((s) => [s, (mode === "rounds" ? m.rounds[s] : m.usd[s]) ?? 0])),
  })), [stages, mode]);
  const fmt = (v: number) => (mode === "usd" ? usd(v) : String(v));
  return (
    <div className="space-y-2" data-testid="viz-stream">
      <div style={{ height }} className="-mx-1" role="img" aria-label={`${mode === "rounds" ? "Rounds" : "Dollars disclosed"} per month by stage, 24 months, as a stream`}>
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} stackOffset="wiggle" margin={{ top: 8, right: 18, bottom: 0, left: 18 }}
            onClick={(e) => { const p = (e as { activePayload?: { payload: { month: string } }[] } | null)?.activePayload?.[0]?.payload; if (p && onPick) onPick(p.month); }}>
            <XAxis dataKey="label" stroke="var(--pv-axis)" tick={{ fill: "var(--pv-ink-2)", fontSize: 12 }} tickLine={false} interval="preserveStartEnd" minTickGap={28} />
            <Tooltip {...TIP} labelFormatter={(_l, p) => (p?.[0] ? monthLabel((p[0].payload as { month: string }).month) : "")}
              formatter={(v: number, name: string) => [fmt(Math.round(v)), name]} itemSorter={(i) => -STAGE_STACK.indexOf(i.dataKey as (typeof STAGE_STACK)[number])} />
            {shown.map((s) => (
              <Area key={s} type="monotone" dataKey={s} name={s} stackId="1" stroke="var(--pv-surface)" strokeWidth={1}
                fill={STAGE_COLOUR[s]} fillOpacity={s === "Not stated" ? 0.55 : 0.92} animationDuration={1100} animationEasing="ease-out" />
            ))}
          </AreaChart>
        </ResponsiveContainer>
      </div>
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

// ── Africa pulse map ─────────────────────────────────────────────────────────
export function PulseMap({ countries, active, onFocus }: { countries: VisualCountry[]; active?: string; onFocus: (iso: string) => void }) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const by = useMemo(() => Object.fromEntries(countries.map((c) => [c.country, c])), [countries]);
  const [hover, setHover] = useState<string | null>(null);
  const cols = 10, rows = 9, cell = Math.min(56, Math.floor(W / cols)), H = cell * rows;
  const ox = (W - cell * cols) / 2;
  const max = Math.max(1, ...countries.map((c) => c.rounds));
  const show = by[hover ?? active ?? ""] ?? countries[0];
  return (
    <div className="space-y-2" data-testid="viz-map">
      <div ref={ref} className="w-full">
        <svg width={W} height={H} role="group" aria-label="Rounds by country, 12 months">
          {AFRICA_TILES.map(([iso, c, r], i) => {
            const d = by[iso], x = ox + c * cell + cell / 2, y = r * cell + cell / 2;
            const rad = d ? Math.max(4, Math.sqrt(d.rounds / max) * (cell * 0.62)) : 0;
            const on = iso === active || iso === hover;
            return (
              <g key={iso} role={d ? "button" : undefined} tabIndex={d ? 0 : -1} aria-label={d ? `${iso} ${d.name}: ${d.rounds} ${d.rounds === 1 ? "round" : "rounds"}, ${d.recent} in 30 days` : undefined}
                className={d ? "cursor-pointer focus:outline-none" : undefined}
                onClick={() => d && onFocus(iso)} onKeyDown={(e) => { if (d && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onFocus(iso); } }}
                onMouseEnter={() => setHover(iso)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(iso)} onBlur={() => setHover(null)}>
                <rect x={x - cell / 2 + 2} y={y - cell / 2 + 2} width={cell - 4} height={cell - 4} rx={6} fill={on ? "var(--pv-band)" : "transparent"} stroke="var(--pv-grid)" />
                {d && d.recent > 0 && <circle cx={x} cy={y} r={rad} fill="none" stroke="var(--pv-2)" strokeWidth={2} className="pv-ping" style={{ animationDelay: `${(i % 7) * 0.3}s` }} />}
                {d && <circle cx={x} cy={y} r={rad} fill="var(--pv-1)" fillOpacity={0.25 + 0.7 * Math.sqrt(d.rounds / max)} stroke={on ? "var(--pv-ink)" : "var(--pv-surface)"} strokeWidth={on ? 2 : 1}
                  className="pv-pop" style={{ animationDelay: `${i * 12}ms` }} />}
                <text x={x} y={y + 4} textAnchor="middle" fontSize={12} fontWeight={d ? 600 : 400} pointerEvents="none"
                  fill={d ? "var(--pv-ink)" : "var(--pv-ink-2)"} opacity={d ? 1 : 0.45}
                  stroke={d ? "var(--pv-surface)" : "none"} strokeWidth={3} strokeOpacity={0.7} paintOrder="stroke">{iso}</text>
              </g>
            );
          })}
        </svg>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded-full" style={{ background: "var(--pv-1)" }} />Bigger: more rounds (12 months)</span>
          <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded-full border-2" style={{ borderColor: "var(--pv-2)" }} />Ring: a round in the last 30 days</span>
        </span>
        {show && <span className="text-foreground text-sm"><b>{show.name}</b>: {show.rounds} {show.rounds === 1 ? "round" : "rounds"} · {usd(show.usd)} disclosed · {show.recent} in 30 days</span>}
      </div>
    </div>
  );
}

// ── Size swarm: every round of 12 months with an amount ──────────────────────
export function SizeSwarm({ dots }: { dots: VisualDot[] }) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const navigate = useNavigate();
  const [hover, setHover] = useState<VisualDot | null>(null);
  const r = W < 500 ? 3.5 : 4.5, padX = 22;
  const x = logScale(1e5, 1e9, padX, W - padX);
  const xs = useMemo(() => dots.map((d) => x(d.amount_usd)), [dots, x]);
  const ys = useMemo(() => swarm(xs, r), [xs, r]);
  const spread = Math.max(20, ...ys.map((y) => Math.abs(y))) + r + 4;
  const H = Math.min(320, spread * 2) + 28, cy = (H - 28) / 2;
  const sorted = [...dots].map((d) => d.amount_usd).sort((a, b) => a - b);
  const median = sorted.length ? sorted[Math.floor(sorted.length / 2)] : null;
  const ticks = [1e5, 1e6, 1e7, 1e8, 1e9];
  return (
    <div className="space-y-2" data-testid="viz-swarm">
      <div ref={ref} className="w-full">
        <svg width={W} height={H} role="img" aria-label={`${dots.length} rounds by size, median ${median ? usd(median) : "unknown"}`}>
          {ticks.map((t) => <g key={t}>
            <line x1={x(t)} x2={x(t)} y1={4} y2={H - 24} stroke="var(--pv-grid)" />
            <text x={x(t)} y={H - 8} textAnchor="middle" fontSize={12} fill="var(--pv-ink-2)">{usd(t)}</text>
          </g>)}
          {median && <g>
            <line x1={x(median)} x2={x(median)} y1={4} y2={H - 24} stroke="var(--pv-ink)" strokeDasharray="4 3" />
            <text x={x(median) + 4} y={14} fontSize={12} fill="var(--pv-ink)">median {usd(median)}</text>
          </g>}
          {dots.map((d, i) => {
            const y = cy + Math.max(-cy + r, Math.min(cy - r, ys[i]));
            return (
              <circle key={d.id} cx={xs[i]} cy={y} r={hover?.id === d.id ? r + 2 : r} fill={STAGE_COLOUR[d.stage] ?? "var(--pv-none)"}
                stroke="var(--pv-surface)" strokeWidth={1} className="pv-fade-up cursor-pointer" style={{ animationDelay: `${Math.min(900, i * 4)}ms` }}
                onMouseEnter={() => setHover(d)} onMouseLeave={() => setHover(null)} onClick={() => navigate(`/market-intelligence?tab=deals&round=${d.id}`)}>
                <title>{`${d.company}: ${usd(d.amount_usd)}${d.stage !== "Not stated" ? `, ${d.stage}` : ""}`}</title>
              </circle>
            );
          })}
        </svg>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground min-h-10">
        {STAGE_STACK.map((s) => <span key={s} className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full" style={{ background: STAGE_COLOUR[s] }} />{s}</span>)}
        {hover && <span className="text-sm text-foreground ml-auto"><b>{hover.company}</b> · {usd(hover.amount_usd)}{hover.country ? ` · ${hover.country}` : ""}</span>}
      </div>
    </div>
  );
}

// ── Lead bubbles: who leads, packed, by investor type ────────────────────────
export const TYPE_GROUP: Record<string, { label: string; colour: string }> = {
  vc: { label: "Venture capital", colour: "var(--pv-1)" }, cvc: { label: "Venture capital", colour: "var(--pv-1)" },
  angel: { label: "Angels and accelerators", colour: "var(--pv-2)" }, angel_network: { label: "Angels and accelerators", colour: "var(--pv-2)" },
  accelerator: { label: "Angels and accelerators", colour: "var(--pv-2)" },
  dfi: { label: "Development and impact", colour: "var(--pv-3)" }, impact_fund: { label: "Development and impact", colour: "var(--pv-3)" },
  foundation: { label: "Development and impact", colour: "var(--pv-3)" }, government: { label: "Development and impact", colour: "var(--pv-3)" },
  sovereign_fund: { label: "Development and impact", colour: "var(--pv-3)" },
  bank: { label: "Banks, debt and PE", colour: "var(--pv-4)" }, pe: { label: "Banks, debt and PE", colour: "var(--pv-4)" },
  venture_debt: { label: "Banks, debt and PE", colour: "var(--pv-4)" }, family_office: { label: "Banks, debt and PE", colour: "var(--pv-4)" },
  other: { label: "Other", colour: "var(--pv-5)" }, unknown: { label: "Type not known yet", colour: "var(--pv-none)" },
};
export function LeadBubbles({ rows }: { rows: LeadRow[] }) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const H = Math.min(400, Math.max(320, W * 0.6));
  const max = Math.max(1, ...rows.map((r) => r.rounds));
  const unit = Math.min(W, H) / 5.2;
  const radii = rows.map((r) => Math.max(10, Math.sqrt(r.rounds / max) * unit));
  const pos = useMemo(() => pack(radii, 3), [radii.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  const minX = Math.min(...pos.map((p, i) => p.x - radii[i])), maxX = Math.max(...pos.map((p, i) => p.x + radii[i]));
  const minY = Math.min(...pos.map((p, i) => p.y - radii[i])), maxY = Math.max(...pos.map((p, i) => p.y + radii[i]));
  const k = Math.min(1, (W - 8) / (maxX - minX || 1), (H - 8) / (maxY - minY || 1));
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  const groups = [...new Map(rows.map((r) => [TYPE_GROUP[r.type]?.label ?? "Other", TYPE_GROUP[r.type] ?? TYPE_GROUP.other])).values()];
  return (
    <div className="space-y-2" data-testid="viz-bubbles">
      <div ref={ref} className="w-full">
        <svg width={W} height={H} role="group" aria-label="Funds that led most rounds, sized by rounds led">
          {rows.map((r, i) => {
            const x = W / 2 + (pos[i].x - cx) * k, y = H / 2 + (pos[i].y - cy) * k, rad = radii[i] * k;
            const t = TYPE_GROUP[r.type] ?? TYPE_GROUP.other;
            const fit = Math.floor((rad * 2 - 6) / 6.6);
            return (
              <Link key={r.slug} to={`/market-intelligence/investor/${encodeURIComponent(r.slug)}`} aria-label={`${r.name}: led ${r.rounds} ${r.rounds === 1 ? "round" : "rounds"}${r.usd ? `, ${usd(r.usd)}` : ""}`}>
                <g className="pv-pop" style={{ animationDelay: `${i * 50}ms` }}>
                  <circle cx={x} cy={y} r={rad} fill={t.colour} fillOpacity={0.85} stroke="var(--pv-surface)" strokeWidth={2} />
                  {fit >= 4 && <g aria-hidden="true">
                    <text x={x} y={y - 2} textAnchor="middle" fontSize={12} fontWeight={600} fill="#fff">{short(r.name, fit)}</text>
                    <text x={x} y={y + 13} textAnchor="middle" fontSize={12} fill="#fff" opacity={0.9}>{r.rounds} led</text>
                  </g>}
                  <title>{`${r.name}: led ${r.rounds} ${r.rounds === 1 ? "round" : "rounds"}${r.usd ? `, ${usd(r.usd)}` : ""}`}</title>
                </g>
              </Link>
            );
          })}
        </svg>
      </div>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {groups.map((g) => <span key={g.label} className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded-full" style={{ background: g.colour }} />{g.label}</span>)}
        <span>Bigger: more rounds led. Tap a fund for its profile.</span>
      </p>
    </div>
  );
}

/** Label positions (in order, top to bottom) pushed apart to at least `gap` pixels. */
export function dodge(ys: number[], gap: number): number[] {
  const out = [...ys];
  for (let i = 1; i < out.length; i++) if (out[i] - out[i - 1] < gap) out[i] = out[i - 1] + gap;
  return out;
}

// ── Flow bands: lead → follower ──────────────────────────────────────────────
export function FlowBands({ grid, onPick }: { grid: Grid; onPick: (slug: string) => void }) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const [focus, setFocus] = useState<string | null>(null);
  const label = W < 520 ? 96 : 170, chars = W < 520 ? 12 : 24, gap = 6, barW = 8;
  const leftT = grid.rows.map((r) => r.cells.reduce((a, b) => a + b, 0));
  const rightT = grid.columns.map((_, j) => grid.rows.reduce((s, r) => s + (r.cells[j] ?? 0), 0));
  const total = Math.max(1, leftT.reduce((a, b) => a + b, 0));
  const H = Math.max(260, grid.rows.length * 40, grid.columns.length * 40);
  const k = (H - gap * Math.max(grid.rows.length, grid.columns.length)) / total;
  const x0 = label, x1 = W - label;
  let yl = 0; const L = leftT.map((t) => { const y = yl; yl += t * k + gap; return { y, h: t * k }; });
  let yr = 0; const R = rightT.map((t) => { const y = yr; yr += t * k + gap; return { y, h: t * k }; });
  const lo = L.map((l) => l.y), ro = R.map((r) => r.y);
  const ll = dodge(L.map((l) => l.y + Math.max(2, l.h) / 2 + 4), 15), rl = dodge(R.map((r) => r.y + Math.max(2, r.h) / 2 + 4), 15);
  const bands: { d: string; lead: string; fol: string; n: number; i: number }[] = [];
  grid.rows.forEach((row, i) => row.cells.forEach((n, j) => {
    if (!n) return;
    const h = n * k, a = lo[i], b = ro[j];
    lo[i] += h; ro[j] += h;
    const mx = (x0 + barW + x1) / 2;
    bands.push({ i, n, lead: row.slug, fol: grid.columns[j].key,
      d: `M${x0 + barW},${a} C${mx},${a} ${mx},${b} ${x1},${b} L${x1},${b + h} C${mx},${b + h} ${mx},${a + h} ${x0 + barW},${a + h} Z` });
  }));
  return (
    <div className="space-y-2" data-testid="viz-flow">
      <div ref={ref} className="w-full">
        <svg width={W} height={H} role="group" aria-label="Rounds where one fund led and another joined">
          <g className="pv-reveal">
            {bands.map((b) => (
              <path key={`${b.lead}-${b.fol}`} d={b.d} className="pv-band-path" fill={`var(--pv-${(b.i % 6) + 1})`}
                opacity={focus ? (focus === b.lead || focus === b.fol ? 0.85 : 0.08) : 0.45}>
                <title>{`${grid.rows[b.i].name} led, ${grid.columns.find((c) => c.key === b.fol)?.label} joined: ${b.n} ${b.n === 1 ? "round" : "rounds"}`}</title>
              </path>
            ))}
          </g>
          {grid.rows.map((r, i) => (
            <g key={r.slug} className="cursor-pointer" onMouseEnter={() => setFocus(r.slug)} onMouseLeave={() => setFocus(null)} onClick={() => onPick(r.slug)}>
              <rect x={x0} y={L[i].y} width={barW} height={Math.max(2, L[i].h)} rx={2} fill={`var(--pv-${(i % 6) + 1})`} />
              <text x={x0 - 6} y={ll[i]} textAnchor="end" fontSize={12} fill="var(--pv-ink)">{short(r.name, chars)}</text>
            </g>
          ))}
          {grid.columns.map((c, j) => (
            <g key={c.key} className="cursor-pointer" onMouseEnter={() => setFocus(c.key)} onMouseLeave={() => setFocus(null)} onClick={() => onPick(c.key)}>
              <rect x={x1} y={R[j].y} width={barW} height={Math.max(2, R[j].h)} rx={2} fill="var(--pv-ink-2)" />
              <text x={x1 + barW + 6} y={rl[j]} fontSize={12} fill="var(--pv-ink)">{short(c.label, chars)}</text>
            </g>
          ))}
        </svg>
      </div>
      <p className="text-xs text-muted-foreground">Left: funds that led. Right: funds that joined their rounds. Band width: rounds together. Point at a fund to follow its bands; tap it to see its partners.</p>
    </div>
  );
}
