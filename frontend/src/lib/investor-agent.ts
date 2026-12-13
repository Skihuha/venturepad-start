// ── Investor Match client (Supabase Edge Function `investor-agent`) ──────────
import { supabase } from "@/lib/supabase";
import { functionRegionHeaders } from "@/lib/backend-config";

export type AgentStage = "pre_seed" | "seed" | "series_a" | "growth";
export type InvestorKind = "vc" | "angels" | "accelerator" | "impact" | "debt";

export interface Criteria {
  sector: string; stage: AgentStage; country: string; raise_usd: number | null; kinds: InvestorKind[]; count: 5 | 10;
  /** false = less obvious first (at most one well-known name). */
  include_known?: boolean;
  /** How far back a round counts as recent: 2, 3 (default) or 5 years. */
  years?: number;
}
/** A company like the founder's that this investor backed (a round on record, or their portfolio page). */
export interface Peer { name: string; country: string | null; date: string | null; lead: boolean; source: string | null; near: boolean }
/** One company in the founder's sector (or next to it) that raised lately, and who backed it. */
export interface SectorMapRow {
  company: string; country: string | null; near: boolean; local: boolean; date: string | null; round: string | null;
  amount: string | null; source: string | null;
  /** Empty in the free preview; in_list = in one of your lists. */
  investors: { id: string; name: string; lead: boolean; in_list?: boolean }[];
  investor_count: number;
}
export const YEARS = [2, 3, 5] as const;
export interface Person { name: string; role: string; linkedin: string | null; source: string }
export interface SiteFacts {
  quotes: { text: string; source: string }[]; emails: string[]; apply_url: string | null;
  ticket_min_usd: number | null; ticket_max_usd: number | null; stages: string[]; sources: string[];
}
export interface Depth {
  portfolio_total: number; sector_count: number; africa_count: number; deals_total: number; leads: number;
  typical_round: string | null; last_deal: string | null; coinvestors: string[]; founders_here: number;
  well_known: boolean; specialist: boolean; confirmed: boolean;
}
export interface AgentResult {
  id: string; slug: string; name: string; type: string; website: string | null; application_url: string | null;
  hq: string | null; countries: string[]; sectors: string[]; stages: string[]; ticket: string | null;
  score: number; strength: "strong" | "good" | "possible"; reasons: string[];
  /** 1 backed companies like yours lately, 2 backed them before, 3 sectors next to yours, 4 only says so. */
  tier?: 1 | 2 | 3 | 4;
  /** The companies like yours (or next to yours) they backed. */
  peers?: Peer[];
  /** What they have actually done (older lists have only `reasons`). */
  evidence?: string[];
  /** What their profile says. */
  stated?: string[];
  /** A "worth a try" fit given free. */
  free?: boolean;
  depth?: Depth;
  facts?: SiteFacts | null;
  portfolio: { id: string; name: string; website: string | null; country: string | null; sectors: string[]; relevant: boolean }[];
  deals: { company: string; stage: string | null; amount: string | null; date: string | null; source: string | null }[];
  contacts: { name: string; title: string | null; email: string | null; source: string | null }[];
  people: Person[]; founders: { company: string; people: Person[] }[]; enriched: boolean;
  /** the website or the AI couldn't be reached just now: nothing was saved, try again */
  retry?: boolean;
  /** true = a plain AI chatbot asked the same question named them too; false = it didn't; null/absent = not checked. */
  chatbot?: boolean | null;
  /** The fund's people we can show (with the pages that prove it), and the one to email first. */
  team?: TeamPerson[];
  who?: WhoToEmail | null;
  /** New funds or closes in the last two years: money to deploy now. */
  fund_news?: { title: string; amount: string | null; date: string | null; url: string }[];
  /** Pooled and anonymous; only when 5+ founders on VenturePrep contacted them. */
  outcomes?: { founders: number; replied: number; meetings: number; median_days: number | null } | null;
}
export type Level = "analyst" | "associate" | "principal" | "venture_partner" | "partner" | "leader" | "scout" | "other";
export interface TeamEvidence { kind: "deal_quote" | "team_page" | "listing" | "board" | "event"; url: string; quote?: string; date?: string; company?: string }
export interface TeamPerson {
  name: string; title: string | null; level: Level; email: string | null; linkedin: string | null;
  sectors: string[]; countries: string[]; evidence: TeamEvidence[]; last_seen: string | null;
}
export interface WhoToEmail { name: string; title: string | null; level: Level; email: string | null; linkedin: string | null; why: string; source: string | null }
export const LEVEL_LABEL: Record<Level, string> = {
  analyst: "Analyst", associate: "Associate", principal: "Principal / investment manager", venture_partner: "Venture partner",
  partner: "Partner", leader: "Managing partner / founder", scout: "Scout", other: "Team",
};
export interface AgentRun {
  id: string; created_at: string; criteria: Criteria; results: AgentResult[]; delivered: number; asked?: number; short?: boolean; free?: number;
  /** The chatbot check ran for this list. */
  chatbot_checked?: boolean;
  /** Companies like yours that raised lately, and every investor in those rounds. */
  sector_map?: SectorMapRow[];
}
export interface RunSummary { id: string; criteria: Criteria; charged: number; created_at: string; names: string[] }
export interface Preview {
  total: number; strong: number; good: number; possible: number; already_given: number;
  /** Strong + good fits (each uses a profile), capped at the count asked for. */
  paid?: number;
  /** "Worth a try" fits given free on top. */
  free?: number;
  well_known_left_out?: string[];
  warnings?: string[];
  /** Companies like yours that raised lately (no investor names before the list). */
  sector_map?: SectorMapRow[];
  /** Investors who backed companies like yours. */
  backers?: number;
}
export interface Drafts { subject: string; email: string; intro_ask: string | null; linkedin: string }
export interface Prep { questions: string[]; angle: string; avoid: string; gaps: string[]; warnings: string[] }
export type Outcome = "contacted" | "replied" | "meeting" | "passed" | "wrong_data";
export interface AgentNote { investor_id: string; status: Outcome | null; note: string | null; drafts: Drafts | null; prep: Prep | null; practise_at: string | null }

export type AgentErrorCode = "auth_required" | "insufficient_credits" | "no_match" | "bad_criteria" | "limit" | "unavailable";
export class AgentError extends Error { constructor(message: string, public code: AgentErrorCode) { super(message); } }

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("investor-agent", { headers: functionRegionHeaders(), body });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    let detail = "", code = "";
    try { const b = ctx ? await ctx.clone().json() : null; detail = b?.error || ""; code = b?.code || ""; } catch { /* not JSON */ }
    const status = ctx?.status ?? 0;
    const known: AgentErrorCode[] = ["auth_required", "insufficient_credits", "no_match", "bad_criteria", "limit"];
    const c = known.includes(code as AgentErrorCode) ? code as AgentErrorCode
      : status === 401 ? "auth_required" : status === 402 ? "insufficient_credits" : "unavailable";
    throw new AgentError(detail || "Couldn't reach the Investor Match. Try again in a moment. You have not been charged.", c);
  }
  return data as T;
}

export const investorAgent = {
  preview: (criteria: Criteria) => call<Preview>({ action: "preview", criteria }),
  find: (criteria: Criteria) => call<AgentRun>({ action: "find", criteria }),
  enrich: (run_id: string, investor_id: string) => call<AgentResult>({ action: "enrich", run_id, investor_id }),
  list: () => call<{ runs: RunSummary[] }>({ action: "list" }).then((r) => r.runs),
  get: (id: string) => call<AgentRun>({ action: "get", id }),
  notes: (run_id: string) => call<{ notes: AgentNote[] }>({ action: "notes", run_id }).then((r) => r.notes),
  draft: (run_id: string, investor_id: string) => call<{ drafts: Drafts }>({ action: "draft", run_id, investor_id }).then((r) => r.drafts),
  prep: (run_id: string, investor_id: string) => call<{ prep: Prep }>({ action: "prep", run_id, investor_id }).then((r) => r.prep),
  practise: (investor_id: string) => call<{ ok: true }>({ action: "practise", investor_id }),
  outcome: (run_id: string, investor_id: string, status: Outcome | null) =>
    call<{ ok: true; tracker: boolean }>({ action: "outcome", run_id, investor_id, status }),
  /** Admins only: read a batch of investor sites now (also runs nightly). */
  dataDrive: (limit = 20) => call<{ queued: number; read: number; filled: number; failed: number; seconds: number }>({ action: "data_drive", limit }),
};

export const OUTCOMES: { value: Outcome; label: string }[] = [
  { value: "contacted", label: "Contacted" },
  { value: "replied", label: "Replied" },
  { value: "meeting", label: "Meeting" },
  { value: "passed", label: "Passed" },
  { value: "wrong_data", label: "Info is wrong" },
];

// ── Choices ───────────────────────────────────────────────────────────────
export const STAGES: { value: AgentStage; label: string; hint: string }[] = [
  { value: "pre_seed", label: "Pre-seed", hint: "Idea / MVP, first cheque" },
  { value: "seed", label: "Seed", hint: "Early traction" },
  { value: "series_a", label: "Series A", hint: "Proven growth" },
  { value: "growth", label: "Series B+", hint: "Scaling" },
];
export const KINDS: { value: InvestorKind; label: string }[] = [
  { value: "vc", label: "VC funds" },
  { value: "angels", label: "Angels & networks" },
  { value: "accelerator", label: "Accelerators" },
  { value: "impact", label: "Impact & DFIs" },
  { value: "debt", label: "Debt / loans" },
];
export const SECTORS = ["Fintech", "Healthtech", "Edtech", "Agritech", "Logistics", "E-commerce", "Climate & energy", "SaaS", "AI & data",
  "Proptech", "Media & creative", "Mobility", "HR & work", "Insurtech", "Hardware & IoT", "Legal & govtech"];
export const COUNTRIES: [string, string][] = [
  ["KE", "Kenya"], ["NG", "Nigeria"], ["ZA", "South Africa"], ["EG", "Egypt"], ["GH", "Ghana"], ["RW", "Rwanda"], ["UG", "Uganda"],
  ["TZ", "Tanzania"], ["ET", "Ethiopia"], ["SN", "Senegal"], ["CI", "Côte d'Ivoire"], ["MA", "Morocco"], ["TN", "Tunisia"],
  ["CM", "Cameroon"], ["ZM", "Zambia"], ["ZW", "Zimbabwe"], ["BW", "Botswana"], ["NA", "Namibia"], ["MZ", "Mozambique"],
  ["MW", "Malawi"], ["MU", "Mauritius"], ["BJ", "Benin"], ["TG", "Togo"], ["SL", "Sierra Leone"], ["DZ", "Algeria"], ["CD", "DR Congo"],
];
export const countryName = (c: string) => COUNTRIES.find(([k]) => k === c)?.[1] ?? (c || "anywhere in Africa");

/** Founder's stage from sign-up ("idea", "mvp", "Seed", "series_a"…). Mirrors the server. */
export function toStage(raw: string | null | undefined): AgentStage {
  const s = String(raw ?? "").toLowerCase();
  if (/series[ _-]?[bcd]|growth|scale/.test(s)) return "growth";
  if (/series[ _-]?a/.test(s)) return "series_a";
  if (/pre[ _-]?seed|idea|mvp|concept|prototype/.test(s)) return "pre_seed";
  return "seed";
}
export function toCountry(raw: string | null | undefined): string {
  const s = String(raw ?? "").trim();
  if (/^[A-Za-z]{2}$/.test(s)) return COUNTRIES.some(([k]) => k === s.toUpperCase()) ? s.toUpperCase() : "";
  const hit = COUNTRIES.find(([, n]) => n.toLowerCase() === s.toLowerCase() || (s.toLowerCase() === "ivory coast" && n.startsWith("Côte")));
  return hit?.[0] ?? "";
}
/** "500k", "$1.2M", "1,000,000" → number. */
export function parseUsd(raw: string): number | null {
  const m = raw.replace(/[, $]|usd/gi, "").match(/^(\d+(?:\.\d+)?)([km]?)$/i);
  if (!m) return null;
  const n = Number(m[1]) * (m[2].toLowerCase() === "m" ? 1e6 : m[2].toLowerCase() === "k" ? 1e3 : 1);
  return n > 0 ? n : null;
}
/** "500k", "KSh 2.5M", "65,000,000" in KES or USD → US dollars (KES uses the admin's rate). */
export function parseMoney(raw: string, currency: "USD" | "KES", kesPerUsd: number): number | null {
  const m = raw.replace(/[, $]|usd|kes|ksh|sh/gi, "").match(/^(\d+(?:\.\d+)?)([km]?)$/i);
  if (!m) return null;
  const n = Number(m[1]) * (m[2].toLowerCase() === "m" ? 1e6 : m[2].toLowerCase() === "k" ? 1e3 : 1);
  if (!(n > 0)) return null;
  return currency === "KES" ? Math.round(n / kesPerUsd) : n;
}
export const fmtKes = (n: number) => n >= 1e6 ? `KSh ${+(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `KSh ${Math.round(n / 1e3)}k` : `KSh ${Math.round(n)}`;
export const fmtUsd = (n: number) => n >= 1e6 ? `$${+(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${Math.round(n / 1e3)}k` : `$${n}`;

export const linkedinSearch = (name: string, org: string) =>
  `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(`${name} ${org}`.trim())}`;

/** Funding target text from sign-up ("$500k", "1M", "250,000") → USD. */
export function raiseFromProfile(target_raise_usd: unknown, funding_target: unknown): number | null {
  const n = Number(target_raise_usd);
  if (Number.isFinite(n) && n > 0) return n;
  return typeof funding_target === "string" ? parseUsd(funding_target) : null;
}

// ── Export ────────────────────────────────────────────────────────────────
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Apr 2025" from "2025-04-21". */
export const monthYearOf = (d: string | null | undefined) => {
  const m = /^(\d{4})-(\d{2})/.exec(d ?? "");
  return m ? `${MONTHS[Number(m[2]) - 1]} ${m[1]}` : null;
};
/** "Lori Systems (Kenya, Apr 2025, led the round)". */
export function peerText(p: Pick<Peer, "name" | "country" | "date" | "lead">): string {
  const bits = [p.country ? countryName(p.country) : null, monthYearOf(p.date), p.lead ? "led the round" : null].filter(Boolean);
  return bits.length ? `${p.name} (${bits.join(", ")})` : p.name;
}

const cell = (v: unknown) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export function resultsCsv(rs: AgentResult[]): string {
  const head = ["Investor", "Type", "Fit", "Why they fit", "What they say", "In their own words", "Ticket", "Website", "Apply", "Email first", "Why them", "Not in a chatbot's answer", "Companies like yours they backed", "Key people", "Contacts (email)", "Public emails", "Relevant portfolio", "Portfolio founders"];
  const rows = rs.map((r) => [
    r.name, r.type, `${r.strength}${r.free ? " (free)" : ""}`, (r.evidence ?? r.reasons).join("; "), (r.stated ?? []).join("; "),
    (r.facts?.quotes ?? []).map((q) => `"${q.text}"`).join(" "), r.ticket ?? "", r.website ?? "", r.application_url ?? r.facts?.apply_url ?? "",
    r.who ? `${r.who.name}${r.who.title ? ` (${r.who.title})` : ""}${r.who.email ? ` <${r.who.email}>` : ""}` : "", r.who?.why ?? "",
    r.chatbot === false ? "yes" : r.chatbot === true ? "no" : "",
    (r.peers ?? []).map((p) => `${peerText(p)}${p.near ? " [nearby sector]" : ""}`).join("; "),
    r.people.map((p) => `${p.name}${p.role ? ` (${p.role})` : ""}${p.linkedin ? ` ${p.linkedin}` : ""}`).join("; "),
    r.contacts.map((c) => `${c.name}${c.title ? ` (${c.title})` : ""}${c.email ? ` <${c.email}>` : ""}`).join("; "),
    (r.facts?.emails ?? []).join("; "),
    r.portfolio.filter((p) => p.relevant).map((p) => p.name).join("; "),
    r.founders.map((f) => `${f.company}: ${f.people.map((p) => p.name).join(", ")}`).join("; "),
  ]);
  return [head, ...rows].map((r) => r.map(cell).join(",")).join("\n");
}
