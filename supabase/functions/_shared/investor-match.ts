// ── Investor Match: criteria → search terms, and scoring of candidates ──────
// Pure functions (tested in investor-match_test.ts). The database supplies, per
// candidate investor, what they SAY they invest in (stated focus) and what they have
// ACTUALLY done (portfolio companies and deals). Evidence beats claims.

export type AgentStage = "pre_seed" | "seed" | "series_a" | "growth";
export type InvestorKind = "vc" | "angels" | "accelerator" | "impact" | "debt";

export interface Criteria {
  sector: string;          // e.g. "Fintech"
  stage: AgentStage;
  country: string;         // ISO2, e.g. "KE"; "" = anywhere in Africa
  raise_usd: number | null;
  kinds: InvestorKind[];   // empty = all equity investors
  count: 5 | 10;
  /** false (default) = less obvious first: at most one well-known name in the list. */
  include_known?: boolean;
}

// Free-text sectors in the data vary ("Fintech", "financial services", "FinTech"...).
const SECTOR_TERMS: Record<string, string[]> = {
  fintech: ["fintech", "financial", "payment", "banking", "lending", "insurtech", "insurance", "credit", "remittance", "wealth", "crypto", "blockchain"],
  healthtech: ["health", "medical", "pharma", "biotech", "care", "wellness"],
  edtech: ["edtech", "education", "learning", "school", "skills"],
  agritech: ["agri", "agriculture", "farm", "food", "agtech"],
  logistics: ["logistic", "mobility", "transport", "delivery", "supply chain", "freight", "aviation", "drone"],
  "e-commerce": ["e-commerce", "ecommerce", "commerce", "retail", "marketplace", "consumer"],
  climate: ["climate", "energy", "solar", "renewable", "clean", "carbon", "water", "waste", "circular"],
  saas: ["saas", "software", "enterprise", "b2b", "cloud", "developer"],
  ai: ["artificial intelligence", "ai ", "ai & data", "machine learning", "data"],
  proptech: ["proptech", "real estate", "property", "housing", "construction"],
  media: ["media", "entertainment", "creator", "content", "music", "gaming"],
  hardware: ["hardware", "iot", "robot", "manufactur", "deep tech", "deeptech"],
  mobility: ["mobility", "ev", "electric vehicle", "transport", "ride"],
  hr: ["hr", "work", "talent", "recruit", "jobs"],
  telecom: ["telecom", "connectivity", "internet"],
  legal: ["legal", "regtech", "compliance", "govtech"],
};

/** Search terms for a founder's sector (always includes the sector itself). */
export function sectorTerms(sector: string): string[] {
  const s = sector.toLowerCase().trim();
  const hit = Object.entries(SECTOR_TERMS).find(([k, terms]) => s.includes(k) || terms.some((t) => s.includes(t.trim())));
  const base = s.split(/[\/,&]| and /).map((x) => x.trim()).filter((x) => x.length >= 3);
  return [...new Set([...(hit ? hit[1] : []), ...base])];
}

export const AGNOSTIC = ["sector agnostic", "agnostic", "generalist", "technology", "tech", "all sectors", "multi-sector"];

const STAGE_TERMS: Record<AgentStage, string[]> = {
  pre_seed: ["pre-seed", "pre_seed", "preseed", "pre seed", "early stage", "early", "startup", "idea", "angel"],
  seed: ["seed", "early stage", "early"],
  series_a: ["series a", "series_a", "pre-series a", "early stage", "venture", "growth"],
  growth: ["series b", "series_b", "series c", "growth", "late stage", "expansion", "pre-ipo"],
};
export const stageTerms = (s: AgentStage) => STAGE_TERMS[s] ?? STAGE_TERMS.seed;

/** Founder's stage from the sign-up form ("idea", "mvp", "Seed", "series_a"...) → agent stage. */
export function toAgentStage(raw: string | null | undefined): AgentStage {
  const s = String(raw ?? "").toLowerCase();
  if (/series[ _-]?[bcd]|growth|scale/.test(s)) return "growth";
  if (/series[ _-]?a/.test(s)) return "series_a";
  if (/pre[ _-]?seed|idea|mvp|concept|prototype/.test(s)) return "pre_seed";
  return "seed";
}

export const AFRICA = ["DZ", "AO", "BJ", "BW", "BF", "BI", "CV", "CM", "CF", "TD", "KM", "CD", "CG", "CI", "DJ", "EG", "GQ", "ER", "SZ", "ET", "GA", "GM", "GH", "GN", "GW", "KE", "LS", "LR", "LY", "MG", "MW", "ML", "MR", "MU", "MA", "MZ", "NA", "NE", "NG", "RW", "ST", "SN", "SC", "SL", "SO", "ZA", "SS", "SD", "TZ", "TG", "TN", "UG", "ZM", "ZW"];
const REGION: Record<string, string[]> = {
  EAST_AFRICA: ["KE", "UG", "TZ", "RW", "ET", "BI", "SS", "SO", "DJ", "ER"],
  WEST_AFRICA: ["NG", "GH", "SN", "CI", "BJ", "TG", "BF", "ML", "NE", "GN", "SL", "LR", "GM", "GW", "CV", "MR"],
  SOUTHERN_AFRICA: ["ZA", "BW", "NA", "ZM", "ZW", "MZ", "MW", "LS", "SZ", "AO", "MG", "MU"],
  NORTH_AFRICA: ["EG", "MA", "TN", "DZ", "LY", "SD"],
};
const COUNTRY_NAMES: Record<string, string> = {
  kenya: "KE", nigeria: "NG", "south africa": "ZA", egypt: "EG", ghana: "GH", rwanda: "RW", uganda: "UG", tanzania: "TZ",
  ethiopia: "ET", senegal: "SN", morocco: "MA", tunisia: "TN", zambia: "ZM", zimbabwe: "ZW", "ivory coast": "CI",
  "côte d'ivoire": "CI", "cote d'ivoire": "CI", cameroon: "CM", botswana: "BW", namibia: "NA", mozambique: "MZ", malawi: "MW",
  mauritius: "MU", algeria: "DZ", angola: "AO", benin: "BJ", togo: "TG", "burkina faso": "BF", mali: "ML", "sierra leone": "SL",
  liberia: "LR", somalia: "SO", sudan: "SD", "south sudan": "SS", madagascar: "MG", "dr congo": "CD", congo: "CG", gabon: "GA",
};
export function toCountryCode(raw: string | null | undefined): string {
  const s = String(raw ?? "").trim();
  if (/^[A-Za-z]{2}$/.test(s)) return s.toUpperCase();
  return COUNTRY_NAMES[s.toLowerCase()] ?? "";
}
export function regionOf(code: string): string[] {
  const r = Object.entries(REGION).find(([, cs]) => cs.includes(code));
  return r ? [r[0], ...r[1]] : [];
}
export const COUNTRY_LABEL: Record<string, string> = Object.fromEntries(Object.entries(COUNTRY_NAMES).map(([n, c]) => [c, n.replace(/\b\w/g, (m) => m.toUpperCase())]));

/** Which database investor_type values each kind covers. */
export const KIND_TYPES: Record<InvestorKind, string[]> = {
  vc: ["vc", "pe", "family_office", "unknown", "other"],
  angels: ["angel", "angel_network"],
  accelerator: ["accelerator"],
  impact: ["dfi", "foundation", "sovereign_fund", "government"],
  debt: ["loan_fund", "bank", "credit_union"],
};
export function typesFor(kinds: InvestorKind[]): string[] {
  const k = kinds.length ? kinds : (["vc", "angels", "accelerator", "impact"] as InvestorKind[]);
  return [...new Set(k.flatMap((x) => KIND_TYPES[x] ?? []))];
}

// ── Scoring ────────────────────────────────────────────────────────────────
export interface Candidate {
  id: string; slug: string; name: string; investor_type: string; entity_kind: string | null;
  website: string | null; application_url: string | null; hq_country: string | null;
  countries_focus: string[] | null; sectors_focus: string[] | null; stages_focus: string[] | null;
  ticket_min_usd: number | null; ticket_max_usd: number | null; is_impact: boolean | null;
  port_total: number; port_sector: number; port_country: number; port_africa: number;
  deals_total: number; deals_stage: number; last_deal: string | null; avg_round_usd: number | null;
  contacts: number; sector_examples: string[] | null; country_examples: string[] | null;
  /** Deals they led (from deal records). */
  leads?: number;
  /** How many founders on VenturePrep were given this investor in the last 90 days. */
  delivered_recent?: number;
  /** The fund itself confirmed its focus and cheque (claimed profile). */
  confirmed?: boolean;
  /** The fund said it is not taking pitches right now. */
  open_to_pitches?: boolean | null;
}

export interface Scored {
  id: string; score: number; strength: "strong" | "good" | "possible";
  /** Everything shown as "why", evidence first. */
  reasons: string[];
  /** What they have actually done (portfolio, deals, confirmed by the fund). */
  evidence: string[];
  /** What their profile says (not proof). */
  stated: string[];
  /** One of the names most founders already pitch. */
  well_known: boolean;
  /** Sector specialist (a large share of their portfolio is in the founder's sector). */
  specialist: boolean;
}

const lc = (a: string[] | null) => (a ?? []).map((x) => x.toLowerCase());
const has = (list: string[], terms: string[]) => list.some((x) => terms.some((t) => x.includes(t.trim())));
const fmtUsd = (n: number) => n >= 1e6 ? `US$${+(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `US$${Math.round(n / 1e3)}k` : `US$${Math.round(n)}`;

/** Names founders across Africa already know and queue for. Matched at the start of the name. */
export const WELL_KNOWN = [
  "antler", "y combinator", "techstars", "launch africa", "ventures platform", "4dx", "seedstars", "tlcom", "partech", "norrsken",
  "google for startups", "google", "catalyst fund", "bfa global", "founders factory", "savannah fund", "novastar", "flat6labs",
  "mest", "microtraction", "loftyinc", "future africa", "musha", "kepple", "enza", "village capital", "gsma", "endeavor",
  "mastercard foundation", "villgro", "acumen", "500 global", "500 startups", "plug and play", "startupbootcamp", "greentec",
  "aws", "amazon", "microsoft", "africinvest", "ifc", "norfund", "u.s. international development finance", "us international development finance",
  "visa", "meta", "sequoia", "a16z", "andreessen", "tiger global", "softbank", "seedcamp",
];
const normName = (n: string) => n.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9. ]+/g, " ").replace(/\s+/g, " ").trim();
export function isWellKnown(c: Pick<Candidate, "name" | "port_total" | "port_africa" | "delivered_recent">): boolean {
  const n = normName(c.name);
  if (WELL_KNOWN.some((w) => n === w || n.startsWith(`${w} `))) return true;
  return c.port_total >= 80 || c.port_africa >= 8 || (c.delivered_recent ?? 0) >= 5;
}

/** A company name without legal / filler suffixes, to spot "Zipline" vs "Zipline International". */
export function normCompany(name: string): string {
  return normName(name).replace(/\.$/, "")
    .replace(/\s+(international|inc|ltd|limited|llc|plc|group|holdings|technologies|technology|labs|africa|global|co)\.?$/g, "")
    .replace(/\s+(international|inc|ltd|limited|llc|plc|group|holdings|technologies|technology|labs|africa|global|co)\.?$/g, "")
    .trim();
}
/** Keep the first of each company (by normalised name). */
export function dedupeByName<T>(xs: T[], name: (x: T) => string): T[] {
  const seen = new Set<string>();
  return xs.filter((x) => { const k = normCompany(name(x)); if (!k || seen.has(k)) return false; seen.add(k); return true; });
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const STAGE_NAME: Record<AgentStage, string> = { pre_seed: "pre-seed", seed: "seed", series_a: "Series A", growth: "growth" };

export function scoreCandidate(c: Candidate, cr: Criteria, now = Date.now()): Scored | null {
  if (c.open_to_pitches === false) return null;
  // "unknown"/"other" records count only with a track record we can show.
  if (["unknown", "other"].includes(c.investor_type) && c.port_total === 0 && c.deals_total === 0 && !c.confirmed) return null;
  const evidence: string[] = [];
  const stated: string[] = [];
  const sTerms = sectorTerms(cr.sector);
  const sectors = lc(c.sectors_focus);
  const statedSector = has(sectors, sTerms);
  const agnostic = !statedSector && has(sectors, AGNOSTIC);
  const countryName = COUNTRY_LABEL[cr.country] ?? cr.country;
  const sectorEx = dedupeByName(c.sector_examples ?? [], (x) => x).slice(0, 3);
  const countryEx = dedupeByName(c.country_examples ?? [], (x) => x).slice(0, 3);
  const confirmed = (x: string) => c.confirmed ? evidence.push(`Confirmed by the fund: ${x}`) : stated.push(`Says it ${x}`);

  // Sector: what they've backed counts more than what they say.
  let sector = statedSector ? 14 : agnostic ? 6 : 0;
  sector += Math.min(c.port_sector, 4) * 6;
  if (c.port_sector > 0) evidence.push(`Backed ${plural(c.port_sector, `${cr.sector} company`, `${cr.sector} companies`)}${sectorEx.length ? ` (${sectorEx.join(", ")})` : ""}`);
  if (statedSector) confirmed(`invests in ${cr.sector}`);
  else if (agnostic && !c.port_sector) stated.push("Says it invests across sectors");
  if (sector === 0) return null;
  sector = Math.min(sector, 36);
  // Specialists beat generalists: most of what they back is in your sector.
  const specialist = c.port_total >= 2 && c.port_sector >= 2 && c.port_sector / c.port_total >= 0.3;
  if (specialist) { sector += 6; evidence.push(`Specialist: ${c.port_sector} of their ${c.port_total} companies are in ${cr.sector}`); }

  // Geography.
  const focus = (c.countries_focus ?? []).map((x) => x.toUpperCase());
  const region = cr.country ? regionOf(cr.country) : [];
  let geo = 0;
  if (cr.country && focus.includes(cr.country)) { geo += 14; confirmed(`invests in ${countryName}`); }
  else if (region.some((r) => focus.includes(r))) { geo += 10; confirmed(`covers ${region[0].replace("_", " ").toLowerCase().replace(/\b\w/g, (m) => m.toUpperCase())}`); }
  else if (focus.includes("AFRICA") || focus.some((x) => AFRICA.includes(x))) { geo += 7; confirmed("invests in Africa"); }
  if (c.port_country > 0) { geo += Math.min(c.port_country, 3) * 5; evidence.push(`${plural(c.port_country, "portfolio company", "portfolio companies")} in ${cr.country ? countryName : "Africa"}${countryEx.length ? ` (${countryEx.join(", ")})` : ""}`); }
  else if (c.port_africa > 0) { geo += 5; evidence.push(plural(c.port_africa, "African portfolio company", "African portfolio companies")); }
  if (c.hq_country && c.hq_country === cr.country) { geo += 4; evidence.push(`Based in ${countryName}`); }
  else if (c.hq_country && AFRICA.includes(c.hq_country)) geo += 2;
  if (geo === 0) return null;   // no sign they invest where the founder is
  geo = Math.min(geo, 32);

  // Stage.
  const sT = stageTerms(cr.stage);
  let stage = has(lc(c.stages_focus), sT) ? 9 : 0;
  if (stage) confirmed(`invests at ${STAGE_NAME[cr.stage]}`);
  if (c.deals_stage > 0) { stage += Math.min(c.deals_stage, 2) * 4; evidence.push(`${plural(c.deals_stage, `${STAGE_NAME[cr.stage]} deal`, `${STAGE_NAME[cr.stage]} deals`)} on record`); }
  if ((c.leads ?? 0) > 0) { stage += 2; evidence.push(`Led ${plural(c.leads!, "round", "rounds")} on record`); }
  if (!stage && ["angel", "angel_network", "accelerator"].includes(c.investor_type) && (cr.stage === "pre_seed" || cr.stage === "seed")) stage = 6;
  stage = Math.min(stage, 17);

  // Cheque size.
  let cheque = 0;
  if (cr.raise_usd && (c.ticket_min_usd || c.ticket_max_usd)) {
    const lo = c.ticket_min_usd ?? 0, hi = c.ticket_max_usd ?? Infinity;
    const range = `${c.ticket_min_usd ? fmtUsd(c.ticket_min_usd) : "?"}–${c.ticket_max_usd ? fmtUsd(c.ticket_max_usd) : "?"}`;
    if (cr.raise_usd >= lo * 0.5 && cr.raise_usd <= hi * 4) { cheque = 6; (c.confirmed ? evidence : stated).push(`Cheque fits your raise (${range})`); }
    else cheque = -6;
  } else if (cr.raise_usd && c.avg_round_usd) {
    const r = c.avg_round_usd / cr.raise_usd;
    if (r >= 0.3 && r <= 5) { cheque = 4; evidence.push(`Joins rounds of about ${fmtUsd(c.avg_round_usd)}`); }
    else if (r > 20) cheque = -4;
  }

  // Active recently.
  let active = 0;
  if (c.last_deal) {
    const months = (now - new Date(c.last_deal).getTime()) / (30.4 * 86400_000);
    const when = new Date(c.last_deal).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
    // Writing cheques right now counts most: a chatbot can't know this.
    if (months <= 4) { active = 14; evidence.push(`Invested in the last 4 months (last deal ${when})`); }
    else if (months <= 18) { active = 10; evidence.push(`Last deal ${when}`); }
    else if (months <= 36) active = 5;
  } else if (c.port_total >= 5) active = 3;

  // Reachable.
  const reach = (c.contacts > 0 ? 3 : 0) + (c.application_url ? 3 : 0) + (c.website ? 2 : 0) + (c.confirmed ? 4 : 0);

  // Less obvious first: the names everyone pitches drop down unless asked for.
  const well_known = isWellKnown(c);
  const crowd = well_known && !cr.include_known ? -12 : 0;

  const score = Math.max(0, Math.min(100, sector + geo + stage + cheque + active + reach + crowd));
  // A fit is "strong" or "good" only with something they have actually done.
  const strength = evidence.length && score >= 55 ? "strong" : evidence.length && score >= 38 ? "good" : "possible";
  return { id: c.id, score, strength, reasons: [...evidence, ...stated].slice(0, 6), evidence: evidence.slice(0, 6), stated: stated.slice(0, 4), well_known, specialist };
}

/** Best first. Unless the founder asks for them, at most one well-known name sits in the first `count`. */
export function rank(cands: Candidate[], cr: Criteria): Scored[] {
  const all = cands.map((c) => scoreCandidate(c, cr)).filter((x): x is Scored => !!x).sort((a, b) => b.score - a.score);
  if (cr.include_known) return all;
  const top: Scored[] = [], later: Scored[] = [];
  let known = 0;
  for (const x of all) {
    if (x.well_known && (known >= 1 || top.length >= cr.count)) later.push(x);
    else { if (x.well_known) known++; top.push(x); }
  }
  return [...top, ...later];
}

/** Paid results: strong and good fits only. "Worth a try" ones come free. */
export const isPaid = (s: Pick<Scored, "strength">) => s.strength !== "possible";

// ── Before you search: does the raise fit the stage and the investor types? ──
export interface FounderContext { raise_ready?: boolean | null; raise_why?: string | null; raise_before?: string | null }
export function fitWarnings(cr: Criteria, ctx: FounderContext = {}): string[] {
  const out: string[] = [];
  const r = cr.raise_usd;
  const big: Record<AgentStage, number> = { pre_seed: 1_000_000, seed: 4_000_000, series_a: 25_000_000, growth: Infinity };
  if (r && r > big[cr.stage]) out.push(`${fmtUsd(r)} is a large raise for ${STAGE_NAME[cr.stage]}. Expect every investor to ask why it needs to be this big — or raise a smaller first round.`);
  if (r && cr.stage === "series_a" && r < 1_000_000) out.push(`${fmtUsd(r)} is small for Series A. Funds may see this as a seed round — check the stage you picked.`);
  const only = (k: InvestorKind) => cr.kinds.length === 1 && cr.kinds[0] === k;
  if (r && only("angels") && r > 300_000) out.push(`Angels usually write small cheques. For ${fmtUsd(r)} you'd need many of them, or a fund to lead and angels to follow — consider adding VC funds.`);
  if (r && only("accelerator") && r > 250_000) out.push(`Accelerators put in a fixed, small amount. They won't cover ${fmtUsd(r)} — use them for the first cheque and the network.`);
  if (cr.kinds.includes("debt") && cr.stage === "pre_seed") out.push("Lenders usually want revenue and a repayment record. At pre-seed, equity, grants or accelerators fit better.");
  if (ctx.raise_ready === false) out.push(`Your Founder DNA said "not yet"${ctx.raise_why ? `: ${ctx.raise_why}` : "."}${ctx.raise_before ? ` Before you reach out: ${ctx.raise_before}` : ""}`);
  return out;
}

// ── Web reading guards (used by enrichment) ────────────────────────────────
/** Visible text of an HTML page. */
export function htmlText(html: string): string {
  return html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<noscript[\s\S]*?<\/noscript>|<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"')
    .replace(/\s+/g, " ").trim();
}

/** Links on a page (absolute), deduped. */
export function pageLinks(html: string, base: string): string[] {
  const out = new Set<string>();
  for (const m of html.matchAll(/href\s*=\s*["']([^"'#]+)["']/gi)) {
    try { out.add(new URL(m[1], base).toString()); } catch { /* skip */ }
  }
  return [...out];
}

/** Pages likely to list a team / founders, on the same site. */
export function teamPages(links: string[], base: string, max = 3): string[] {
  let host = "";
  try { host = new URL(base).host.replace(/^www\./, ""); } catch { return []; }
  const re = /\/(team|our-team|people|about|about-us|who-we-are|leadership|partners|founders|company)(\/|$|\?)/i;
  return links.filter((l) => { try { return new URL(l).host.replace(/^www\./, "") === host && re.test(new URL(l).pathname + "/"); } catch { return false; } })
    .sort((a, b) => (/team|people|leadership|founders/i.test(a) ? 0 : 1) - (/team|people|leadership|founders/i.test(b) ? 0 : 1))
    .slice(0, max);
}

export interface Person { name: string; role: string; linkedin: string | null; source: string }

/** Keep only people whose name is really on the page; LinkedIn only if that URL is on the page. */
export function verifyPeople(raw: unknown, pageText: string, links: string[], source: string, max = 6): Person[] {
  const list = Array.isArray((raw as { people?: unknown })?.people) ? (raw as { people: unknown[] }).people : Array.isArray(raw) ? raw as unknown[] : [];
  const text = pageText.toLowerCase();
  const li = links.filter((l) => /linkedin\.com\/in\//i.test(l));
  const out: Person[] = [];
  for (const p of list) {
    const r = (p ?? {}) as Record<string, unknown>;
    const name = String(r.name ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
    if (name.split(" ").length < 2 || name.split(" ").length > 5 || !text.includes(name.toLowerCase())) continue;
    if (out.some((x) => x.name.toLowerCase() === name.toLowerCase())) continue;
    const want = String(r.linkedin ?? "").trim();
    const parts = name.toLowerCase().normalize("NFD").replace(/[^\w ]/g, "").split(" ").filter((x) => x.length >= 2);
    const byName = (l: string) => { const path = l.toLowerCase().split("/in/")[1] ?? ""; return parts.length >= 2 && path.includes(parts[0]) && path.includes(parts[parts.length - 1]); };
    const linkedin = li.find((l) => want && l.replace(/\/$/, "") === want.replace(/\/$/, "")) ?? li.find(byName) ?? null;
    out.push({ name, role: String(r.role ?? r.title ?? "").replace(/\s+/g, " ").trim().slice(0, 80), linkedin, source });
    if (out.length >= max) break;
  }
  return out;
}

export const linkedinSearch = (name: string, org: string) =>
  `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(`${name} ${org}`.trim())}`;

// ── Deep dive: facts from the investor's own website ──────────────────────
export interface SiteFacts {
  /** Sentences copied from their site about what they invest in / look for. */
  quotes: { text: string; source: string }[];
  /** Public addresses on their own domain (mailto: links or plain text). */
  emails: string[];
  /** A pitch / apply page on their site. */
  apply_url: string | null;
  ticket_min_usd: number | null; ticket_max_usd: number | null;
  stages: string[];
  sources: string[];
}

const squash = (t: string) => t.toLowerCase().replace(/[“”"'’‘]/g, "").replace(/\s+/g, " ").trim();
/** Keep only quotes that really appear on the page (whitespace and quote marks ignored). */
export function verifyQuotes(raw: unknown, pageText: string, source: string, max = 4): { text: string; source: string }[] {
  const list = Array.isArray((raw as { quotes?: unknown })?.quotes) ? (raw as { quotes: unknown[] }).quotes : Array.isArray(raw) ? raw as unknown[] : [];
  const page = squash(pageText);
  const out: { text: string; source: string }[] = [];
  for (const q of list) {
    const t = String(q ?? "").replace(/\s+/g, " ").trim().replace(/^["“]|["”]$/g, "");
    if (t.length < 25 || t.length > 320 || !page.includes(squash(t))) continue;
    if (out.some((x) => squash(x.text) === squash(t))) continue;
    out.push({ text: t, source });
    if (out.length >= max) break;
  }
  return out;
}

const hostOf = (u: string) => { try { return new URL(/^https?:\/\//i.test(u) ? u : `https://${u}`).host.replace(/^www\./, "").toLowerCase(); } catch { return ""; } };
/** Email addresses on the investor's own domain, from mailto links and page text. */
export function siteEmails(html: string, website: string): string[] {
  const host = hostOf(website);
  if (!host) return [];
  const root = host.split(".").slice(-2).join(".");
  const found = new Set<string>();
  for (const m of html.matchAll(/(?:mailto:)?([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})/gi)) {
    const e = m[1].toLowerCase().replace(/\.$/, "");
    if (/\.(png|jpg|jpeg|gif|svg|webp)$/.test(e) || /example|sentry|wixpress|domain\.com/.test(e)) continue;
    if (e.split("@")[1].endsWith(root)) found.add(e);
  }
  return [...found].slice(0, 4);
}

/** A same-site page for pitching or applying. */
export function applyLinks(links: string[], base: string): string | null {
  const host = hostOf(base);
  const re = /(apply|pitch|submit|application|founders\/?$|contact-us|get-funded|for-founders)/i;
  return links.find((l) => hostOf(l) === host && re.test(new URL(l).pathname)) ?? null;
}

const money = (n: string, unit: string) => {
  const v = Number(n.replace(/,/g, ""));
  if (!Number.isFinite(v) || v <= 0) return null;
  const u = unit.toLowerCase();
  return v * (u.startsWith("m") ? 1e6 : u.startsWith("k") || u === "thousand" ? 1e3 : u.startsWith("b") ? 1e9 : 1);
};
/** Cheque size from a sentence like "we invest $50k to $500k" or "tickets of up to US$1M". */
export function parseTicket(text: string): { min: number | null; max: number | null } {
  const t = text.replace(/US\$|USD\s?|\$/gi, "$").replace(/–|—/g, "-");
  const amt = "\\$\\s?(\\d[\\d,]*(?:\\.\\d+)?)\\s?(k|m|mn|million|thousand|b|bn)?";
  const range = new RegExp(`${amt}\\s*(?:-|to|and)\\s*\\$?\\s?(\\d[\\d,]*(?:\\.\\d+)?)\\s?(k|m|mn|million|thousand|b|bn)?`, "i").exec(t);
  if (range) {
    const hi = money(range[3], range[4] ?? range[2] ?? "");
    const lo = money(range[1], range[2] ?? range[4] ?? "");
    if (lo && hi && hi >= lo) return { min: lo, max: hi };
  }
  const upTo = new RegExp(`(?:up to|maximum of|max(?:imum)?)\\s*${amt}`, "i").exec(t);
  if (upTo) return { min: null, max: money(upTo[1], upTo[2] ?? "") };
  const from = new RegExp(`(?:from|starting at|minimum of|at least)\\s*${amt}`, "i").exec(t);
  if (from) return { min: money(from[1], from[2] ?? ""), max: null };
  return { min: null, max: null };
}

/** Stage words in their own text. */
export function stagesIn(text: string): string[] {
  const t = text.toLowerCase();
  const out: string[] = [];
  if (/pre[- ]?seed/.test(t)) out.push("Pre-Seed");
  if (/(^|[^-])\bseed\b/.test(t.replace(/pre[- ]?seed/g, ""))) out.push("Seed");
  if (/series\s?a\b/.test(t)) out.push("Series A");
  if (/series\s?[b-d]\b|growth[- ]stage/.test(t)) out.push("Growth");
  return out;
}
