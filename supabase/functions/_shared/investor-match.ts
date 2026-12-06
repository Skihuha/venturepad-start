// ── Investor Agent: criteria → search terms, and scoring of candidates ──────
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
}

export interface Scored { id: string; score: number; strength: "strong" | "good" | "possible"; reasons: string[] }

const lc = (a: string[] | null) => (a ?? []).map((x) => x.toLowerCase());
const has = (list: string[], terms: string[]) => list.some((x) => terms.some((t) => x.includes(t.trim())));
const fmtUsd = (n: number) => n >= 1e6 ? `US$${+(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `US$${Math.round(n / 1e3)}k` : `US$${Math.round(n)}`;

export function scoreCandidate(c: Candidate, cr: Criteria, now = Date.now()): Scored | null {
  const reasons: string[] = [];
  const sTerms = sectorTerms(cr.sector);
  const sectors = lc(c.sectors_focus);
  const statedSector = has(sectors, sTerms);
  const agnostic = !statedSector && has(sectors, AGNOSTIC);
  const countryName = COUNTRY_LABEL[cr.country] ?? cr.country;

  // Sector: what they've backed counts more than what they say.
  let sector = statedSector ? 14 : agnostic ? 6 : 0;
  sector += Math.min(c.port_sector, 4) * 6;
  if (c.port_sector > 0) reasons.push(`Backed ${c.port_sector} ${cr.sector} compan${c.port_sector === 1 ? "y" : "ies"}${c.sector_examples?.length ? ` (${c.sector_examples.slice(0, 3).join(", ")})` : ""}`);
  else if (statedSector) reasons.push(`Says it invests in ${cr.sector}`);
  else if (agnostic) reasons.push("Invests across sectors");
  if (sector === 0) return null;
  sector = Math.min(sector, 36);

  // Geography.
  const focus = (c.countries_focus ?? []).map((x) => x.toUpperCase());
  const region = cr.country ? regionOf(cr.country) : [];
  let geo = 0;
  if (cr.country && focus.includes(cr.country)) { geo += 14; reasons.push(`Invests in ${countryName}`); }
  else if (region.some((r) => focus.includes(r))) { geo += 10; reasons.push(`Covers ${region[0].replace("_", " ").toLowerCase().replace(/\b\w/g, (m) => m.toUpperCase())}`); }
  else if (focus.includes("AFRICA") || focus.some((x) => AFRICA.includes(x))) { geo += 7; reasons.push("Invests in Africa"); }
  if (c.port_country > 0) { geo += Math.min(c.port_country, 3) * 5; reasons.push(`${c.port_country} portfolio compan${c.port_country === 1 ? "y" : "ies"} in ${cr.country ? countryName : "Africa"}${c.country_examples?.length ? ` (${c.country_examples.slice(0, 3).join(", ")})` : ""}`); }
  else if (c.port_africa > 0) { geo += 5; reasons.push(`${c.port_africa} African portfolio compan${c.port_africa === 1 ? "y" : "ies"}`); }
  if (c.hq_country && (c.hq_country === cr.country)) geo += 4;
  else if (c.hq_country && AFRICA.includes(c.hq_country)) geo += 2;
  if (geo === 0) return null;   // no sign they invest where the founder is
  geo = Math.min(geo, 28);

  // Stage.
  const sT = stageTerms(cr.stage);
  let stage = has(lc(c.stages_focus), sT) ? 9 : 0;
  if (stage) reasons.push(`Invests at ${cr.stage.replace("_", "-")} stage`);
  if (c.deals_stage > 0) { stage += Math.min(c.deals_stage, 2) * 4; reasons.push(`${c.deals_stage} ${cr.stage.replace("_", "-")} deal${c.deals_stage === 1 ? "" : "s"} on record`); }
  if (!stage && ["angel", "angel_network", "accelerator"].includes(c.investor_type) && (cr.stage === "pre_seed" || cr.stage === "seed")) stage = 6;
  stage = Math.min(stage, 15);

  // Cheque size.
  let cheque = 0;
  if (cr.raise_usd && (c.ticket_min_usd || c.ticket_max_usd)) {
    const lo = c.ticket_min_usd ?? 0, hi = c.ticket_max_usd ?? Infinity;
    if (cr.raise_usd >= lo * 0.5 && cr.raise_usd <= hi * 4) { cheque = 6; reasons.push(`Cheque fits your raise (${c.ticket_min_usd ? fmtUsd(c.ticket_min_usd) : "?"}–${c.ticket_max_usd ? fmtUsd(c.ticket_max_usd) : "?"})`); }
    else cheque = -6;
  } else if (cr.raise_usd && c.avg_round_usd) {
    const r = c.avg_round_usd / cr.raise_usd;
    if (r >= 0.3 && r <= 5) { cheque = 4; reasons.push(`Joins rounds of about ${fmtUsd(c.avg_round_usd)}`); }
    else if (r > 20) cheque = -4;
  }

  // Active recently.
  let active = 0;
  if (c.last_deal) {
    const months = (now - new Date(c.last_deal).getTime()) / (30.4 * 86400_000);
    if (months <= 18) { active = 10; reasons.push(`Last deal ${new Date(c.last_deal).toLocaleDateString("en-GB", { month: "short", year: "numeric" })}`); }
    else if (months <= 36) active = 5;
  } else if (c.port_total >= 5) active = 3;

  // Reachable.
  const reach = (c.contacts > 0 ? 3 : 0) + (c.application_url ? 3 : 0) + (c.website ? 2 : 0);

  const score = Math.max(0, Math.min(100, sector + geo + stage + cheque + active + reach));
  const strength = score >= 55 ? "strong" : score >= 38 ? "good" : "possible";
  return { id: c.id, score, strength, reasons: reasons.slice(0, 5) };
}

export function rank(cands: Candidate[], cr: Criteria): Scored[] {
  return cands.map((c) => scoreCandidate(c, cr)).filter((x): x is Scored => !!x).sort((a, b) => b.score - a.score);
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
