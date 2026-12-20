// ── Company profiles: what a funded startup does, read from its articles and its own site ──
// deal-radar's "companies" run takes companies with a round (company_enrich_next), reads the
// newest article about them and, when we know or can find it, their homepage, and asks the
// model for the facts a profile needs. A fact is kept only with the words it came from, and
// only if those words are really in the text it names (cleanCompany): what the company does,
// founded year, city, head office country, business model, customers, how it earns, women-led
// (only when the text says so: never from a name), impact, staff count, countries, founders.
// company_enrich_apply (SQL) fills empty fields only and keeps every fact with its source.
import { fence, UNTRUSTED_GUARD } from "./untrusted.ts";

export const BUSINESS_MODELS = ["b2b", "b2c", "b2b2c", "marketplace", "b2g"] as const;
export const CUSTOMERS = [
  "consumers", "smes", "enterprises", "farmers", "merchants", "financial_institutions", "governments",
  "health_providers", "schools", "students", "drivers", "logistics_firms", "developers", "ngos",
] as const;
export const REVENUE_MODELS = ["subscription", "transaction_fees", "commission", "lending", "product_sales", "pay_as_you_go", "advertising", "licensing", "services"] as const;
export const IMPACT = ["climate", "financial_inclusion", "health_access", "food_security", "education_access", "jobs", "gender"] as const;

export interface EnrichRow {
  id: string; name: string; slug: string; website: string | null; domain: string | null;
  hq_country: string | null; sectors: string[] | null; urls: string[];
}
export interface Source { label: "article" | "website"; url: string; text: string }
export interface Fact { field: string; value: string; quote: string; source_url: string }
export interface CompanyAnswer {
  id: string; website: string | null; one_liner: string | null; description: string | null; founded_year: number | null;
  city: string | null; hq_country: string | null; business_model: string | null; customers: string[]; revenue_models: string[];
  women_led: boolean | null; impact: string[]; employee_count: number | null; countries: string[];
  founders: { name: string; role: string | null }[]; facts: Fact[];
}

const SOCIAL = /(^|\.)(linkedin|twitter|x|facebook|instagram|youtube|tiktok|crunchbase|google|apple|wikipedia|medium|github|bit|t|wa|whatsapp|play\.google|apps\.apple|techcabal|disruptafrica|techpoint|weetracker|wired|bloomberg|reuters|cnbc|businessdailyafrica|nation|semafor|africa\.businessinsider)\./i;

const nameTokens = (name: string) => name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((t) => t.length >= 4 || /^[a-z0-9]{3}$/.test(t));

export function hostOf(u: string): string | null {
  try { const h = new URL(u).hostname.toLowerCase().replace(/^www\./, ""); return h.includes(".") ? h : null; } catch { return null; }
}

/** The company's own site among an article's links: a host carrying the company's name, not the news site or a social network. */
export function pickWebsite(name: string, html: string, articleUrl: string): string | null {
  const news = hostOf(articleUrl);
  const squashed = name.toLowerCase().replace(/[^a-z0-9]/g, "");
  const tokens = nameTokens(name);
  const seen = new Set<string>();
  for (const m of html.matchAll(/href\s*=\s*["'](https?:\/\/[^"'#\s]+)["']/gi)) {
    const h = hostOf(m[1]);
    if (!h || seen.has(h) || h === news || SOCIAL.test(`.${h}.`) || SOCIAL.test(`${h}.`)) continue;
    seen.add(h);
    const label = h.split(".").slice(0, -1).join("").replace(/[^a-z0-9]/g, "");
    if ((squashed.length >= 3 && label.includes(squashed)) || (tokens.length && tokens.every((t) => label.includes(t)))) return `https://${h}`;
  }
  return null;
}

// Most articles don't link the company's site. Then we try the likely domains of its name
// and keep one only when the homepage is clearly the same company (homeIsCompany).
const CC_TLD: Record<string, string[]> = {
  KE: ["co.ke"], NG: ["com.ng", "ng"], ZA: ["co.za"], GH: ["com.gh"], EG: ["com.eg"], UG: ["co.ug"], TZ: ["co.tz"],
  RW: ["rw"], MA: ["ma"], SN: ["sn"], CI: ["ci"], ET: ["com.et"], TN: ["tn"], ZM: ["co.zm"],
};
/** Up to 5 likely homepages: name.com, name.africa, name.co, name.io, then the country's own ending. */
export function guessDomains(name: string, country: string | null): string[] {
  const base = name.toLowerCase().normalize("NFKD").replace(/\b(limited|ltd|inc|plc|group|holdings|technologies|technology)\b/g, "")
    .replace(/[^a-z0-9]/g, "");
  if (base.length < 5) return [];   // "Leta", "Bento": short names are too often someone else's
  const tlds = ["com", ...(CC_TLD[(country ?? "").toUpperCase()] ?? []), "africa", "co", "io"];
  return [...new Set(tlds)].slice(0, 5).map((t) => `https://${base}.${t}`);
}

/** The homepage names the company in its title or site name, and says where it works
 *  (Africa, or the country / city on file), so a same-named business elsewhere isn't taken. */
export function homeIsCompany(name: string, html: string, place: string[]): boolean {
  const head = [
    html.match(/<title[^>]*>([\s\S]{0,300}?)<\/title>/i)?.[1] ?? "",
    html.match(/<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)["']/i)?.[1] ?? "",
  ].join(" ").toLowerCase().replace(/[^a-z0-9]/g, "");
  const squashed = name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]/g, "");
  if (squashed.length < 5 || !head.includes(squashed)) return false;
  const body = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").toLowerCase();
  return /\bafrica/.test(body) || place.some((p) => p.length >= 3 && body.includes(p.toLowerCase()));
}

export const COMPANY_SYSTEM = `You read texts about one African startup (a news article, and sometimes its own website) and pull out facts for its profile.
Answer with JSON only:
{"website":"https://..."|null,"one_liner":"what it does, at most 20 words, plain words"|null,"description":"2-3 plain sentences"|null,
 "facts":[{"field":"…","value":"…","quote":"the exact words from the text","source":"article"|"website"}],
 "founders":[{"name":"…","role":"…"|null,"quote":"…","source":"article"|"website"}]}
Fields for "facts" (one entry each; leave a field out when the text does not say it):
- what_it_does: value = the one_liner; quote = the words that say what the company does
- founded_year: four digits
- city: the city of its head office
- hq_country: two-letter ISO code of its head office country
- business_model: one of b2b, b2c, b2b2c, marketplace, b2g
- customers: comma-separated, from: ${CUSTOMERS.join(", ")}
- revenue_model: comma-separated, from: ${REVENUE_MODELS.join(", ")}
- women_led: "true" only when the text says a founder or the CEO is a woman (e.g. "female founder", "she founded"). Never decide from a name.
- impact: comma-separated, from: ${IMPACT.join(", ")}, only when the text says the company works on it
- employee_count: a number the text gives for staff
- countries: comma-separated two-letter ISO codes of countries where it operates
Every quote must be copied word for word from the text named in "source". Only the company named; never facts about investors or other companies.`;

export function companyPrompt(row: EnrichRow, sources: Source[]): { system: string; user: string } {
  const head = `company: ${row.name}${row.sectors?.length ? `\nsectors on file: ${row.sectors.join(", ")}` : ""}${row.website ? `\nwebsite on file: ${row.website}` : ""}`;
  const body = sources.map((s) => fence(s.label, `${s.url}\n${s.text.slice(0, s.label === "article" ? 9000 : 5000)}`)).join("\n");
  return { system: `${COMPANY_SYSTEM}\n${UNTRUSTED_GUARD}`, user: `${head}\n${body}` };
}

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[^a-z0-9%$'". ]+/g, " ").replace(/\s+/g, " ").trim();

/** True when the quote (at least 12 characters) is in the text, ignoring case, punctuation and spacing. */
export function quoteIn(quote: string, text: string): boolean {
  const q = norm(quote);
  return q.length >= 12 && norm(text).includes(q);
}

const ISO = /^[A-Z]{2}$/;
const listOf = <T extends string>(v: string, allowed: readonly T[]) =>
  [...new Set(v.split(/[,;]/).map((x) => x.trim().toLowerCase().replace(/[\s-]+/g, "_")).filter((x): x is T => (allowed as readonly string[]).includes(x)))];

/** Keeps only facts whose quote is in the text they name, with values from the allowed lists. */
export function cleanCompany(raw: unknown, row: EnrichRow, sources: Source[]): CompanyAnswer {
  const r = (raw ?? {}) as Record<string, unknown>;
  const bySrc = new Map(sources.map((s) => [s.label, s]));
  const facts: Fact[] = [];
  const out: CompanyAnswer = {
    id: row.id, website: null, one_liner: null, description: null, founded_year: null, city: null, hq_country: null,
    business_model: null, customers: [], revenue_models: [], women_led: null, impact: [], employee_count: null, countries: [], founders: [], facts,
  };
  const year = new Date().getUTCFullYear();
  const list = Array.isArray(r.facts) ? r.facts : [];
  const done = new Set<string>();
  for (const f of list as Record<string, unknown>[]) {
    const field = String(f?.field ?? "").trim();
    const value = String(f?.value ?? "").replace(/\s+/g, " ").trim();
    const quote = String(f?.quote ?? "").replace(/\s+/g, " ").trim();
    const src = bySrc.get(f?.source === "website" ? "website" : "article");
    if (!field || !value || done.has(field) || !src || !quoteIn(quote, src.text)) continue;
    let keep = true;
    switch (field) {
      case "what_it_does": out.one_liner = value.split(/\s+/).slice(0, 24).join(" ").slice(0, 200); break;
      case "founded_year": {
        const y = Number(value.match(/\d{4}/)?.[0]);
        if (y >= 1990 && y <= year && quote.includes(String(y))) out.founded_year = y; else keep = false; break;
      }
      case "city": if (value.length <= 60 && norm(quote).includes(norm(value))) out.city = value; else keep = false; break;
      case "hq_country": if (ISO.test(value.toUpperCase())) out.hq_country = value.toUpperCase(); else keep = false; break;
      case "business_model": {
        const v = value.toLowerCase().replace(/[^a-z0-9]/g, "");
        if ((BUSINESS_MODELS as readonly string[]).includes(v)) out.business_model = v; else keep = false; break;
      }
      case "customers": out.customers = listOf(value, CUSTOMERS); keep = out.customers.length > 0; break;
      case "revenue_model": out.revenue_models = listOf(value, REVENUE_MODELS); keep = out.revenue_models.length > 0; break;
      case "impact": out.impact = listOf(value, IMPACT); keep = out.impact.length > 0; break;
      case "women_led":
        // Only when the words themselves say it.
        if (/^true$/i.test(value) && /\b(wom[ae]n|female|she|her|ladies|girl)\b/i.test(quote)) out.women_led = true; else keep = false; break;
      case "employee_count": {
        const n = Number(value.replace(/[, ]/g, ""));
        if (Number.isInteger(n) && n > 0 && n < 200000 && norm(quote).replace(/[, ]/g, "").includes(String(n))) out.employee_count = n; else keep = false; break;
      }
      case "countries": out.countries = [...new Set(value.split(/[,;\s]+/).map((x) => x.trim().toUpperCase()).filter((x) => ISO.test(x)))]; keep = out.countries.length > 0; break;
      default: keep = false;
    }
    if (keep) { done.add(field); facts.push({ field, value: field === "what_it_does" ? out.one_liner! : value, quote: quote.slice(0, 400), source_url: src.url }); }
  }
  // The description is a summary: kept only when what it does is backed by a quote.
  if (out.one_liner && typeof r.description === "string") out.description = r.description.replace(/\s+/g, " ").trim().slice(0, 600) || null;
  // The website: the one on file, else one the texts show (a link in the article, or the site we read).
  const site = typeof r.website === "string" ? hostOf(r.website) : null;
  const shown = sources.find((s) => s.label === "website");
  if (!row.website && site && shown && hostOf(shown.url) === site) out.website = `https://${site}`;
  for (const p of (Array.isArray(r.founders) ? r.founders : []) as Record<string, unknown>[]) {
    const name = String(p?.name ?? "").replace(/\s+/g, " ").trim();
    const quote = String(p?.quote ?? "").replace(/\s+/g, " ").trim();
    const src = bySrc.get(p?.source === "website" ? "website" : "article");
    if (!src || name.split(" ").length < 2 || name.length > 60 || !quoteIn(quote, src.text) || !norm(quote).includes(norm(name))) continue;
    if (out.founders.some((x) => x.name.toLowerCase() === name.toLowerCase()) || out.founders.length >= 6) continue;
    const role = typeof p?.role === "string" && p.role.trim() ? p.role.trim().slice(0, 60) : null;
    out.founders.push({ name, role });
    facts.push({ field: "founder", value: role ? `${name} (${role})` : name, quote: quote.slice(0, 400), source_url: src.url });
  }
  return out;
}

// ── What the company's own homepage says ─────────────────────────────────────
const GENERIC_DESC = /just another wordpress|coming soon|under construction|default description|lorem ipsum|welcome to (our|my) (website|site)|^home$|^homepage$/i;
const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&#0?39;|&apos;|&rsquo;/g, "'").replace(/&quot;|&ldquo;|&rdquo;/g, '"').replace(/&nbsp;/g, " ").replace(/&[a-z]+;/g, " ");

/** The homepage's own one-line description (meta description, else og:description), or null when it says nothing useful. */
export function siteDescription(html: string): string | null {
  const pick = (re: RegExp) => html.match(re)?.[1] ?? "";
  const raw = pick(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)
    || pick(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i)
    || pick(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i);
  const d = decode(raw).replace(/\s+/g, " ").trim();
  if (d.length < 25 || d.length > 400 || GENERIC_DESC.test(d) || d.split(" ").length < 5) return null;
  return d;
}

/** After the model: keep the website we found (checked by name), and when the model gave no
 *  "what it does", use the homepage's own description, quoted with the page it came from. */
export function withSiteFacts(ans: CompanyAnswer, row: EnrichRow, found: string | null, desc: string | null, home: string | null): CompanyAnswer {
  const out = { ...ans, facts: [...ans.facts] };
  const host = found ? hostOf(found.startsWith("http") ? found : `https://${found}`) : null;
  if (!row.website && !out.website && host) out.website = `https://${host}`;
  if (!out.one_liner && desc && home) {
    out.one_liner = desc.split(/\s+/).slice(0, 24).join(" ").slice(0, 200);
    out.facts.push({ field: "what_it_does", value: out.one_liner, quote: desc.slice(0, 400), source_url: home });
  }
  return out;
}
