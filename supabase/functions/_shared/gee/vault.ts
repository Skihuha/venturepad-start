// ── MyGee: Founder Vault retrieval with provenance ────────────────────────────
// Facts come from three places, all owned by the same founder:
//   vault_identity.profile / .dna   (the Vault's "Startup identity" form)
//   founder_profiles                (sign-up and settings)
//   gee_facts                       (the fact ledger: dated, sourced, maybe verified)
// Every fact keeps where it came from. Two different values for one key are a
// conflict and are shown to the founder; MyGee never picks one silently.

export type Verification = "verified" | "unverified" | "ai_extracted";
export interface Fact {
  id: string;                 // stable within a request: "<origin>:<key>" or the ledger row id
  key: string;
  label: string;
  value: string;
  num: number | null;
  source: "founder" | "document" | "ai_extracted";
  verification: Verification;
  origin: "vault_identity" | "founder_profile" | "fact_ledger";
  as_of: string | null;       // date the figure describes, when known
  updated_at: string | null;  // when it was last entered/changed
  document_id: string | null;
  note: string | null;        // where a ledger fact came from, e.g. 'Deck.pdf, page 4: "..."'
  outdated: boolean;
}

export const LABELS: Record<string, string> = {
  company_name: "Company name", founder_name: "Founder", website: "Website", country: "Country", operating_countries: "Operating countries",
  sector: "Sector", sub_vertical: "Sub-sector", stage: "Stage", founder_type: "Founder type",
  legal_structure: "Legal structure", registration_number: "Registration number", incorporation_date: "Date of incorporation",
  incorporation_country: "Country of incorporation", ownership: "Ownership",
  problem: "Problem", solution: "Solution", product: "Product", business_model: "Business model", target_market: "Target market",
  target_customer: "Target customer", market_size: "Market size", competition: "Competition",
  traction: "Traction", customers_count: "Number of customers", revenue_monthly: "Monthly revenue", revenue_annual: "Annual revenue",
  expenditure_monthly: "Monthly expenditure", unit_economics: "Unit economics", projections: "Financial projections", profitability: "Profitability",
  team: "Team", employees: "Number of employees", women_led: "Women-led", youth_led: "Youth-led",
  impact: "Impact", funding_raised: "Funding raised to date", funding_ask_usd: "Amount being raised (US$)", use_of_funds: "Use of funds",
};

/** Figures that go stale: older than this many days is flagged as outdated. */
const STALE_DAYS: Record<string, number> = {
  revenue_monthly: 180, revenue_annual: 400, expenditure_monthly: 180, customers_count: 180, employees: 365,
  traction: 180, funding_raised: 365, projections: 365, profitability: 365,
};

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

const str = (v: unknown): string => {
  if (v == null) return "";
  if (Array.isArray(v)) return v.filter((x) => x != null && String(x).trim()).map(String).join(", ");
  if (typeof v === "boolean") return v ? "Yes" : "No";
  return String(v).trim();
};

export function parseNumber(s: string): number | null {
  const m = /(-?\d[\d,\s]*(?:\.\d+)?)\s*(k|m|bn|b|thousand|million|billion)?\b/i.exec(s ?? "");
  if (!m) return null;
  const n = Number(m[1].replace(/[,\s]/g, ""));
  if (!Number.isFinite(n)) return null;
  const mult = ({ k: 1e3, thousand: 1e3, m: 1e6, million: 1e6, b: 1e9, bn: 1e9, billion: 1e9 } as Record<string, number>)[(m[2] ?? "").toLowerCase()] ?? 1;
  return n * mult;
}

/** "$1k-$10k" → [1000, 10000]; a single number → [n, n]; nothing → null */
export function parseRange(s: string): [number, number] | null {
  const parts = (s ?? "").split(/\s*(?:-|–|to)\s*/i).map(parseNumber).filter((n): n is number => n != null);
  if (!parts.length) return null;
  return [Math.min(...parts), Math.max(...parts)];
}

function daysSince(iso: string | null, now: Date): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? (now.getTime() - t) / 86_400_000 : null;
}

function make(key: string, value: string, origin: Fact["origin"], extra: Partial<Fact>, now: Date): Fact | null {
  const v = value.trim();
  if (!v) return null;
  const f: Fact = {
    id: extra.id ?? `${origin}:${key}`, key, label: LABELS[key] ?? key.replace(/_/g, " "), value: v.slice(0, 4000),
    num: extra.num ?? (STALE_DAYS[key] || /_usd$|_count$|^employees$/.test(key) ? parseNumber(v) : null),
    source: extra.source ?? "founder", verification: extra.verification ?? "unverified", origin,
    as_of: extra.as_of ?? null, updated_at: extra.updated_at ?? null, document_id: extra.document_id ?? null, note: extra.note ?? null, outdated: false,
  };
  const limit = STALE_DAYS[key];
  const age = daysSince(f.as_of ?? f.updated_at, now);
  f.outdated = !!limit && age != null && age > limit;
  return f;
}

/** Every fact the founder has, from every Vault source, with provenance. */
export function collectFacts(input: { identity?: Row | null; profile?: Row | null; ledger?: Row[] }, now = new Date()): Fact[] {
  const out: Fact[] = [];
  const add = (f: Fact | null) => { if (f) out.push(f); };
  const id = input.identity ?? {};
  const ip: Row = id.profile ?? {};
  const dna: Row = id.dna ?? {};
  const idAt = id.updated_at ?? null;
  const viaIdentity = (key: string, v: unknown) => add(make(key, str(v), "vault_identity", { updated_at: idAt }, now));
  viaIdentity("company_name", ip.startup_name || dna.startup_name);
  viaIdentity("founder_name", ip.full_name);
  viaIdentity("country", ip.country);
  viaIdentity("sector", ip.sector || dna.sector);
  viaIdentity("stage", ip.stage);
  viaIdentity("operating_countries", dna.geography);
  for (const k of ["problem", "solution", "target_market", "business_model", "traction", "team", "use_of_funds"]) viaIdentity(k, dna[k]);
  if (dna.revenue_monthly != null && dna.revenue_monthly !== "") add(make("revenue_monthly", `US$${Number(dna.revenue_monthly).toLocaleString("en-US")} per month`, "vault_identity", { updated_at: idAt, num: Number(dna.revenue_monthly) }, now));
  if (dna.fundraising_ask_usd != null && dna.fundraising_ask_usd !== "") add(make("funding_ask_usd", `US$${Number(dna.fundraising_ask_usd).toLocaleString("en-US")}`, "vault_identity", { updated_at: idAt, num: Number(dna.fundraising_ask_usd) }, now));

  const p = input.profile ?? {};
  const pAt = p.updated_at ?? p.created_at ?? null;
  const viaProfile = (key: string, v: unknown, num?: number | null) => add(make(key, str(v), "founder_profile", { updated_at: pAt, ...(num != null ? { num } : {}) }, now));
  viaProfile("company_name", p.startup_name);
  viaProfile("founder_name", p.full_name);
  viaProfile("website", p.website);
  viaProfile("country", p.country);
  viaProfile("operating_countries", p.operating_countries);
  viaProfile("sector", p.sector);
  viaProfile("sub_vertical", p.sub_vertical);
  viaProfile("stage", p.stage);
  viaProfile("founder_type", p.founder_type);
  viaProfile("business_model", p.business_model);
  viaProfile("target_customer", p.target_customer_segment);
  viaProfile("traction", p.traction_summary);
  viaProfile("impact", p.impact_mission);
  if (p.monthly_revenue_range) viaProfile("revenue_monthly", `${p.monthly_revenue_range} per month (range)`, null);
  viaProfile("funding_raised", p.funding_raised_range);
  if (p.target_raise_usd) viaProfile("funding_ask_usd", `US$${Number(p.target_raise_usd).toLocaleString("en-US")}`, Number(p.target_raise_usd));

  for (const r of input.ledger ?? []) {
    if (r.deleted_at) continue;
    add(make(String(r.key), str(r.value_text), "fact_ledger", {
      id: String(r.id), num: r.value_num != null ? Number(r.value_num) : undefined, source: r.source, verification: r.verification,
      as_of: r.as_of ?? null, updated_at: r.updated_at ?? r.created_at ?? null, document_id: r.document_id ?? null, note: r.note ?? null,
    }, now));
  }
  return dedupe(out);
}

/** The same value from two places is one fact (the better-sourced copy is kept). */
function dedupe(facts: Fact[]): Fact[] {
  const rank = (f: Fact) => (f.verification === "verified" ? 3 : f.origin === "fact_ledger" ? 2 : f.origin === "vault_identity" ? 1 : 0);
  const byKeyValue = new Map<string, Fact>();
  for (const f of facts) {
    const k = `${f.key}\u0000${normValue(f.value)}`;
    const cur = byKeyValue.get(k);
    if (!cur || rank(f) > rank(cur)) byKeyValue.set(k, f);
  }
  return [...byKeyValue.values()];
}

const normValue = (v: string) => v.toLowerCase().replace(/[^\p{L}\p{N}.]+/gu, " ").trim();

/** Same concept, different meaning? Two numbers must agree (a range containing a number agrees). */
function agree(a: Fact, b: Fact): boolean {
  if (normValue(a.value) === normValue(b.value)) return true;
  const ra = parseRange(a.value), rb = parseRange(b.value);
  const isRange = (f: Fact) => /range|-|–|\bto\b/.test(f.value);
  if (ra && rb && (NUMERIC_KEYS.has(a.key))) {
    if (isRange(a) && !isRange(b)) return rb[0] >= ra[0] && rb[0] <= ra[1];
    if (isRange(b) && !isRange(a)) return ra[0] >= rb[0] && ra[0] <= rb[1];
    if (isRange(a) && isRange(b)) return ra[0] <= rb[1] && rb[0] <= ra[1];
    return Math.abs(ra[0] - rb[0]) <= Math.max(1, 0.005 * Math.max(ra[0], rb[0]));
  }
  // text facts: one containing the other is the same fact said shorter
  const na = normValue(a.value), nb = normValue(b.value);
  return na.includes(nb) || nb.includes(na) || TEXT_EQUIV(a.key, na, nb);
}
const NUMERIC_KEYS = new Set(["revenue_monthly", "revenue_annual", "expenditure_monthly", "customers_count", "employees", "funding_ask_usd", "funding_raised"]);
// country/stage/sector labels differ in style ("pre_seed" vs "Pre-seed") but not meaning
const TEXT_EQUIV = (key: string, a: string, b: string) =>
  ["stage", "sector", "country", "founder_type"].includes(key) && a.replace(/[\s_-]/g, "") === b.replace(/[\s_-]/g, "");

export interface Conflict { key: string; label: string; values: Array<{ fact_id: string; value: string; origin: Fact["origin"]; updated_at: string | null }> }

/** Keys with values that disagree. Narrative keys (problem, solution, team...) may hold several wordings; only facts that state one thing are checked. */
const SINGLE_VALUED = new Set(["company_name", "country", "stage", "legal_structure", "registration_number", "incorporation_date",
  "incorporation_country", "revenue_monthly", "revenue_annual", "expenditure_monthly", "customers_count", "employees",
  "funding_ask_usd", "funding_raised", "website", "founder_type", "women_led", "youth_led"]);

export function findConflicts(facts: Fact[]): Conflict[] {
  const byKey = new Map<string, Fact[]>();
  for (const f of facts) if (SINGLE_VALUED.has(f.key)) byKey.set(f.key, [...(byKey.get(f.key) ?? []), f]);
  const out: Conflict[] = [];
  for (const [key, list] of byKey) {
    if (list.length < 2) continue;
    let clash = false;
    for (let i = 0; i < list.length && !clash; i++) for (let j = i + 1; j < list.length; j++) if (!agree(list[i], list[j])) { clash = true; break; }
    if (clash) out.push({ key, label: LABELS[key] ?? key, values: list.map((f) => ({ fact_id: f.id, value: f.value, origin: f.origin, updated_at: f.updated_at })) });
  }
  return out;
}

// ── Categories: what an application question is asking for ──────────────────
export const CATEGORIES: Record<string, { label: string; keys: string[]; words: RegExp }> = {
  company_identity: { label: "Company identity", keys: ["company_name", "website", "country", "sector", "stage"], words: /\b(company|startup|business|organi[sz]ation|venture)\s+(name|description|overview)|\babout (your|the) (company|business|startup)|\bdescribe your (company|business|startup|organi[sz]ation)|\bwebsite\b|\bsector\b|\bindustry\b/ },
  legal_structure: { label: "Legal structure", keys: ["legal_structure", "incorporation_country"], words: /\blegal (structure|form|entity)|\b(limited company|ltd|llc|sole proprietor|partnership|ngo|cbo)\b|\bentity type\b/ },
  registration: { label: "Registration", keys: ["registration_number", "incorporation_date", "incorporation_country"], words: /\bregist(ered|ration)\b|\bincorporat|\bkra pin\b|\btax (id|number|pin)\b|\bdate (of|founded)\b|\bwhen (was|were) .* (founded|started)|\byear (founded|of establishment)/ },
  ownership: { label: "Ownership", keys: ["ownership", "women_led", "youth_led", "founder_type"], words: /\bown(ed|ership|ers?)\b|\bshareholder|\bequity (split|structure)|\bcap table|\bwomen[- ]led|\byouth[- ]led|\bfemale founder/ },
  unit_economics: { label: "Unit economics", keys: ["unit_economics", "business_model", "revenue_monthly"], words: /\bunit economics|\bcac\b|\bltv\b|customer acquisition cost|lifetime value|\b(gross|contribution) margin|\bpayback\b|\bmargins?\b/ },
  financial_performance: { label: "Financial performance", keys: ["revenue_monthly", "revenue_annual", "expenditure_monthly", "profitability", "unit_economics"], words: /\bfinancial (performance|position|status|statements?)|\bprofit|\bbreak[- ]?even|\bburn rate|\brunway/ },
  revenue: { label: "Revenue", keys: ["revenue_monthly", "revenue_annual"], words: /\brevenue|\bturnover|\bsales\b|\bincome\b|\bmrr\b|\barr\b/ },
  expenditure: { label: "Expenditure", keys: ["expenditure_monthly"], words: /\bexpend|\bcosts?\b|\bspend(ing)?\b|\bopex\b|\bburn\b/ },
  projections: { label: "Financial projections", keys: ["projections", "unit_economics"], words: /\bproject(ions|ed)\b|\bforecast|\bnext (\d+|three|five) years?\b|\bfuture revenue/ },
  product: { label: "Product", keys: ["solution", "product"], words: /\bproduct|\bservice offering|\bwhat do(es)? (you|your company) (do|offer|sell)|\btechnology\b|\bplatform\b|\binnovation\b/ },
  problem: { label: "Problem", keys: ["problem"], words: /\bproblem|\bpain point|\bchallenge (you|your)|\bneed (you|your) (address|solve)/ },
  solution: { label: "Solution", keys: ["solution", "product"], words: /\bsolution|\bhow (do|does) (you|your) (solve|address)|\bvalue proposition/ },
  business_model: { label: "Business model", keys: ["business_model"], words: /\bbusiness model|\bhow (do|will) you make money|\brevenue model|\bpricing|\bmonetis|\bmonetiz/ },
  target_market: { label: "Target market", keys: ["target_market", "target_customer", "operating_countries"], words: /\btarget (market|customers?|audience|segment)|\bwho are your customers|\bcustomer segment|\bgo[- ]to[- ]market|\bwhere do you operate/ },
  competition: { label: "Competition", keys: ["competition"], words: /\bcompeti(tion|tors?|tive)|\balternatives?\b|\bdifferentiat|\bunique selling|\busp\b|\bmoat\b/ },
  market_opportunity: { label: "Market opportunity", keys: ["market_size", "target_market"], words: /\bmarket (size|opportunity|potential)|\btam\b|\bsam\b|\baddressable/ },
  traction: { label: "Traction", keys: ["traction", "customers_count", "revenue_monthly"], words: /\btraction|\bmilestones?|\bachievements?|\bprogress (to date|so far)|\bgrowth\b|\bpilots?\b|\busers?\b/ },
  customers: { label: "Customers", keys: ["customers_count", "target_customer", "traction"], words: /\bcustomers?\b|\bclients?\b|\bbeneficiar/ },
  team: { label: "Team", keys: ["team", "employees", "founder_name"], words: /\bteam\b|\bfounders?\b|\bco-?founders?\b|\bemployees?\b|\bstaff\b|\bmanagement\b|\bexperience\b|\bwho (is|are) (on|in) your/ },
  impact: { label: "Impact", keys: ["impact"], words: /\bimpact|\bsdgs?\b|\bsustainab|\bsocial|\benvironment|\bclimate|\bjobs? created|\blives\b|\bcommunit/ },
  funding_history: { label: "Funding history", keys: ["funding_raised"], words: /\bfunding (history|to date|raised|received)|\bprevious(ly)? (raised|funding|investment)|\binvestors? (to date|so far)|\bgrants? (received|won)/ },
  funding_requirements: { label: "Funding requirements", keys: ["funding_ask_usd"], words: /\bhow much (are you|do you|funding)|\bamount (requested|sought|you are (raising|requesting))|\bfunding (ask|requirement|needed|request)|\braising\b/ },
  use_of_funds: { label: "Use of funds", keys: ["use_of_funds", "funding_ask_usd"], words: /\buse of (funds|proceeds)|\bhow (will|would) you (use|spend|deploy)|\bwhat will (the|this) (money|funding|grant)|\bbudget\b/ },
};

/** The categories a question is about, best first. "company_identity" when nothing else matches. */
export function categorise(question: string): string[] {
  const q = (question ?? "").toLowerCase();
  const hits = Object.entries(CATEGORIES).filter(([, c]) => c.words.test(q)).map(([k]) => k);
  return hits.length ? hits.slice(0, 4) : ["company_identity", "product", "traction"];
}

export type QuestionType = "short_text" | "long_text" | "number" | "date" | "choice" | "yes_no" | "file" | "url" | "email" | "contact";
export function questionType(question: string, field?: { tag?: string; type?: string; options?: string[] }): QuestionType {
  const q = (question ?? "").toLowerCase();
  if (field?.type === "file") return "file";
  if (field?.type === "url" || /\b(website|url|link)\b/.test(q) && field?.tag !== "textarea") return "url";
  if (field?.type === "email" || /\be-?mail\b/.test(q)) return "email";
  if (field?.type === "tel" || /\bphone|mobile number/.test(q)) return "contact";
  if (field?.type === "number" || /^how many\b|\bnumber of\b/.test(q)) return "number";
  if (field?.type === "date" || /\bdate\b/.test(q) && field?.tag !== "textarea") return "date";
  if (field?.options?.length) return /^(yes|no)$/i.test(field.options[0] ?? "") ? "yes_no" : "choice";
  if (/^(is|are|do|does|have|has|was|were)\b.*\?$/.test(q.trim())) return "yes_no";
  return field?.tag === "textarea" ? "long_text" : "short_text";
}

export interface Retrieval {
  categories: string[];
  facts: Fact[];               // facts that matter for these categories
  missing: Array<{ key: string; label: string }>;
  conflicts: Conflict[];        // conflicts among the facts that matter
  outdated: Fact[];
}

export function retrieve(question: string, all: Fact[], cats = categorise(question)): Retrieval {
  const keys = new Set(cats.flatMap((c) => CATEGORIES[c]?.keys ?? []));
  // company name and country are context for every answer
  for (const k of ["company_name", "country", "sector", "stage"]) keys.add(k);
  const facts = all.filter((f) => keys.has(f.key));
  const present = new Set(facts.map((f) => f.key));
  const essential = new Set(cats.flatMap((c) => CATEGORIES[c]?.keys.slice(0, 1) ?? []));
  const missing = [...essential].filter((k) => !present.has(k)).map((k) => ({ key: k, label: LABELS[k] ?? k }));
  const conflicts = findConflicts(all).filter((c) => keys.has(c.key));
  return { categories: cats, facts, missing, conflicts, outdated: facts.filter((f) => f.outdated) };
}

/** A stable fingerprint of the values a set of keys had, so saved answers can tell when their facts changed. */
export async function factsHash(facts: Fact[], keys?: string[]): Promise<string> {
  const pick = keys ? facts.filter((f) => keys.includes(f.key)) : facts;
  const s = pick.map((f) => `${f.key}=${normValue(f.value)}`).sort().join("\n");
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

/** Facts as the model sees them: ids it must cite, never other founders' data. */
export function factsForPrompt(facts: Fact[]): string {
  if (!facts.length) return "(none)";
  return facts.map((f) => {
    const flags = [f.verification === "verified" ? "verified" : f.verification === "ai_extracted" ? "AI-extracted, unconfirmed" : "founder-provided",
      f.outdated ? "may be out of date" : null, f.as_of ? `as of ${f.as_of}` : null,
      f.source === "document" && f.note ? `from ${f.note.split(":")[0]}` : null].filter(Boolean).join("; ");
    return `[${f.id}] ${f.label}: ${f.value.slice(0, 1200)} (${flags})`;
  }).join("\n");
}
