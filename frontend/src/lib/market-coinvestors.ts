// ── Market › Co-investors: who would I be in a round with? ───────────────────
// Numbers from market_coinvestors (supabase/migrations/20261231330000_market_coinvestors.sql):
// one fund's partners in startup rounds for the shared filters, all our years. The fund is
// picked in the URL (?fund=<slug>); with none, an investor starts on the fund they claimed.
import { supabase } from "@/lib/supabase";
import { clean, type Filters } from "@/lib/market-explorer";
import { BARS, pct, type Readiness } from "@/lib/market-pulse";
import type { Grid, LeadRef } from "@/lib/market-leads";

export interface Partner { id: string; name: string; slug: string; country: string | null; type: string; rounds: number; it_led: number; they_led: number; first: string; last: string }
export interface Coinvestors {
  filters: Filters; today: string; year: number;
  fund: { id: string; name: string; slug: string; country: string | null; type: string } | null;
  own: { name: string; slug: string } | null;
  suggestions?: LeadRef[];
  tiles: { rounds: number; led: number; partners: number; shared: number; top: LeadRef | null; with_repeat: number };
  network: Partner[];
  follows_its_leads: LeadRef[]; leads_it_follows: LeadRef[];
  by_stage: Record<string, LeadRef[]>;
  syndicate_size: Record<string, number>;
  partner_base: { year: number; african: number; foreign: number; unknown: number }[];
  syndicates: { a: string; a_slug: string; b: string; b_slug: string; rounds: number }[];
  new_partners: { name: string; slug: string; first: string; company: string | null }[];
  grid: Grid;
  fill: { rounds: number; stage: number; stage_est?: number; read_v2: number; partners: number; base_known: number };
}

function nums<T>(x: T): T {
  if (Array.isArray(x)) return x.map(nums) as unknown as T;
  if (x && typeof x === "object") {
    const o: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(x as Record<string, unknown>)) {
      o[k] = typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v) && !["today", "first", "last", "country", "id", "slug", "name", "key", "label", "company", "a", "b", "a_slug", "b_slug"].includes(k) ? Number(v) : nums(v);
    }
    return o as T;
  }
  return x;
}

export const coinvestApi = {
  get: async (fund: string | null, f: Filters): Promise<Coinvestors> => {
    const { from: _a, to: _b, exits: _c, sort: _d, investor: _e, lead_only: _g, ...rest } = clean(f);
    const { data, error } = await supabase.rpc("market_coinvestors" as never, { _fund: fund, _filters: rest } as never);
    if (error) throw new Error(error.message || "Something went wrong");
    return nums(data as unknown as Coinvestors);
  },
};

/** Who invests together across the market (no fund picked), last 24 months. */
export interface CoinvestOverview {
  filters: Filters; today: string;
  tiles: { rounds: number; named: number; syndicated: number; funds: number; repeat_pairs: number; median_investors: number | null };
  syndicate_size: Record<string, number>;
  pairs: { a: string; a_slug: string; b: string; b_slug: string; rounds: number }[];
  connected: { name: string; slug: string; partners: number; rounds: number }[];
  grid: Grid;
}
export const overviewApi = async (f: Filters): Promise<CoinvestOverview> => {
  const { from: _a, to: _b, exits: _c, sort: _d, investor: _e, lead_only: _g, ...rest } = clean(f);
  const { data, error } = await supabase.rpc("market_coinvest_overview" as never, { _filters: rest } as never);
  if (error) throw new Error(error.message || "Something went wrong");
  return nums(data as unknown as CoinvestOverview);
};
/** The overview's sentence. */
export function overviewTakeaway(o: CoinvestOverview): string | null {
  const t = o.tiles;
  if (!t.named) return null;
  const top = o.pairs[0] ? ` ${o.pairs[0].a} and ${o.pairs[0].b} invested together most (${o.pairs[0].rounds} rounds).` : "";
  return `${pct(t.syndicated / t.named)} of rounds that name an investor had two or more.${top}`;
}

/** Who led when the fund and a partner were in a round together. */
export type LedBy = "fund" | "partner" | "both" | "neither";
export function ledBy(p: Pick<Partner, "it_led" | "they_led">): LedBy {
  if (p.it_led > 0 && p.they_led > 0) return "both";
  if (p.it_led > 0) return "fund";
  if (p.they_led > 0) return "partner";
  return "neither";
}

/** Partners by stage: 80% of the fund's rounds have a stage or were re-read. Partner base:
 *  50% of its partners have a known home country. Both need 10 rounds. */
export function coinvestReadiness(c: Coinvestors): Record<"stage" | "base", Readiness> {
  const f = c.fill, n = f.rounds || 0;
  const st = n ? f.stage / n : 0, rd = n ? f.read_v2 / n : 0, bs = f.partners ? f.base_known / f.partners : 0;
  return {
    stage: { ok: n >= BARS.few && (st >= BARS.stage || rd >= BARS.stage), share: Math.max(st, rd), bar: BARS.stage, why: `${pct(st)} of its rounds have a stage. Shows at 80%${n < BARS.few ? ", with at least 10 rounds" : ""}.` },
    base: { ok: f.partners >= BARS.few && bs >= BARS.lead, share: bs, bar: BARS.lead, why: `${pct(bs)} of its partners have a known home country. Shows at 50%.` },
  };
}

/** The tiles' and network's sentence. */
export function networkTakeaway(c: Coinvestors): string | null {
  const t = c.tiles;
  if (!c.fund || !t.rounds) return null;
  if (!t.partners) return `${c.fund.name} has no co-investor in the ${t.rounds} ${t.rounds === 1 ? "round" : "rounds"} we have.`;
  const top = t.top ? ` Most often with ${t.top.name} (${t.top.rounds} ${t.top.rounds === 1 ? "round" : "rounds"}).` : "";
  return `${t.partners} ${t.partners === 1 ? "fund has" : "funds have"} been in a round with ${c.fund.name}; ${pct(t.with_repeat / t.rounds)} of its rounds include a fund it has backed with before.${top}`;
}

/** Points on a circle for the network (first at the top, clockwise). */
export function ring(n: number, cx: number, cy: number, r: number): { x: number; y: number; angle: number }[] {
  return Array.from({ length: n }, (_, i) => {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / Math.max(n, 1);
    return { x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle), angle };
  });
}
