// ── Market › Pulse: what's moving now ────────────────────────────────────────
// Every number comes from market_pulse (supabase/migrations/20261231310000_market_pulse.sql):
// the last 24 months of startup rounds for the shared filters, exits apart. This file names
// the groups, decides which breakdowns the data can hold (docs/MARKET_VISUAL_PLAN.md §5),
// and writes "What changed" from the numbers. Nothing here invents a value.
import { supabase } from "@/lib/supabase";
import { clean, usd, type Filters } from "@/lib/market-explorer";

export interface PulseTileSet { rounds: number; usd: number; sized: number; median: number | null; first_time: number }
export interface PulseMonth { month: string; rounds: number; usd: number; sized: number; exits: number }
export interface PulseQuarter {
  quarter: string; rounds: number;
  stage: Record<string, number>; instrument: Record<string, number>; size: Record<string, number>; lead: Record<string, number>;
  first_time: number; equity_usd: number; debt_usd: number; exits: number;
}
export interface PulseRound { id: string; company: string; slug: string; country: string | null; stage: string | null; amount_usd: number | null; date: string; new?: boolean }
export interface Pulse {
  filters: Filters; today: string; updated_at: string | null; new_this_week: number;
  tiles: { now: PulseTileSet; before: PulseTileSet };
  months: PulseMonth[]; quarters: PulseQuarter[];
  countries: { country: string; name: string; rounds: number; usd: number; quarters: number[] }[];
  sectors: { sector: string; recent: number; before: number }[];
  newest: PulseRound[]; largest: PulseRound[];
  exits: { id: string; company: string; slug: string; amount_usd: number | null; date: string }[];
  fill: { rounds: number; stage: number; stage_est?: number; instrument: number; read_v2: number; lead_named: number };
}

/** Amounts come back from Postgres as strings when they're numeric; make every number a number. */
function nums<T>(x: T): T {
  if (Array.isArray(x)) return x.map(nums) as unknown as T;
  if (x && typeof x === "object") {
    const o: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(x as Record<string, unknown>)) {
      o[k] = typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v) && !["month", "quarter", "date", "today", "country", "id", "slug"].includes(k) ? Number(v) : nums(v);
    }
    return o as T;
  }
  return x;
}

export const pulseApi = {
  get: async (f: Filters): Promise<Pulse> => {
    const { from: _a, to: _b, exits: _c, sort: _d, ...rest } = clean(f);
    const { data, error } = await supabase.rpc("market_pulse" as never, { _filters: rest } as never);
    if (error) throw new Error(error.message || "Something went wrong");
    return nums(data as unknown as Pulse);
  },
  /** Startup rounds per month for 24 months, by stage group (rounds and dollars). */
  stages: async (f: Filters): Promise<PulseStages> => {
    const { from: _a, to: _b, exits: _c, sort: _d, ...rest } = clean(f);
    const { data, error } = await supabase.rpc("market_pulse_stages" as never, { _filters: rest } as never);
    if (error) throw new Error(error.message || "Something went wrong");
    return nums(data as unknown as PulseStages);
  },
  fill: async () => {
    const { data, error } = await supabase.rpc("market_fill_status" as never);
    if (error) throw new Error(error.message || "Something went wrong");
    return nums(data as unknown as FillStatus);
  },
};
export interface PulseStages { months: { month: string; rounds: Record<string, number>; usd: Record<string, number> }[] }
/** Stage groups bottom to top in the stacked chart; "Not stated" last, in grey. */
export const STAGE_STACK = ["Pre-Seed", "Seed", "Series A", "Series B+", "Other", "Not stated"] as const;
/** Each stage's share of rounds (or dollars) over the months given. */
export function stageShares(months: PulseStages["months"], measure: "rounds" | "usd"): { stage: string; value: number; share: number }[] {
  const tot: Record<string, number> = {};
  for (const m of months) for (const [k, v] of Object.entries(m[measure])) tot[k] = (tot[k] ?? 0) + v;
  const all = Object.values(tot).reduce((s, v) => s + v, 0);
  return STAGE_STACK.map((stage) => ({ stage, value: tot[stage] ?? 0, share: all ? (tot[stage] ?? 0) / all : 0 }));
}

export interface FillStatus {
  rounds: number; read_v2: number; stage: number; instrument: number;
  investor_slots: number; investor_typed: number; rereads_left: number; types_left: number;
  stage_est?: number; lead_slots?: number; lead_based?: number;
}

// ── Groups (fixed order: a group keeps its colour whatever the filters) ───────
export interface Group { key: string; label: string; members?: string[]; min?: number; max?: number; instrument?: string; none?: boolean }
export const STAGE_GROUPS: Group[] = [
  { key: "pre", label: "Pre-Seed", members: ["Pre-Seed"] },
  { key: "seed", label: "Seed", members: ["Seed", "Pre-Series A"] },
  { key: "a", label: "Series A", members: ["Series A", "Pre-Series B"] },
  { key: "b", label: "Series B+", members: ["Series B", "Pre-Series C", "Series C", "Series D+", "Growth", "IPO"] },
  { key: "debt", label: "Debt or grant", members: ["Debt", "Grant"] },
  { key: "other", label: "Other", members: ["Bridge", "Acquisition"] },
  { key: "none", label: "Not stated", none: true },
];
export const INSTRUMENT_GROUPS: Group[] = [
  { key: "Equity", label: "Equity", instrument: "Equity" },
  { key: "SAFE or note", label: "SAFE or note" },
  { key: "Debt", label: "Debt", instrument: "Venture debt" },
  { key: "Grant", label: "Grant", instrument: "Grant" },
  { key: "Other", label: "Other" },
  { key: "Not stated", label: "Not stated", none: true },
];
export const SIZE_GROUPS: Group[] = [
  { key: "Under $1M", label: "Under $1M", max: 999_999 },
  { key: "$1M–5M", label: "$1M–5M", min: 1_000_000, max: 4_999_999 },
  { key: "$5M–20M", label: "$5M–20M", min: 5_000_000, max: 19_999_999 },
  { key: "Over $20M", label: "Over $20M", min: 20_000_000 },
  { key: "Undisclosed", label: "Undisclosed", none: true },
];
export const LEAD_GROUPS: Group[] = [
  { key: "African lead", label: "Led from Africa" },
  { key: "Foreign lead", label: "Led from abroad" },
  { key: "unknown", label: "Lead or its base not stated", none: true },
];

/** Counts of one quarter's split, in the groups' order. Stage values are grouped; lead's two
 *  unknowns ("No lead named", "Lead base unknown") are one grey band. */
export function grouped(kind: "stage" | "instrument" | "size" | "lead", q: PulseQuarter): Record<string, number> {
  const src = q[kind] ?? {};
  const out: Record<string, number> = {};
  const groups = GROUPS[kind];
  for (const g of groups) out[g.key] = 0;
  for (const [k, n] of Object.entries(src)) {
    let g: Group | undefined;
    if (kind === "stage") g = k === "Not stated" ? groups.find((x) => x.none) : groups.find((x) => x.members?.includes(k)) ?? groups.find((x) => x.key === "other");
    else if (kind === "lead") g = groups.find((x) => x.key === k) ?? groups.find((x) => x.none);
    else g = groups.find((x) => x.key === k) ?? groups.find((x) => x.key === "Other");
    if (g) out[g.key] += Number(n) || 0;
  }
  return out;
}
export const GROUPS = { stage: STAGE_GROUPS, instrument: INSTRUMENT_GROUPS, size: SIZE_GROUPS, lead: LEAD_GROUPS };

/** The filters a tap on a group sets ("tap to focus"); null when that group can't be a filter. */
export function focusFor(kind: "stage" | "instrument" | "size" | "lead", g: Group, f: Filters): Filters | null {
  if (g.none) return null;
  if (kind === "stage" && g.members) return { ...f, stage: g.members };
  if (kind === "instrument" && g.instrument) return { ...f, instrument: g.instrument };
  if (kind === "size") return { ...f, min_usd: g.min, max_usd: g.max };
  return null;
}

// ── Which breakdowns the data can hold (plan §5) ─────────────────────────────
export const BARS = { stage: 0.8, instrument: 0.7, lead: 0.5, few: 10 } as const;
export interface Readiness { ok: boolean; share: number; bar: number; why: string }
/** Stage: ≥80% of rounds have a stage, or ≥80% were read by the new reader (what is still
 *  blank then is blank in the article, shown as "Not stated"). Instrument: ≥70% stated. */
export function readiness(p: Pulse): Record<"stage" | "instrument" | "debt" | "lead", Readiness> {
  const n = p.fill.rounds || 0;
  const share = (x: number) => (n ? x / n : 0);
  const stage = share(p.fill.stage), read = share(p.fill.read_v2), instr = share(p.fill.instrument);
  const stageOk = n >= BARS.few && (stage >= BARS.stage || read >= BARS.stage);
  const instrOk = n >= BARS.few && instr >= BARS.instrument;
  // Lead base: rounds whose lead's home country is known, last 12 months.
  const last4 = p.quarters.slice(-4);
  const n4 = last4.reduce((x, q) => x + q.rounds, 0);
  const known = last4.reduce((x, q) => x + (Number(q.lead?.["African lead"]) || 0) + (Number(q.lead?.["Foreign lead"]) || 0), 0);
  const lead = n4 ? known / n4 : 0;
  return {
    lead: { ok: n4 >= BARS.few && lead >= BARS.lead, share: lead, bar: BARS.lead, why: `${pct(lead)} of rounds in 12 months name a lead whose home country we know. Shows at 50%.` },
    stage: { ok: stageOk, share: Math.max(stage, read), bar: BARS.stage, why: `${pct(stage)} of rounds have a stage${p.fill.stage_est ? ` (${p.fill.stage_est} estimated from size)` : ""}; ${pct(read)} have been read again by our newer reader. Shows at 80%.` },
    instrument: { ok: instrOk, share: instr, bar: BARS.instrument, why: `${pct(instr)} of rounds say how the money came (equity, debt, grant…). Shows at 70%.` },
    debt: { ok: instrOk, share: instr, bar: BARS.instrument, why: `Needs the instrument on 70% of rounds; ${pct(instr)} today.` },
  };
}
export const pct = (x: number) => `${Math.round(x * 100)}%`;
/** The sentence every stage chart adds when some stages are estimated from round size. */
export function estNote(n: number | null | undefined): string {
  return n ? ` ${n} ${n === 1 ? "round states" : "rounds state"} no stage, so we estimate it from the amount (under $1.5M Pre-Seed, under $6M Seed, under $18M Series A, above that Series B+; never earlier than the company's last stated stage). On rounds that do state one, this estimate matches 63% of the time and is within one stage 98% of the time.` : "";
}

// ── Tiles and "What changed" ─────────────────────────────────────────────────
/** "+12%" / "−8%" / "new" / null (nothing to compare, or too few rounds to say). */
export function change(now: number | null, before: number | null): string | null {
  if (now == null || before == null) return null;
  if (before === 0) return now > 0 ? "new" : null;
  const c = Math.round(((now - before) / before) * 100);
  return c === 0 ? "same" : `${c > 0 ? "+" : "−"}${Math.abs(c)}%`;
}

export interface Changed { text: string; size: number; chart: string }
/** Up to three sentences, biggest moves first. Only moves backed by at least 10 rounds on one side. */
export function whatChanged(p: Pulse, ready = readiness(p)): Changed[] {
  const out: Changed[] = [];
  const t = p.tiles;
  const rel = (a: number, b: number) => (b > 0 ? (a - b) / b : 0);
  if (Math.max(t.now.rounds, t.before.rounds) >= BARS.few && t.before.rounds > 0) {
    const r = rel(t.now.rounds, t.before.rounds);
    if (Math.abs(r) >= 0.1) out.push({ size: Math.abs(r), chart: "months",
      text: `${t.now.rounds} rounds in the last 90 days, ${r > 0 ? "up" : "down"} from ${t.before.rounds} in the 90 before.` });
  }
  if (t.now.sized >= BARS.few && t.before.sized >= BARS.few && t.now.median && t.before.median) {
    const r = rel(t.now.median, t.before.median);
    if (Math.abs(r) >= 0.15) out.push({ size: Math.abs(r), chart: "size",
      text: `The median round is ${usd(t.now.median)}, ${r > 0 ? "up" : "down"} from ${usd(t.before.median)} (rounds with an amount: ${t.now.sized} and ${t.before.sized}).` });
  }
  // Share moves between the last full quarter and the one before (the current quarter is partial).
  const qs = p.quarters.slice(-3, -1);
  if (qs.length === 2 && qs[0].rounds >= BARS.few && qs[1].rounds >= BARS.few) {
    const [a, b] = qs;
    const shareMove = (kind: "stage" | "instrument" | "size" | "lead", label: (g: Group) => string) => {
      if ((kind === "stage" && !ready.stage.ok) || (kind === "instrument" && !ready.instrument.ok)) return;
      const ga = grouped(kind, a), gb = grouped(kind, b);
      for (const g of GROUPS[kind]) {
        if (g.none) continue;
        const sa = (ga[g.key] ?? 0) / a.rounds, sb = (gb[g.key] ?? 0) / b.rounds;
        const d = sb - sa;
        if (Math.abs(d) >= 0.1) out.push({ size: Math.abs(d) * 2, chart: kind,
          text: `${label(g)} went from ${pct(sa)} to ${pct(sb)} of rounds between ${quarterLabel(a.quarter)} and ${quarterLabel(b.quarter)}.` });
      }
    };
    shareMove("stage", (g) => `${g.label} rounds`);
    shareMove("instrument", (g) => `${g.label}'s share`);
    shareMove("size", (g) => `Rounds ${g.label.toLowerCase().startsWith("under") || g.label.startsWith("Over") ? g.label.toLowerCase() : `of ${g.label}`}`);
    shareMove("lead", (g) => (g.key === "African lead" ? "Rounds led from Africa" : "Rounds led from abroad"));
  }
  const heating = p.sectors.filter((s) => s.recent + s.before >= BARS.few).map((s) => ({ ...s, d: s.recent - s.before }))
    .sort((x, y) => Math.abs(y.d) - Math.abs(x.d))[0];
  if (heating && Math.abs(heating.d) >= 3) {
    out.push({ size: Math.abs(heating.d) / Math.max(heating.before, 1), chart: "sectors",
      text: `${heating.sector}: ${heating.recent} rounds in the last 6 months against ${heating.before} in the 6 before.` });
  }
  return out.sort((x, y) => y.size - x.size).slice(0, 3);
}

// ── Words ────────────────────────────────────────────────────────────────────
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-07" → "Jul 2026"; short: "Jul 26". */
export const monthLabel = (m: string, short = false) => {
  const [y, mo] = m.split("-").map(Number);
  return short ? `${MON[mo - 1]} ${String(y).slice(2)}` : `${MON[mo - 1]} ${y}`;
};
/** "2026-07-01" → "Q3 2026". */
export const quarterLabel = (q: string) => `Q${Math.floor((Number(q.slice(5, 7)) - 1) / 3) + 1} ${q.slice(0, 4)}`;
/** First and last day of a month, for opening its rounds in Deals. */
export function monthRange(m: string): { from: string; to: string } {
  const [y, mo] = m.split("-").map(Number);
  const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return { from: `${m}-01`, to: `${m}-${String(last).padStart(2, "0")}` };
}
/** "Updated 14 min ago" from the newest round we stored. */
export function updatedAgo(iso: string | null, now = Date.now()): string | null {
  if (!iso) return null;
  const min = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60_000));
  if (min < 60) return `Updated ${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 48) return `Updated ${h} h ago`;
  return `Updated ${Math.round(h / 24)} days ago`;
}
/** 3-month trailing average, null until three months exist. */
export function rolling3(xs: number[]): (number | null)[] {
  return xs.map((_, i) => (i < 2 ? null : Math.round(((xs[i] + xs[i - 1] + xs[i - 2]) / 3) * 10) / 10));
}
