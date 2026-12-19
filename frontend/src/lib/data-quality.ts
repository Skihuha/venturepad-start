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
// ── Recall test: rounds the trackers named publicly, checked against ours ──
export interface RecallInput { tracker: string; company: string; amount_usd?: string; stage?: string; lead?: string; date: string; url?: string }
export interface RecallMiss {
  id: string; tracker: string; company: string; amount_usd: number | null; stage: string | null; lead: string | null; date: string;
  url: string | null; found: boolean; amount_ok: boolean | null; lead_ok: boolean | null; deal_id: string | null; queued: boolean; read: string | null;
}
export interface RecallReport {
  by_year: { year: number; checks: number; found: number; amount_checked: number; amount_ok: number; lead_checked: number; lead_ok: number }[];
  by_tracker: { tracker: string; checks: number; found: number }[];
  last_28_days: { checks: number; found: number };
  misses: RecallMiss[];
}
/** The share of rounds the plan wants found before anything is sold. */
export const RECALL_TARGET = 0.8;

/**
 * Rows pasted from a spreadsheet: tracker, company, amount (USD), stage, lead, date, link
 * — tab or comma separated, one round a line; a header line is skipped. Amounts may carry
 * $ , M or K ("$2.5M"); dates are YYYY-MM-DD or YYYY-MM.
 */
export function parseRecallPaste(text: string, tracker: string): { rows: RecallInput[]; bad: number } {
  const rows: RecallInput[] = [];
  let bad = 0;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const cells = (line.includes("\t") ? line.split("\t") : line.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/)).map((c) => c.trim().replace(/^"|"$/g, ""));
    if (/^company$/i.test(cells[0]) || /^tracker$/i.test(cells[0])) continue;
    const [company, amount, stage, lead, date, url] = cells;
    const d = (date ?? "").trim();
    if (!company || company.length < 2 || !/^\d{4}-\d{2}(-\d{2})?$/.test(d)) { bad++; continue; }
    rows.push({ tracker, company, amount_usd: usdNumber(amount ?? "") ?? undefined, stage: stage || undefined, lead: lead || undefined, date: d,
      url: url && /^https?:\/\//.test(url) ? url : undefined });
  }
  return { rows, bad };
}

/** "$2.5M" → "2500000"; "750k" → "750000"; "1,200,000" → "1200000"; nothing usable → null. */
export function usdNumber(s: string): string | null {
  const m = s.replace(/[$,\s]|usd/gi, "").match(/^(\d+(?:\.\d+)?)([kmb])?$/i);
  if (!m) return null;
  const mult = { k: 1e3, m: 1e6, b: 1e9 }[(m[2] ?? "").toLowerCase() as "k" | "m" | "b"] ?? 1;
  return String(Math.round(Number(m[1]) * mult));
}

// ── Benchmarks: each tracker's number, its definition, and ours counted the same way ──
export type BenchmarkRule = "startups_raised" | "deals_100k" | "equity_debt" | "disclosed";
export interface Benchmark {
  year: number; source: string; url: string; definition: string | null; note: string | null;
  their_count: number | null; their_unit: "startups" | "deals"; their_usd: number | null;
  ours: { count: number; usd: number; unit: "startups" | "deals" } | null;
}
export interface BenchmarkInput {
  year: number; source: string; startups?: number | null; deals?: number | null; usd?: number | null; url: string; definition: string;
  rule?: BenchmarkRule | null; note?: string | null;
}
export const RULE_LABEL: Record<BenchmarkRule, string> = {
  startups_raised: "Startups that raised (no exits)",
  deals_100k: "Deals of $100K+ (incl. debt, grants, exits)",
  equity_debt: "Equity and debt rounds (no grants, no exits)",
  disclosed: "Rounds with a disclosed amount (no exits)",
};

// ── Is the Market product being used? (validation numbers) ──
export interface MarketValidation {
  searches: number; searchers: number; follows: number; exporters_28d: number; export_rows_28d: number;
  explorers_7d: number; explorers_28d: number; returning_28d: number; by_role_28d: Record<string, number>; events_28d: Record<string, number>;
  questions: { asked: number; answered: number; useful: number; would_pay_yes: number; would_pay_maybe: number };
  funds_contributing: number; funds_confirming: number;
  scope: { startup: number; exit: number; out_of_scope: number; unchecked: number };
}

export const CHECK_FIELDS = [
  { key: "company", label: "Company" }, { key: "amount", label: "Amount" }, { key: "round", label: "Round" },
  { key: "date", label: "Date" }, { key: "lead", label: "Lead" }, { key: "investors", label: "Investors" },
] as const;

/** The plan's targets (§4.4), as shares of all rounds. */
export const TARGETS: Record<string, number> = { with_lead: 0.7, with_amount: 0.85, with_sector: 1, with_country: 0.98 };

const fail = (e: { message?: string } | null) => { if (e) throw new Error(e.message || "Something went wrong"); };
/** A question someone asked about the market (answered by hand; Admin › Data quality). */
export interface AdminQuestion {
  id: string; question: string; why: string | null; filters: Record<string, unknown> | null; status: "open" | "answered" | "closed";
  answer: string | null; answer_link: string | null; answered_at: string | null; useful: boolean | null;
  would_pay: "no" | "maybe" | "yes" | null; feedback: string | null; created_at: string; name: string; roles: string;
}
export interface AdminQuestions {
  counts: { open: number; answered: number; useful: number; would_pay_yes: number; would_pay_maybe: number };
  rows: AdminQuestion[];
}

const rpc = async <T,>(fn: string, args?: Record<string, unknown>): Promise<T> => {
  const { data, error } = await supabase.rpc(fn as never, args as never);
  fail(error);
  return data as unknown as T;
};

export const dataQuality = {
  summary: () => rpc<DataQuality>("admin_data_quality"),
  review: async (offset = 0) => rpc<{ open: number; rows: ReviewRow[] }>("admin_deal_review", { _offset: offset }),
  decide: (id: string, decision: "kept" | "replaced" | "dismissed", value?: string) =>
    rpc<void>("admin_deal_review_decide", { _id: id, _decision: decision, _value: value ?? null }),
  recall: () => rpc<RecallReport>("admin_recall_report"),
  recallAdd: (rows: RecallInput[]) => rpc<{ added: number; skipped: number }>("admin_recall_add", { _rows: rows }),
  recallRemove: (id: string) => rpc<void>("admin_recall_remove", { _id: id }),
  readArticle: (url: string) => rpc<void>("admin_read_article", { _url: url }),
  benchmarks: (year?: number) => rpc<Benchmark[]>("market_benchmarks", { _year: year ?? null }),
  setBenchmark: (b: BenchmarkInput) => rpc<void>("admin_set_benchmark", {
    _year: b.year, _source: b.source, _startups: b.startups ?? null, _deals: b.deals ?? null, _usd: b.usd ?? null,
    _url: b.url, _definition: b.definition, _rule: b.rule ?? null, _note: b.note ?? null,
  }),
  validation: () => rpc<MarketValidation>("admin_market_validation"),
  questions: (status: "open" | "answered" | "closed" | "all" = "open", offset = 0) =>
    rpc<AdminQuestions>("admin_market_questions", { _status: status, _offset: offset }),
  answer: (id: string, answer: string, link?: string) => rpc<void>("admin_market_answer", { _id: id, _answer: answer, _link: link || null, _close: false }),
  closeQuestion: (id: string) => rpc<void>("admin_market_answer", { _id: id, _answer: null, _link: null, _close: true }),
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
