// ── Investor and company insights from published rounds ──────────────────────
// Server-built (rebuild_investor_analytics, nightly) and read through checked RPCs:
// investor_insights(id) and company_round_history(id). Every number carries its n.
import { supabase } from "@/lib/supabase";

export interface PeerRef { id: string; slug: string; name: string }
export interface InvestorInsights {
  investor_id: string;
  is_vehicle_of: PeerRef | null;
  vehicles: PeerRef[];
  status: "active" | "slowing" | "dormant";
  rounds_90d: number; rounds_12m: number; last_round: string | null;
  per_year: { year: number; rounds: number; led: number; sized_n: number; median: number | null; min: number | null; max: number | null; local: number; foreign: number }[];
  round_size: { n: number; median: number | null; p25: number | null; p75: number | null } | null;
  co_investors: (PeerRef & { rounds: number; they_led: number; you_led: number; last_on: string | null })[];
  follows: (PeerRef & { times: number })[];
  followed_by: (PeerRef & { times: number })[];
  outcomes: { company_id: string; slug: string; name: string; first_on: string; stage: string | null; raised_again: boolean;
    months_after: number | null; next_stage: string | null; next_lead: string | null; came_back: boolean }[];
  follow_on: { n: number; raised: number } | null;
}
export interface RoundHistory {
  rounds: { deal_id: string; round_no: number; date: string | null; stage: string | null; amount_usd: number | null;
    months_since_prev: number | null; step_up: number | null; leads: PeerRef[]; others: PeerRef[]; returning: string[];
    sources: { url: string; site: string | null }[] }[];
  total_raised_usd: number | null; sized_rounds: number;
}

const rpc = async <T,>(fn: string, args: Record<string, unknown>): Promise<T> => {
  const { data, error } = await supabase.rpc(fn as never, args as never);
  if (error) throw new Error(error.message || "Something went wrong");
  return data as unknown as T;
};
export const insights = {
  investor: (id: string) => rpc<InvestorInsights>("investor_insights", { _investor: id }),
  company: (id: string) => rpc<RoundHistory>("company_round_history", { _company: id }),
};

export const STATUS_LABEL: Record<InvestorInsights["status"], { label: string; hint: string }> = {
  active: { label: "Active", hint: "Joined rounds in the last 90 days at or above half its yearly pace" },
  slowing: { label: "Slowing", hint: "Rounds in the last 12 months, but fewer lately" },
  dormant: { label: "No rounds in 12 months", hint: "No published round in the last 12 months" },
};

export function usd(n: number | null | undefined): string {
  if (n == null) return "undisclosed";
  if (n >= 1e9) return `$${(n / 1e9).toFixed(1).replace(/\.0$/, "")}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1e3) return `$${Math.round(n / 1e3)}K`;
  return `$${Math.round(n)}`;
}

/** "3 of 7 (43%)": always with n; nothing when n is 0. */
export function rate(part: number, n: number): string | null {
  if (!n) return null;
  return `${part} of ${n} (${Math.round((part / n) * 100)}%)`;
}
