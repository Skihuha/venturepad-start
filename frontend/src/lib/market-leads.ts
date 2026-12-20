// ── Market › Leads: who sets the terms in my space? ──────────────────────────
// Numbers from market_leads (supabase/migrations/20261231320000_market_leads.sql). A lead is
// an investor the article says led the round; fund vehicles count as their fund. This file
// decides which views the data can hold and writes the plain sentences. Nothing is invented.
import { supabase } from "@/lib/supabase";
import { clean, type Filters } from "@/lib/market-explorer";
import { pct, type Readiness, BARS } from "@/lib/market-pulse";

export interface LeadRef { name: string; slug: string; rounds: number }
export interface LeadRow extends LeadRef { id: string; country: string | null; type: string; usd: number; stages: Record<string, number>; pace: number[]; first: string }
export interface Grid { columns: { key: string; label: string }[]; rows: { name: string; slug: string; cells: number[] }[] }
export interface LeadsQuarter { quarter: string; rounds: number; with_lead: number; lead: Record<string, number>; new_leads: number }
export interface Leads {
  filters: Filters; today: string;
  tiles: { leads: number; leads_before: number; rounds: number; rounds_before: number; with_lead: number; with_lead_before: number; slots: number; top5_slots: number; new_this_year: number; year: number };
  ranking: LeadRow[];
  per_stage: Record<string, LeadRef[]>;
  by_type: Record<string, number>;
  quarters: LeadsQuarter[];
  concentration: { year: number; slots: number; leads: number; top5: number }[];
  sizes: { name: string; slug: string; amounts: number[]; median: number | null; led: number }[];
  by_country: Grid; by_sector: Grid;
  this_quarter: LeadRef[];
  new_leads: (LeadRef & { first: string; company: string | null })[];
  gone_quiet: (LeadRef & { last: string })[];
  fill: { rounds: number; stage: number; stage_est?: number; read_v2: number; led_rounds: number; led_stage: number; led_read_v2: number; slots: number; typed: number; base_known: number };
}

function nums<T>(x: T): T {
  if (Array.isArray(x)) return x.map(nums) as unknown as T;
  if (x && typeof x === "object") {
    const o: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(x as Record<string, unknown>)) {
      o[k] = typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v) && !["quarter", "today", "first", "last", "country", "id", "slug", "name", "key", "label", "company"].includes(k) ? Number(v) : nums(v);
    }
    return o as T;
  }
  return x;
}

export const leadsApi = {
  get: async (f: Filters): Promise<Leads> => {
    const { from: _a, to: _b, exits: _c, sort: _d, ...rest } = clean(f);
    const { data, error } = await supabase.rpc("market_leads" as never, { _filters: rest } as never);
    if (error) throw new Error(error.message || "Something went wrong");
    return nums(data as unknown as Leads);
  },
};

export const LEAD_STAGES = ["Pre-Seed", "Seed", "Series A", "Series B+"] as const;
/** The stage filter each group sets (same groups as Pulse). */
export const STAGE_MEMBERS: Record<string, string[]> = {
  "Pre-Seed": ["Pre-Seed"], Seed: ["Seed", "Pre-Series A"], "Series A": ["Series A", "Pre-Series B"],
  "Series B+": ["Series B", "Pre-Series C", "Series C", "Series D+", "Growth", "IPO"],
};
export const TYPE_LABEL: Record<string, string> = {
  vc: "Venture capital", angel: "Angel", angel_network: "Angel network", accelerator: "Accelerator or studio", cvc: "Corporate",
  pe: "Private equity", dfi: "Development finance", impact_fund: "Impact fund", family_office: "Family office", bank: "Bank",
  government: "Government", sovereign_fund: "Sovereign fund", foundation: "Foundation", venture_debt: "Venture debt fund",
  other: "Other", unknown: "Not known yet",
};

/** Which views the data can hold: stage splits (80% of led rounds stated or re-read),
 *  investor types (80% of lead slots typed), lead base (50% of led rounds). */
export function leadsReadiness(l: Leads): Record<"stage" | "type" | "base", Readiness> {
  const f = l.fill, led = f.led_rounds || 0;
  const share = (x: number, n: number) => (n ? x / n : 0);
  const st = share(f.led_stage, led), rd = share(f.led_read_v2, led), ty = share(f.typed, f.slots), bs = share(f.base_known, led);
  const enough = led >= BARS.few;
  return {
    stage: { ok: enough && (st >= BARS.stage || rd >= BARS.stage), share: Math.max(st, rd), bar: BARS.stage, why: `${pct(st)} of led rounds have a stage; ${pct(rd)} have been read again. Shows at 80%.` },
    type: { ok: enough && ty >= 0.8, share: ty, bar: 0.8, why: `${pct(ty)} of leads have a known type (fund, DFI, bank…). Shows at 80%.` },
    base: { ok: enough && bs >= BARS.lead, share: bs, bar: BARS.lead, why: `${pct(bs)} of led rounds have a lead whose home country we know. Shows at 50%.` },
  };
}

/** Percentage points between two shares: "+6 pts" / "−12 pts" / "same" / null. */
export function pointsChange(now: number, nowN: number, before: number, beforeN: number): string | null {
  if (!nowN || !beforeN || Math.max(nowN, beforeN) < BARS.few) return null;
  const d = Math.round((now / nowN - before / beforeN) * 100);
  return d === 0 ? "same" : `${d > 0 ? "+" : "−"}${Math.abs(d)} pts`;
}

/** Median of a sorted list. */
export const median = (xs: number[]) => (xs.length ? (xs.length % 2 ? xs[(xs.length - 1) / 2] : (xs[xs.length / 2 - 1] + xs[xs.length / 2]) / 2) : null);

/** The ranking's one sentence. */
export function rankingTakeaway(l: Leads): string | null {
  const t = l.tiles, top = l.ranking[0];
  if (!top || !t.slots) return null;
  const ties = l.ranking.filter((r) => r.rounds === top.rounds).length;
  const who = ties > 1 ? `${ties} funds share the top spot with ${top.rounds} rounds each` : `${top.name} led the most: ${top.rounds} ${top.rounds === 1 ? "round" : "rounds"}`;
  return `${who}. ${t.leads} funds led at least one round; the top 5 hold ${pct(t.top5_slots / t.slots)} of all leads.`;
}
