// ── Investor Agent client (Supabase Edge Function `investor-agent`) ──────────
import { supabase } from "@/lib/supabase";
import { functionRegionHeaders } from "@/lib/backend-config";

export type AgentStage = "pre_seed" | "seed" | "series_a" | "growth";
export type InvestorKind = "vc" | "angels" | "accelerator" | "impact" | "debt";

export interface Criteria {
  sector: string; stage: AgentStage; country: string; raise_usd: number | null; kinds: InvestorKind[]; count: 5 | 10;
}
export interface Person { name: string; role: string; linkedin: string | null; source: string }
export interface AgentResult {
  id: string; slug: string; name: string; type: string; website: string | null; application_url: string | null;
  hq: string | null; countries: string[]; sectors: string[]; stages: string[]; ticket: string | null;
  score: number; strength: "strong" | "good" | "possible"; reasons: string[];
  portfolio: { id: string; name: string; website: string | null; country: string | null; sectors: string[]; relevant: boolean }[];
  deals: { company: string; stage: string | null; amount: string | null; date: string | null; source: string | null }[];
  contacts: { name: string; title: string | null; email: string | null; source: string | null }[];
  people: Person[]; founders: { company: string; people: Person[] }[]; enriched: boolean;
  /** the website or the AI couldn't be reached just now: nothing was saved, try again */
  retry?: boolean;
}
export interface AgentRun { id: string; created_at: string; criteria: Criteria; results: AgentResult[]; delivered: number; asked?: number; short?: boolean }
export interface RunSummary { id: string; criteria: Criteria; charged: number; created_at: string; names: string[] }
export interface Preview { total: number; strong: number; good: number; possible: number; already_given: number }

export type AgentErrorCode = "auth_required" | "insufficient_credits" | "no_match" | "bad_criteria" | "unavailable";
export class AgentError extends Error { constructor(message: string, public code: AgentErrorCode) { super(message); } }

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("investor-agent", { headers: functionRegionHeaders(), body });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    let detail = "", code = "";
    try { const b = ctx ? await ctx.clone().json() : null; detail = b?.error || ""; code = b?.code || ""; } catch { /* not JSON */ }
    const status = ctx?.status ?? 0;
    const known: AgentErrorCode[] = ["auth_required", "insufficient_credits", "no_match", "bad_criteria"];
    const c = known.includes(code as AgentErrorCode) ? code as AgentErrorCode
      : status === 401 ? "auth_required" : status === 402 ? "insufficient_credits" : "unavailable";
    throw new AgentError(detail || "Couldn't reach the Investor Agent. Try again in a moment. You have not been charged.", c);
  }
  return data as T;
}

export const investorAgent = {
  preview: (criteria: Criteria) => call<Preview>({ action: "preview", criteria }),
  find: (criteria: Criteria) => call<AgentRun>({ action: "find", criteria }),
  enrich: (run_id: string, investor_id: string) => call<AgentResult>({ action: "enrich", run_id, investor_id }),
  list: () => call<{ runs: RunSummary[] }>({ action: "list" }).then((r) => r.runs),
  get: (id: string) => call<AgentRun>({ action: "get", id }),
};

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
const cell = (v: unknown) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export function resultsCsv(rs: AgentResult[]): string {
  const head = ["Investor", "Type", "Fit", "Why they fit", "Ticket", "Website", "Apply", "Key people", "Contacts (email)", "Relevant portfolio", "Portfolio founders"];
  const rows = rs.map((r) => [
    r.name, r.type, `${r.strength} (${r.score})`, r.reasons.join("; "), r.ticket ?? "", r.website ?? "", r.application_url ?? "",
    r.people.map((p) => `${p.name}${p.role ? ` (${p.role})` : ""}${p.linkedin ? ` ${p.linkedin}` : ""}`).join("; "),
    r.contacts.map((c) => `${c.name}${c.title ? ` (${c.title})` : ""}${c.email ? ` <${c.email}>` : ""}`).join("; "),
    r.portfolio.filter((p) => p.relevant).map((p) => p.name).join("; "),
    r.founders.map((f) => `${f.company}: ${f.people.map((p) => p.name).join(", ")}`).join("; "),
  ]);
  return [head, ...rows].map((r) => r.map(cell).join(",")).join("\n");
}
