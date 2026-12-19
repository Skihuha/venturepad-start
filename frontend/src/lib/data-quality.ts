// ── Admin › Data quality: is the deal data good enough to sell? ──────────────
// Coverage of each field, startups funded per year next to Disrupt Africa's published
// count, freshness, re-reading progress, the review queue (articles that disagree) and a
// person's accuracy checks. All numbers come from the server (admin_data_quality);
// see supabase/migrations/20261231210000_data_quality.sql.
import { supabase } from "@/lib/supabase";

export interface YearRow { year: number; rounds: number; startups: number; benchmark: number | null; benchmark_source: string | null; benchmark_url: string | null }
export interface DataQuality {
  rounds: number; with_lead: number; with_investor: number; with_amount: number; with_stage: number; with_instrument: number;
  with_sector: number; with_country: number; read_v2: number; hours_to_data: number | null; unknown_roles: number;
  review_open: number; investors_untyped: number; per_year: YearRow[];
  accuracy: Record<string, { checked: number; correct: number }>;
}
export interface ReviewRow {
  id: string; deal_id: string; field: string; current_value: string | null; other_value: string | null; other_source: string | null;
  reason: string; created_at: string; company: string; source_url: string | null; date_announced: string | null;
}
export interface SampleRound {
  id: string; company: string; amount_usd: number | null; amount_original: number | null; currency: string | null;
  stage: string | null; date_announced: string | null; source_url: string;
  investors: { name: string; role: string; shared_lead: boolean }[];
}
export const CHECK_FIELDS = [
  { key: "company", label: "Company" }, { key: "amount", label: "Amount" }, { key: "round", label: "Round" },
  { key: "date", label: "Date" }, { key: "lead", label: "Lead" }, { key: "investors", label: "Investors" },
] as const;

/** The plan's targets (§4.4), as shares of all rounds. */
export const TARGETS: Record<string, number> = { with_lead: 0.7, with_amount: 0.85, with_sector: 1, with_country: 0.98 };

const fail = (e: { message?: string } | null) => { if (e) throw new Error(e.message || "Something went wrong"); };
const rpc = async <T,>(fn: string, args?: Record<string, unknown>): Promise<T> => {
  const { data, error } = await supabase.rpc(fn as never, args as never);
  fail(error);
  return data as unknown as T;
};

export const dataQuality = {
  summary: () => rpc<DataQuality>("admin_data_quality"),
  review: async (offset = 0) => rpc<{ open: number; rows: ReviewRow[] }>("admin_deal_review", { _offset: offset }),
  decide: (id: string, decision: "kept" | "replaced" | "dismissed") => rpc<void>("admin_deal_review_decide", { _id: id, _decision: decision }),
  sample: (n = 5) => rpc<SampleRound[]>("admin_accuracy_sample", { _n: n }),
  mark: (deal: string, results: Record<string, boolean>, note?: string) =>
    rpc<number>("admin_accuracy_mark", { _deal: deal, _results: results, _note: note ?? null }),
};

/** "62%" of a whole; "–" when there is nothing to divide. */
export const pct = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : "–");

/** How far a year is from its published count: share of the benchmark we have (capped at 100). */
export function yearCoverage(r: YearRow): number | null {
  if (!r.benchmark) return null;
  return Math.min(100, Math.round((r.startups / r.benchmark) * 100));
}
