// ── Market › Deals: the explorer's data and the helpers its screens share ──────
// Filters live in the URL (shareable, survive a refresh). Every number comes from the
// server (market_explore, market_round, market_export…: supabase/migrations/
// 20261231290000_market_explorer.sql); this file only reads, formats and names them.
import { supabase } from "@/lib/supabase";

export type Exits = "include" | "exclude" | "only";
export interface Filters {
  q?: string; country?: string; sector?: string; stage?: string[]; instrument?: string;
  min_usd?: number; max_usd?: number; from?: string; to?: string; investor?: string; lead_only?: boolean;
  exits?: Exits; sort?: "date" | "amount";
}

export interface InvestorRef { name: string; slug: string; role: string; co_lead?: boolean }
export interface ExploreRow {
  id: string; company: string; company_slug: string; country: string | null; sectors: string[];
  stage: string | null; stage_estimated?: boolean; round_label: string | null; instrument: string | null;
  amount_usd: number | null; amount_original: number | null; currency: string | null;
  date_announced: string | null; date_precision: string; scope: "startup" | "exit";
  investors: InvestorRef[]; sources: number; confirmed: boolean;
}
/** A round's stage as people read it: stated, or marked as estimated from the round's size. */
export function stageText(r: { stage: string | null; stage_estimated?: boolean; round_label?: string | null }, short = false): string | null {
  if (r.stage) return r.stage_estimated ? `${r.stage}${short ? " (est.)" : ", estimated from size"}` : r.stage;
  return r.round_label ?? null;
}
export interface ExploreSummary {
  rounds: number; usd: number; sized: number; median_usd: number | null; companies: number;
  exits: number; exits_usd: number; first: string | null; last: string | null;
}
export interface ExploreResult {
  filters: Filters; summary: ExploreSummary; total: number; rows: ExploreRow[];
  top_leads: { id: string; slug: string; name: string; rounds: number }[];
  by_stage: { stage: string; rounds: number }[];
  by_year: { year: number; rounds: number; usd: number }[];
}
export interface RoundDetail {
  id: string; company: string; company_slug: string; website: string | null; country: string | null; sectors: string[];
  stage: string | null; stage_estimated?: boolean; round_label: string | null; instrument: string | null;
  amount_usd: number | null; amount_original: number | null; currency: string | null;
  date: string | null; date_precision: string; scope: "startup" | "exit"; scope_reason: string | null;
  investors: (InvestorRef & { quote: string | null; source_url: string | null; confirmed: boolean })[];
  facts: { field: string; value: string; quote: string | null; source_url: string }[];
  sources: { url: string; site: string | null; date: string | null }[];
  disagreements: { field: string; ours: string | null; other: string | null; source: string | null; reason: string }[];
  corrections: { note: string; date: string; source_url: string | null }[];
  company_rounds: number;
}
export interface FilterOptions {
  sectors: { value: string; rounds: number }[];
  countries: { value: string; name: string; rounds: number }[];
  stages: { value: string; rounds: number }[];
  instruments: { value: string; rounds: number }[];
  years: number[];
}
export interface MyAlert {
  id: string; kind: "sector" | "country" | "investor" | "company" | "search"; value: string; label: string;
  filters: Filters | null; frequency: "daily" | "weekly"; lead_only: boolean; last_sent_at: string | null;
}
export interface MarketQuestion {
  id: string; question: string; why: string | null; status: "open" | "answered" | "closed";
  answer: string | null; answer_link: string | null; answered_at: string | null;
  useful: boolean | null; would_pay: "no" | "maybe" | "yes" | null; created_at: string;
}
export interface SharedRound { id: string; company: string; company_slug: string; date: string; stage: string | null; amount_usd: number | null; a_role: string; b_role: string }

export const REGIONS: { value: string; label: string }[] = [
  { value: "EAST_AFRICA", label: "East Africa" }, { value: "WEST_AFRICA", label: "West Africa" },
  { value: "NORTH_AFRICA", label: "North Africa" }, { value: "SOUTHERN_AFRICA", label: "Southern Africa" },
  { value: "CENTRAL_AFRICA", label: "Central Africa" },
];

// ── URL <-> filters ──────────────────────────────────────────────────────────
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const num = (v: string | null) => (v && /^\d+(\.\d+)?$/.test(v) ? Number(v) : undefined);

export function filtersFromParams(p: URLSearchParams): Filters {
  const f: Filters = {};
  const str = (k: string, max = 100) => { const v = p.get(k)?.trim(); return v && v.length <= max ? v : undefined; };
  f.q = str("q"); f.country = str("country", 20); f.sector = str("sector", 60); f.instrument = str("instrument", 40); f.investor = str("investor", 120);
  const stage = p.get("stage");
  if (stage) f.stage = stage.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 12);
  f.min_usd = num(p.get("min")); f.max_usd = num(p.get("max"));
  const from = p.get("from"), to = p.get("to");
  if (from && DAY.test(from)) f.from = from;
  if (to && DAY.test(to)) f.to = to;
  if (p.get("lead") === "1") f.lead_only = true;
  const ex = p.get("exits");
  if (ex === "exclude" || ex === "only") f.exits = ex;
  if (p.get("sort") === "amount") f.sort = "amount";
  return clean(f);
}

/** Writes filters into the page's params, keeping the others (tab, round…). */
export function paramsWithFilters(p: URLSearchParams, f: Filters): URLSearchParams {
  const n = new URLSearchParams(p);
  for (const k of ["q", "country", "sector", "stage", "instrument", "min", "max", "from", "to", "investor", "lead", "exits", "sort"]) n.delete(k);
  const set = (k: string, v: string | undefined) => { if (v) n.set(k, v); };
  set("q", f.q); set("country", f.country); set("sector", f.sector); set("instrument", f.instrument); set("investor", f.investor);
  if (f.stage?.length) n.set("stage", f.stage.join(","));
  if (f.min_usd != null) n.set("min", String(f.min_usd));
  if (f.max_usd != null) n.set("max", String(f.max_usd));
  set("from", f.from); set("to", f.to);
  if (f.lead_only) n.set("lead", "1");
  if (f.exits && f.exits !== "include") n.set("exits", f.exits);
  if (f.sort === "amount") n.set("sort", "amount");
  return n;
}

/** Drops empty values so two equal searches look equal. */
export function clean(f: Filters): Filters {
  const o: Filters = {};
  for (const [k, v] of Object.entries(f) as [keyof Filters, unknown][]) {
    if (v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length)) continue;
    if (k === "exits" && v === "include") continue;
    if (k === "sort" && v === "date") continue;
    if (k === "lead_only" && v !== true) continue;
    (o as Record<string, unknown>)[k] = v;
  }
  return o;
}

/** How many filters are set (the phone's "Filters (3)" button). Sorting isn't a filter. */
export const filterCount = (f: Filters) => Object.keys(clean(f)).filter((k) => k !== "sort").length;

// ── Words ────────────────────────────────────────────────────────────────────
export function usd(n: number | null | undefined): string {
  if (n == null) return "Undisclosed";
  if (n >= 1e9) return `$${(n / 1e9).toFixed(1).replace(/\.0$/, "")}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1e3) return `$${Math.round(n / 1e3)}K`;
  return `$${Math.round(n)}`;
}

/** "KES 120M" — the amount as the article wrote it, when it wasn't dollars. */
export function asWritten(amount: number | null, currency: string | null): string | null {
  if (amount == null || !currency || currency === "USD") return null;
  const n = amount >= 1e9 ? `${(amount / 1e9).toFixed(1).replace(/\.0$/, "")}B` : amount >= 1e6 ? `${(amount / 1e6).toFixed(1).replace(/\.0$/, "")}M`
    : amount >= 1e3 ? `${Math.round(amount / 1e3)}K` : String(Math.round(amount));
  return `${currency} ${n}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "14 Jul 2026"; "2026" when only the year is known. */
export function roundDate(d: string | null, precision = "day"): string {
  if (!d || !DAY.test(d)) return "Date unknown";
  const [y, m, day] = d.split("-").map(Number);
  if (precision === "year") return String(y);
  if (precision === "month" || precision === "quarter") return `${MONTHS[m - 1]} ${y}`;
  return `${day} ${MONTHS[m - 1]} ${y}`;
}

export const leads = (r: { investors: InvestorRef[] }) => r.investors.filter((i) => i.role === "lead");
export const others = (r: { investors: InvestorRef[] }) => r.investors.filter((i) => i.role !== "lead");

export const ROLE_LABEL: Record<string, string> = {
  lead: "Led", participant: "Joined", follow_on: "Came back", debt_provider: "Lender", grant_maker: "Grant", unknown: "Role not stated",
};

/** "Fintech · Kenya · Seed, Series A · 2025 · led by X": a saved search's default name. */
export function describe(f: Filters, names: { countries?: Map<string, string>; investor?: string | null } = {}): string {
  const parts: string[] = [];
  if (f.q) parts.push(`"${f.q}"`);
  if (f.sector) parts.push(f.sector);
  if (f.country) parts.push(REGIONS.find((r) => r.value === f.country)?.label ?? names.countries?.get(f.country) ?? f.country);
  if (f.stage?.length) parts.push(f.stage.join(", "));
  if (f.instrument) parts.push(f.instrument);
  if (f.min_usd != null || f.max_usd != null) parts.push(`${f.min_usd != null ? usd(f.min_usd) : "$0"}–${f.max_usd != null ? usd(f.max_usd) : "any"}`);
  if (f.from || f.to) {
    const y1 = f.from?.slice(0, 4), y2 = f.to?.slice(0, 4);
    parts.push(y1 && y2 ? (y1 === y2 ? y1 : `${y1}–${y2}`) : y1 ? `from ${y1}` : `to ${y2}`);
  }
  if (f.investor) parts.push(`${f.lead_only ? "led by" : "with"} ${names.investor ?? f.investor}`);
  else if (f.lead_only) parts.push("lead named");
  if (f.exits === "only") parts.push("exits only");
  return parts.join(" · ") || "All rounds";
}

/** "123 startup rounds, $1.2B disclosed in 98 of them" + the exits apart. */
export function summaryLine(s: ExploreSummary, exits: Exits = "include"): string {
  if (exits === "only") return `${s.exits.toLocaleString()} ${s.exits === 1 ? "exit" : "exits"}${s.exits_usd ? `, ${usd(s.exits_usd)} disclosed` : ""}`;
  const main = `${s.rounds.toLocaleString()} startup ${s.rounds === 1 ? "round" : "rounds"}`;
  const money = s.sized ? `, ${usd(s.usd)} disclosed in ${s.sized.toLocaleString()} of them` : "";
  return main + money;
}

/** Years before this have thin coverage while the archive reader catches up. */
export const COVERAGE_FROM = 2022;

/** A plain line about how complete a year is, from the trackers' numbers ("about 1 in 5"). */
export function coverageLine(year: number, ours: number | null, theirs: number | null, source: string): string | null {
  if (!ours || !theirs) return null;
  const r = ours / theirs;
  if (r >= 0.8) return `For ${year} we have ${ours.toLocaleString()} of the ${theirs.toLocaleString()} that ${source} counts.`;
  const oneIn = Math.max(2, Math.round(1 / Math.max(r, 0.01)));
  return `For ${year} we have about 1 in ${oneIn} of the rounds ${source} counts (${ours.toLocaleString()} of ${theirs.toLocaleString()}). We are still adding.`;
}

// ── CSV ──────────────────────────────────────────────────────────────────────
/** A cell safe for spreadsheets (formulas defused, quotes doubled). */
export function csvCell(v: unknown): string {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export function toCsv(rows: Record<string, unknown>[]): string {
  if (!rows.length) return "";
  const cols = Object.keys(rows[0]);
  return [cols.join(","), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(","))].join("\n");
}

// ── Server ───────────────────────────────────────────────────────────────────
const rpc = async <T,>(fn: string, args?: Record<string, unknown>): Promise<T> => {
  const { data, error } = await supabase.rpc(fn as never, args as never);
  if (error) throw new Error(error.message || "Something went wrong");
  return data as unknown as T;
};

export const explorer = {
  explore: (f: Filters, offset = 0) => rpc<ExploreResult>("market_explore", { _filters: clean(f), _offset: offset }),
  round: (id: string) => rpc<RoundDetail>("market_round", { _deal: id }),
  options: () => rpc<FilterOptions>("market_filter_options"),
  investors: (q: string) => rpc<{ id: string; slug: string; name: string; rounds: number }[]>("market_investor_search", { _q: q }),
  export: (f: Filters) => rpc<{ rows: Record<string, unknown>[]; count: number; left: number; limit: number }>("market_export", { _filters: clean(f), _max: 5000 }),
  saveSearch: (f: Filters, label: string, frequency: "daily" | "weekly") =>
    rpc<string>("market_search_save", { _filters: clean(f), _label: label, _frequency: frequency }),
  myAlerts: () => rpc<{ limit: number; rows: MyAlert[] }>("market_my_alerts"),
  removeAlert: async (id: string) => {
    const { error } = await supabase.from("data_alerts" as never).delete().eq("id", id);
    if (error) throw new Error(error.message);
  },
  ask: (question: string, why: string, f: Filters) => rpc<string>("market_question_ask", { _question: question, _why: why || null, _filters: clean(f) }),
  myQuestions: async (): Promise<MarketQuestion[]> => {
    const { data, error } = await supabase.from("market_questions" as never)
      .select("id, question, why, status, answer, answer_link, answered_at, useful, would_pay, created_at")
      .order("created_at", { ascending: false }).limit(20);
    if (error) throw new Error(error.message);
    return (data ?? []) as unknown as MarketQuestion[];
  },
  feedback: (id: string, useful: boolean, would_pay: "no" | "maybe" | "yes" | null, feedback: string) =>
    rpc<void>("market_question_feedback", { _id: id, _useful: useful, _would_pay: would_pay, _feedback: feedback || null }),
  sharedRounds: (a: string, b: string) => rpc<SharedRound[]>("investor_shared_rounds", { _a: a, _b: b }),
  benchmarks: (year?: number) => rpc<{
    year: number; source: string; url: string; definition: string | null; note: string | null;
    their_count: number | null; their_unit: string; their_usd: number | null; ours: { count: number; usd: number; unit: string } | null;
  }[]>("market_benchmarks", { _year: year ?? null }),
};
