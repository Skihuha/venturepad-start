// ── Market visuals: data and layout for the moving charts ────────────────────
// Numbers from market_visuals (supabase/migrations/20261231350000_market_visuals.sql). The
// layouts here are pure functions (tested): a smooth line through points, a log scale for
// round sizes, a beeswarm that stacks dots without overlap, and a bubble pack.
import { supabase } from "@/lib/supabase";
import { clean, type Filters } from "@/lib/market-explorer";

export interface VisualWeek { week: string; rounds: number; usd: number }
export interface VisualCountry { country: string; name: string; rounds: number; usd: number; recent: number }
export interface VisualDot { id: string; company: string; amount_usd: number; stage: string; date: string; country: string | null }
export interface Visuals { filters: Filters; today: string; weeks: VisualWeek[]; countries: VisualCountry[]; dots: VisualDot[]; count_12m: { rounds: number; sized: number } }

export const visualsApi = async (f: Filters): Promise<Visuals> => {
  const { from: _a, to: _b, exits: _c, sort: _d, ...rest } = clean(f);
  const { data, error } = await supabase.rpc("market_visuals" as never, { _filters: rest } as never);
  if (error) throw new Error(error.message || "Something went wrong");
  const v = data as unknown as Visuals;
  const n = (x: unknown) => Number(x ?? 0);
  return {
    ...v,
    weeks: (v.weeks ?? []).map((w) => ({ ...w, rounds: n(w.rounds), usd: n(w.usd) })),
    countries: (v.countries ?? []).map((c) => ({ ...c, rounds: n(c.rounds), usd: n(c.usd), recent: n(c.recent) })),
    dots: (v.dots ?? []).map((d) => ({ ...d, amount_usd: n(d.amount_usd) })),
  };
};

export interface Pt { x: number; y: number }

/** A smooth path through points (Catmull-Rom as cubic Béziers), never overshooting the ends. */
export function smoothPath(pts: Pt[]): string {
  if (!pts.length) return "";
  if (pts.length === 1) return `M${pts[0].x},${pts[0].y}`;
  let d = `M${pts[0].x},${pts[0].y}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2;
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    d += ` C${c1.x.toFixed(1)},${c1.y.toFixed(1)} ${c2.x.toFixed(1)},${c2.y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
  }
  return d;
}

/** Log scale for dollar amounts between lo and hi, onto [a, b]; values are clamped. */
export function logScale(lo: number, hi: number, a: number, b: number) {
  const l0 = Math.log10(lo), l1 = Math.log10(hi);
  return (v: number) => a + ((Math.log10(Math.min(hi, Math.max(lo, v))) - l0) / (l1 - l0)) * (b - a);
}

/** Beeswarm: each dot keeps its x and moves up or down the least it can without overlapping. */
export function swarm(xs: number[], r: number): number[] {
  const order = xs.map((x, i) => ({ x, i })).sort((a, b) => a.x - b.x);
  const placed: { x: number; y: number }[] = [];
  const ys = new Array<number>(xs.length).fill(0);
  const d2 = (2 * r + 1) ** 2;
  for (const { x, i } of order) {
    const near = placed.filter((p) => Math.abs(p.x - x) < 2 * r + 1);
    let y = 0;
    for (let k = 0; k < 400; k++) {
      y = k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (r * 0.9);
      if (near.every((p) => (p.x - x) ** 2 + (p.y - y) ** 2 >= d2)) break;
    }
    placed.push({ x, y });
    ys[i] = y;
  }
  return ys;
}

/** Bubble pack: biggest first at the centre, each next one on a spiral where it first fits. */
export function pack(radii: number[], gap = 2): Pt[] {
  const order = radii.map((r, i) => ({ r, i })).sort((a, b) => b.r - a.r);
  const out: (Pt & { r: number })[] = [];
  const pos = new Array<Pt>(radii.length);
  for (const { r, i } of order) {
    let p: Pt = { x: 0, y: 0 };
    if (out.length) {
      for (let t = 0; t < 4000; t++) {
        const a = t * 0.35, d = 2 + t * 0.6;
        p = { x: Math.cos(a) * d, y: Math.sin(a) * d * 0.75 };
        if (out.every((q) => Math.hypot(q.x - p.x, q.y - p.y) >= q.r + r + gap)) break;
      }
    }
    out.push({ ...p, r });
    pos[i] = p;
  }
  return pos;
}

/** "Nigeria had 9 rounds in the last 30 days" style sentence for the map. */
export function mapTakeaway(cs: VisualCountry[]): string | null {
  if (!cs.length) return null;
  const top = cs[0];
  const live = cs.filter((c) => c.recent > 0).length;
  return `${top.name} had the most rounds in 12 months (${top.rounds}). ${live} ${live === 1 ? "country" : "countries"} had a round in the last 30 days.`;
}
