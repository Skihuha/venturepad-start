// ── Market patterns and monthly reports ──────────────────────────────────────
// Server-built nightly (rebuild_market_patterns) and read through checked RPCs:
// market_pattern(key), market_report_list(); admins draft and publish reports
// (admin_draft_report, admin_publish_report). Every number carries its n; the
// sentence on top of each pattern is written here from those numbers only.
import { supabase } from "@/lib/supabase";
import { usd } from "@/lib/investor-insights";

export const PATTERN_KEYS = [
  "lead_follower", "syndicates", "graduation", "lead_market", "local_foreign", "momentum",
  "fund_cycle", "round_sizes", "time_between", "instruments", "demand_supply",
] as const;
export type PatternKey = typeof PATTERN_KEYS[number];

export interface Ref { name: string; slug: string }
export interface Patterns {
  lead_follower: { rows: { lead: string; lead_slug: string; follower: string; follower_slug: string; times: number; last_on: string | null }[] };
  syndicates: { rows: { members: Ref[]; rounds: number; last_on: string | null }[] };
  graduation: { all: { n: number; graduated: number; median_months: number | null }; rows: { country: string; n: number; graduated: number; median_months: number | null }[] };
  lead_market: { since: string; rows: { country: string; sector: string; stage: string; rounds: number; leads: (Ref & { rounds: number })[] }[] };
  local_foreign: { rows: { country: string; year: number; local: number; foreign: number }[] };
  momentum: { speeding_up: (Ref & { r90: number; quarterly_before: number })[]; going_quiet: (Ref & { quarterly_before: number })[]; new_names: (Ref & { r90: number; first_on: string })[] };
  fund_cycle: { rows: (Ref & { fund: string; amount_usd: number | null; announced_on: string | null; url: string; rounds_since: number })[] };
  round_sizes: { rows: { stage: string; year: number; rounds: number; sized: number; p25: number | null; median: number | null; p75: number | null }[] };
  time_between: { all: { n: number; median_months: number | null }; by_sector: { sector: string; n: number; median_months: number | null }[]; by_country: { country: string; n: number; median_months: number | null }[] };
  instruments: { rows: { year: number; rounds: number; debt: number; grant: number; equity: number; unknown: number }[] };
  demand_supply: { rows: { sector: string; founders: number; investors: number; rounds: number }[] };
}
export interface PatternEnvelope<K extends PatternKey> { key: K; computed_at: string; result: Patterns[K] }

export interface MarketReport {
  month: string; period?: "month" | "quarter"; status: "draft" | "published"; rounds: number; usd: number; note: string | null; approved_at: string | null;
  body: {
    month: string; rounds: number; sized: number; usd: number;
    previous_month: { rounds: number; usd: number }; same_month_last_year: { rounds: number; usd: number };
    by_country: { country: string; rounds: number; usd: number }[]; by_sector: { sector: string; rounds: number; usd: number }[];
    by_stage: { stage: string; rounds: number }[]; largest: { company: string; slug: string; usd: number; stage: string | null }[];
    top_leads: (Ref & { rounds: number })[]; new_funds: (Ref & { fund: string; usd: number | null; url: string })[];
  };
}

const rpc = async <T,>(fn: string, args: Record<string, unknown> = {}): Promise<T> => {
  const { data, error } = await supabase.rpc(fn as never, args as never);
  if (error) throw new Error(error.message || "Something went wrong");
  return data as unknown as T;
};
export const patterns = {
  get: <K extends PatternKey>(key: K) => rpc<PatternEnvelope<K> | null>("market_pattern", { _key: key }),
  reports: () => rpc<MarketReport[]>("market_report_list"),
  draft: (month: string, period: "month" | "quarter" = "month") => rpc<MarketReport["body"]>("admin_draft_report", { _month: month, _period: period }),
  publish: (month: string, note: string, period: "month" | "quarter" = "month") =>
    rpc<null>("admin_publish_report", { _month: month, _note: note || null, _period: period }),
};

/** Under 10 the number is shown, but marked as too few to read much into. */
export const SMALL_N = 10;
export const fewNote = (n: number) => (n < SMALL_N ? `only ${n} on record — read with care` : null);

const pct = (a: number, n: number) => Math.round((a / n) * 100);

/** One plain sentence for the top of each pattern, from its own numbers; null when there is nothing to say. */
export function headline<K extends PatternKey>(key: K, r: Patterns[K]): string | null {
  switch (key) {
    case "lead_follower": {
      const x = (r as Patterns["lead_follower"]).rows[0];
      return x ? `When ${x.lead} leads, ${x.follower} has joined ${x.times} times — the most repeated pairing on record.` : null;
    }
    case "syndicates": {
      const x = (r as Patterns["syndicates"]).rows[0];
      return x ? `${x.members.map((m) => m.name).join(", ")} have been in ${x.rounds} rounds together.` : null;
    }
    case "graduation": {
      const a = (r as Patterns["graduation"]).all;
      if (!a?.n) return null;
      return `${a.graduated} of ${a.n} seed-stage companies (${pct(a.graduated, a.n)}%) went on to raise a Series A or later${a.median_months != null ? `, after a median of ${a.median_months} months` : ""}.`;
    }
    case "lead_market": {
      const x = (r as Patterns["lead_market"]).rows[0];
      return x && x.leads[0] ? `${x.leads[0].name} led ${x.leads[0].rounds} of ${x.rounds} ${x.stage} rounds in ${x.sector} in ${x.country} over the last five years.` : null;
    }
    case "local_foreign": {
      const rows = (r as Patterns["local_foreign"]).rows;
      const lo = rows.reduce((s, x) => s + x.local, 0), fo = rows.reduce((s, x) => s + x.foreign, 0);
      return lo + fo ? `${pct(lo, lo + fo)}% of led rounds (${lo} of ${lo + fo}) had a lead from the company's own country.` : null;
    }
    case "momentum": {
      const m = r as Patterns["momentum"];
      if (!m.speeding_up.length && !m.new_names.length) return null;
      return `${m.speeding_up.length} investors are joining rounds faster than their usual pace; ${m.new_names.length} new names appeared in the last 90 days.`;
    }
    case "fund_cycle": {
      const x = (r as Patterns["fund_cycle"]).rows[0];
      return x ? `${x.name} announced ${x.fund}${x.amount_usd ? ` (${usd(x.amount_usd)})` : ""} and has joined ${x.rounds_since} rounds since.` : null;
    }
    case "round_sizes": {
      const rows = (r as Patterns["round_sizes"]).rows.filter((x) => x.stage === "Seed" && x.median != null && x.sized >= SMALL_N);
      const x = rows[rows.length - 1];
      return x ? `The median Seed round in ${x.year} was ${usd(x.median)} (from ${x.sized} rounds with a known size).` : null;
    }
    case "time_between": {
      const a = (r as Patterns["time_between"]).all;
      return a?.n && a.median_months != null ? `From seed to Series A took a median of ${a.median_months} months (${a.n} companies).` : null;
    }
    case "instruments": {
      const rows = (r as Patterns["instruments"]).rows.filter((x) => x.rounds >= SMALL_N);
      const x = rows[rows.length - 1];
      return x ? `In ${x.year}, ${pct(x.debt, x.rounds)}% of rounds were debt and ${pct(x.grant, x.rounds)}% grants (${x.rounds} rounds).` : null;
    }
    case "demand_supply": {
      const x = [...(r as Patterns["demand_supply"]).rows].sort((a, b) => b.founders / Math.max(b.investors, 1) - a.founders / Math.max(a.investors, 1))[0];
      return x ? `${x.sector}: ${x.founders} founders here are raising, and ${x.investors} investors joined a round in it in the last 12 months.` : null;
    }
  }
  return null;
}

export const PATTERN_TITLE: Record<PatternKey, string> = {
  lead_follower: "When they lead, who follows",
  syndicates: "Investors who invest together",
  graduation: "From seed to Series A",
  lead_market: "Who leads Seed and Series A, by country and sector",
  local_foreign: "Local vs foreign leads",
  momentum: "Speeding up, going quiet, new names",
  fund_cycle: "New funds and what they did next",
  round_sizes: "Round sizes",
  time_between: "Time between rounds",
  instruments: "Debt and grants",
  demand_supply: "Founders raising vs investors active",
};
