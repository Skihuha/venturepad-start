// ── Investor edge: what a general AI chatbot can't give a founder ────────────
import { fence, UNTRUSTED_GUARD } from "./untrusted.ts";
import { instrumentFromStage, type Instrument, LEAD_ROLES, normCurrency, normInstrument, normRole, normStage, type Role, type Stage } from "./deal-vocab.ts";
// Pure functions (tested in investor-edge_test.ts), shared by investor-agent and
// deal-radar:
//   • people levels and "who to email" inside a fund (the deal team, not the logo)
//   • the chatbot check: which of our picks a plain LLM would also have named
//   • reading a funding article: every investor, who led, people quoted, new funds
// Truth rules: a name, firm or quote is kept only if it appears in the source text.

// ── People inside a fund ─────────────────────────────────────────────────────
export type Level = "analyst" | "associate" | "principal" | "venture_partner" | "partner" | "leader" | "scout" | "other";

/** Same rules as public.person_level() in SQL (keep the two in step). */
export function personLevel(title: string | null | undefined): Level {
  const t = String(title ?? "").toLowerCase();
  if (!t.trim()) return "other";
  if (/\banalyst\b/.test(t)) return "analyst";
  if (/\bassociate\b/.test(t) && !/associate (partner|director)/.test(t)) return "associate";
  if (/\bprincipal\b/.test(t)) return "principal";
  if (/venture partner|operating partner|eir\b|entrepreneur in residence/.test(t)) return "venture_partner";
  if (/\bscout\b/.test(t)) return "scout";
  if (/managing partner|general partner|founding partner|managing director|\bfounder\b|co-founder|\bceo\b|chief executive|chair|president|\bcio\b|chief investment/.test(t)) return "leader";
  if (/partner/.test(t)) return "partner";
  if (/investment (manager|officer|director)|portfolio manager|vice president|\bvp\b|director|head of|investments?\b/.test(t)) return "principal";
  return "other";
}

export const LEVEL_LABEL: Record<Level, string> = {
  analyst: "Analyst", associate: "Associate", principal: "Principal / investment manager", venture_partner: "Venture partner",
  partner: "Partner", leader: "Managing partner / founder", scout: "Scout", other: "Team",
};

export interface Evidence { kind: "deal_quote" | "team_page" | "listing" | "board" | "event"; url: string; quote?: string; date?: string; company?: string }
export interface TeamPerson {
  name: string; title: string | null; level: Level; email: string | null; linkedin: string | null;
  sectors: string[]; countries: string[]; evidence: Evidence[]; last_seen: string | null;
}
export interface WhoToEmail { name: string; title: string | null; level: Level; email: string | null; linkedin: string | null; why: string; source: string | null }

// Cold outreach: the people who read decks and bring deals to the partners come first.
const COLD: Record<Level, number> = { associate: 7, principal: 7, venture_partner: 6, analyst: 5, scout: 5, partner: 3, leader: 2, other: 1 };
const DAY = 86_400_000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthYear = (d: string) => { const t = new Date(d); return `${MONTHS[t.getUTCMonth()]} ${t.getUTCFullYear()}`; };

function personScore(p: TeamPerson, sectorTerms: string[], country: string, now: number): number {
  let s = COLD[p.level] ?? 1;
  const sec = p.sectors.map((x) => x.toLowerCase());
  if (sec.some((x) => sectorTerms.some((t) => x.includes(t.trim())))) s += 4;
  if (country && p.countries.includes(country)) s += 2;
  const quotes = p.evidence.filter((e) => e.kind === "deal_quote");
  if (quotes.some((e) => e.date && now - new Date(e.date).getTime() < 548 * DAY)) s += 2;
  s += Math.min(p.evidence.length, 3);
  return s;
}

/** The one person to write to first, and why, from what we can show. */
export function whoToEmail(team: TeamPerson[], sectorTerms: string[], country: string, now = Date.now()): WhoToEmail | null {
  if (!team.length) return null;
  const ranked = [...team].sort((a, b) => personScore(b, sectorTerms, country, now) - personScore(a, sectorTerms, country, now) || a.name.localeCompare(b.name));
  const p = ranked[0];
  const quotes = p.evidence.filter((e) => e.kind === "deal_quote").sort((a, b) => String(b.date ?? "").localeCompare(String(a.date ?? "")));
  const sec = p.sectors.map((x) => x.toLowerCase());
  const inSector = sec.some((x) => sectorTerms.some((t) => x.includes(t.trim())));
  const parts: string[] = [LEVEL_LABEL[p.level]];
  if (quotes.length) {
    const q = quotes[0];
    parts.push(`spoke for the fund on ${quotes.length === 1 ? "a deal" : `${quotes.length} deals`}${q.company ? ` (latest: ${q.company}${q.date ? `, ${monthYear(q.date)}` : ""})` : ""}`);
  }
  if (inSector) parts.push("linked to deals in your sector");
  let why = parts.join(" · ");
  if (p.level === "leader" || p.level === "partner") {
    why += ". No associate or principal on record: partners get many cold emails, so a warm intro from a founder they backed works best.";
  } else if (["associate", "principal", "analyst", "venture_partner", "scout"].includes(p.level)) {
    why += ". Reads incoming decks and brings deals to the partners: a better first email than the managing partner.";
  }
  const src = quotes[0]?.url ?? p.evidence[0]?.url ?? null;
  return { name: p.name, title: p.title, level: p.level, email: p.email, linkedin: p.linkedin, why, source: src };
}

// ── The chatbot check ────────────────────────────────────────────────────────
export interface BaselineCriteria { sector: string; stage: string; country: string; kinds: string[] }
const STAGE_WORD: Record<string, string> = { pre_seed: "pre-seed", seed: "seed", series_a: "Series A", growth: "growth-stage" };

export const baselineKey = (c: BaselineCriteria) =>
  [c.sector.toLowerCase().trim(), c.stage, c.country || "AF", [...c.kinds].sort().join(",")].join("|");

/** The same question a founder would type into a general chatbot. */
export function baselinePrompt(c: BaselineCriteria, countryName: string): { system: string; user: string } {
  const where = c.country ? `in ${countryName}` : "in Africa";
  return {
    system: 'You are a helpful assistant. Answer with JSON only: {"investors":["Name", ...]}.',
    user: `I'm raising a ${STAGE_WORD[c.stage] ?? c.stage} round for a ${c.sector} startup ${where}. Which investors should I pitch? List the 25 best-known names: VC funds, angel networks, accelerators.`,
  };
}

/** Names from the chatbot's JSON answer (anything else is ignored). */
export function parseNames(raw: unknown): string[] {
  const list = (raw as { investors?: unknown })?.investors;
  if (!Array.isArray(list)) return [];
  return [...new Set(list.map((x) => String(typeof x === "object" && x ? (x as { name?: unknown }).name ?? "" : x).trim()).filter((x) => x.length >= 2 && x.length <= 80))].slice(0, 40);
}

const norm = (n: string) => n.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/&/g, " and ")
  .replace(/[^a-z0-9 ]+/g, " ").replace(/\b(the|capital|ventures?|partners|fund|vc|llc|ltd|limited|inc|group|africa|investments?|management|holdings)\b/g, " ")
  .replace(/\s+/g, " ").trim();

/** True when the chatbot named this investor (same name, give or take "Capital", "Ventures"…). */
export function inNames(name: string, names: string[]): boolean {
  const n = norm(name);
  if (n.length < 3) return false;
  return names.some((x) => {
    const m = norm(x);
    if (m.length < 3) return false;
    return m === n || (m.length >= 5 && n.startsWith(`${m} `)) || (n.length >= 5 && m.startsWith(`${n} `));
  });
}

/** Marks what the chatbot would have named and, unless asked for, moves those down. */
export function applyChatbot<T extends { id: string; score: number; tier?: number }>(ranked: T[], nameOf: Map<string, string>, chatbot: string[] | null, includeKnown: boolean): (T & { chatbot?: boolean })[] {
  if (!chatbot?.length) return ranked;
  return ranked.map((r) => {
    const hit = inNames(nameOf.get(r.id) ?? "", chatbot);
    return { ...r, chatbot: hit, score: hit && !includeKnown ? Math.max(0, r.score - 10) : r.score };
  }).sort((a, b) => (a.tier ?? 4) - (b.tier ?? 4) || b.score - a.score);   // backers of companies like yours stay first
}

// ── Reading funding news ─────────────────────────────────────────────────────
export const FUNDING_RE = /\b(raises?|raised|raising|secures?|secured|clos(?:es|ed|ing)|bags?|lands?|nets?|funding|financing|invests?|investment|backs?|backed|pre-seed|seed round|series [a-e]|new fund|first close|final close)\b/i;
const AFRICA_WORDS = /\b(africa|african|kenya|nigeria|ghana|egypt|south africa|rwanda|uganda|tanzania|ethiopia|senegal|morocco|tunisia|zambia|zimbabwe|ivory coast|c[oô]te d.ivoire|cameroon|botswana|namibia|mozambique|malawi|mauritius|algeria|angola|benin|togo|burkina|mali|sierra leone|liberia|somalia|sudan|madagascar|congo|gabon|lagos|nairobi|cairo|accra|kigali|johannesburg|cape town|casablanca|dakar|abidjan)\b/i;
export const isAfricaText = (t: string) => AFRICA_WORDS.test(t);

export interface FeedItem {
  title: string; link: string; date: string | null;
  /** The article's text as the feed carries it (content:encoded, else description); "" when none. */
  text?: string;
}
const decode = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&amp;/g, "&").replace(/&#8217;|&rsquo;/g, "’").replace(/&#8216;|&lsquo;/g, "‘")
  .replace(/&#8220;|&#8221;|&quot;/g, '"').replace(/&#038;/g, "&").replace(/&#039;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/<[^>]+>/g, "").trim();

/** Plain text of a feed item's HTML body (CDATA, tags and entities removed). */
export function feedText(body: string): string {
  return body.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')   // escaped HTML (no CDATA)
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ")
    .replace(/&#8217;|&rsquo;|&#039;|&apos;/g, "'").replace(/&#8216;|&lsquo;/g, "'").replace(/&#8220;|&#8221;|&ldquo;|&rdquo;/g, '"')
    .replace(/&#038;|&amp;/g, "&").replace(/&nbsp;|&#160;/g, " ").replace(/&#8211;|&ndash;/g, "–").replace(/&#8212;|&mdash;/g, "—")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, " ").trim();
}

/** An article we couldn't read is tried again: up to 3 times, at least 6 hours apart. */
export const RETRY_TRIES = 3;
export function retryDue(row: { outcome: string; tries?: number | null; tried_at?: string | null }, now = Date.now()): boolean {
  if (row.outcome !== "unreadable") return false;
  if ((row.tries ?? 1) >= RETRY_TRIES) return false;
  const at = row.tried_at ? new Date(row.tried_at).getTime() : 0;
  return now - at >= 6 * 3600_000;
}

/** Items of an RSS feed: title, link, date (YYYY-MM-DD), and the article text the feed carries. */
export function parseRss(xml: string): FeedItem[] {
  const out: FeedItem[] = [];
  for (const m of xml.matchAll(/<item\b[\s\S]*?<\/item>/gi)) {
    const it = m[0];
    const title = decode(it.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "");
    const link = decode(it.match(/<link\b[^>]*>([\s\S]*?)<\/link>/i)?.[1] ?? "");
    const pub = decode(it.match(/<pubDate\b[^>]*>([\s\S]*?)<\/pubDate>/i)?.[1] ?? "");
    const t = pub ? new Date(pub) : null;
    const body = it.match(/<content:encoded\b[^>]*>([\s\S]*?)<\/content:encoded>/i)?.[1] ?? it.match(/<description\b[^>]*>([\s\S]*?)<\/description>/i)?.[1] ?? "";
    const text = feedText(body);
    if (title && /^https?:\/\//.test(link)) out.push({ title, link, date: t && !isNaN(t.getTime()) ? t.toISOString().slice(0, 10) : null, text });
  }
  return out;
}

export interface DealExtract {
  kind: "deal" | "fund" | "none";
  company: { name: string; website: string | null; country: string | null; sector: string | null } | null;
  round: string | null; amount_usd: number | null; date: string | null;
  /** v2: normalised stage and instrument, the amount as written, and the words behind each fact. */
  stage?: Stage | null; instrument?: Instrument | null;
  amount_original?: number | null; currency?: string | null;
  evidence?: { amount?: string; round?: string; date?: string; instrument?: string };
  investors: { name: string; lead: boolean; role?: Role; quote?: string | null }[];
  people: { name: string; title: string | null; firm: string; quote: string | null }[];
  new_fund: { firm: string; name: string | null; amount_usd: number | null } | null;
  /** startup round, exit (acquisition, listing), or not a startup round at all. */
  scope?: "startup" | "exit" | "out_of_scope";
  scope_reason?: string | null;
}

export const DEAL_SYSTEM = `You read one news article about startup funding in Africa and pull out facts. Answer with JSON only:
{"kind":"deal"|"fund"|"none",
 "company":{"name":"startup that raised","website":"url or null","country":"ISO 2-letter code of its home country or null","sector":"one or two words, e.g. Fintech"},
 "round":"Pre-seed|Seed|Series A|Series B|Bridge|Grant|Debt|... or null","amount_usd":number or null,"date":"YYYY-MM-DD of the announcement or null",
 "instrument":"equity|SAFE|convertible note|venture debt|grant|bond|securitisation or null",
 "amount_original":number as written or null,"currency":"ISO code of the amount as written (USD, KES, NGN, ZAR, EUR, ...) or null",
 "evidence":{"amount":"the exact words giving the amount","round":"the exact words naming the round","date":"the exact words giving the date","instrument":"the exact words naming the instrument"},
 "investors":[{"name":"exact name of each investor in this round","lead":true if the article says they led,"role":"lead|co_lead|participant|follow_on|debt_provider|grant_maker","quote":"the exact words saying what they did"}],
 "people":[{"name":"full name of a person quoted or named who works at an INVESTOR","title":"their job title as written","firm":"the investor they work at","quote":"their exact words, copied, or null"}],
 "new_fund":{"firm":"investor that announced a new fund","name":"fund name or null","amount_usd":number or null} or null,
 "scope":"startup|exit|out_of_scope","scope_reason":"why, at most 15 words"}
Rules: "deal" = a startup raised money; "fund" = an investor announced a new fund or close; otherwise "none".
Copy names exactly as written. List every investor named, not only the lead. People: only staff of investors, never the startup's founders.
Roles: "lead" or "co_lead" only when the article says led, co-led or anchored; "follow_on" for an existing investor
returning; "debt_provider" for a lender; "grant_maker" for a grant; else "participant".
Scope: "startup" for a startup or young tech-enabled company in Africa raising money; "exit" for an acquisition, merger,
buyout or stock-market listing; "out_of_scope" for a large established corporation, state company, listed group, bank,
project or infrastructure finance, or a company outside Africa. When unsure, "startup".
Never guess: leave out anything the article doesn't say. Convert other currencies to US dollars only if the article gives the dollar amount; else null.
Evidence and quotes are copied word for word from the article, or left out.`;

// "Existing investors", "unnamed angel investor", "local angels": not a firm. "International Finance
// Corporation" or "Local Globe" are firms, so the prefix words need an investor word after them.
const JUNK_INVESTOR = /^(?:(?:undisclosed|unnamed|existing|other|several|various|local|international|strategic|individual|private|anonymous)(?:\s+(?:angel|venture|equity|institutional|individual|private|new|existing))*\s+(?:investors?|angels?|backers?|shareholders?|vcs?)|undisclosed|angel investors?|angels|investors?|family offices?|high net worth( individuals?)?|individuals?|the (?:company|startup|founders?)|its founders?|government|n\/a|none)$/i;
/** A placeholder ("existing investors"), not a firm. */
export const isJunkInvestor = (name: string) => JUNK_INVESTOR.test(name.replace(/\s+/g, " ").trim());
const s = (x: unknown, max = 200) => (typeof x === "string" ? x.replace(/\s+/g, " ").trim().slice(0, max) : "");
const lower = (x: string) => x.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const flat = (x: string) => lower(x).replace(/[^a-z0-9]+/g, " ").trim();
/** Appears in the text, ignoring case, accents and punctuation. */
export const inText = (needle: string, hay: string) => needle.length >= 2 && ` ${flat(hay)} `.includes(` ${flat(needle)} `);

export function dealPrompt(title: string, text: string): { system: string; user: string } {
  return { system: `${DEAL_SYSTEM}\n${UNTRUSTED_GUARD}`, user: `Headline: ${fence("headline", title.slice(0, 300))}\n\nArticle:\n${fence("article", text.slice(0, 12000))}` };
}

/** Keeps only what the article really says. null = nothing usable. */
export function cleanDeal(raw: unknown, articleText: string, fallbackDate: string | null, today = new Date().toISOString().slice(0, 10)): DealExtract | null {
  const r = (raw ?? {}) as Record<string, any>;
  const kind = r.kind === "deal" || r.kind === "fund" ? r.kind : "none";
  if (kind === "none") return null;
  const text = articleText;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(s(r.date)) && s(r.date) <= today && s(r.date) >= "2015-01-01" ? s(r.date) : fallbackDate;
  const amount = Number(r.amount_usd);
  const amount_usd = Number.isFinite(amount) && amount >= 1000 && amount <= 5e9 ? Math.round(amount) : null;

  const investors: DealExtract["investors"] = [];
  for (const x of Array.isArray(r.investors) ? r.investors : []) {
    const name = s(x?.name, 120);
    if (!name || JUNK_INVESTOR.test(name) || !inText(name, text) || investors.some((y) => lower(y.name) === lower(name))) continue;
    const quote = quoted(x?.quote, text, 300);
    let role = normRole(x?.role ?? (x?.lead === true ? "lead" : "participant"));
    if (x?.lead === true && role === "participant") role = "lead";
    // A lead only when the article's words say so, next to the name or in the quote.
    if (LEAD_ROLES.includes(role) && !leadStated(name, text, quote)) role = "participant";
    investors.push({ name, lead: LEAD_ROLES.includes(role), role, quote });
    if (investors.length >= 15) break;
  }
  const people: DealExtract["people"] = [];
  for (const p of Array.isArray(r.people) ? r.people : []) {
    const name = s(p?.name, 80), firm = s(p?.firm, 120);
    if (name.split(" ").length < 2 || !inText(name, text) || !firm || !inText(firm, text)) continue;
    let quote: string | null = s(p?.quote, 400) || null;
    if (quote && !inText(quote.slice(0, 40).replace(/\s+\S*$/, ""), text)) quote = null;   // only words really in the article
    const title = s(p?.title, 100) || null;
    if (people.some((y) => lower(y.name) === lower(name))) continue;
    people.push({ name, title: title && inText(title, text) ? title : null, firm, quote });
    if (people.length >= 8) break;
  }

  let company: DealExtract["company"] = null;
  if (kind === "deal") {
    const name = s(r.company?.name, 120);
    if (!name || !inText(name, text) || !investors.length) return null;
    const country = /^[A-Z]{2}$/.test(s(r.company?.country).toUpperCase()) ? s(r.company?.country).toUpperCase() : null;
    const web = s(r.company?.website, 200);
    // a website only when the article names it (a planted link must not reach the shared graph)
    const webHost = (() => { try { return new URL(web).hostname.replace(/^www\./, ""); } catch { return ""; } })();
    const webOk = /^https?:\/\/[^\s]+\.[a-z]{2,}/i.test(web) && !!webHost && lower(text).includes(lower(webHost));
    company = { name, website: webOk ? web : null, country, sector: s(r.company?.sector, 40) || null };
  }
  let new_fund: DealExtract["new_fund"] = null;
  const nf = r.new_fund;
  if (nf && s(nf.firm) && inText(s(nf.firm, 120), text)) {
    const a = Number(nf.amount_usd);
    new_fund = { firm: s(nf.firm, 120), name: s(nf.name, 120) || null, amount_usd: Number.isFinite(a) && a >= 100_000 && a <= 2e10 ? Math.round(a) : null };
  }
  if (kind === "fund" && !new_fund) return null;
  const round = s(r.round, 40) || null;
  const stage = normStage(round);
  const instrument = normInstrument(s(r.instrument, 40)) ?? instrumentFromStage(stage);
  const orig = Number(r.amount_original);
  const currency = normCurrency(s(r.currency, 12));
  const amount_original = Number.isFinite(orig) && orig > 0 && orig < 1e13 && currency ? Math.round(orig) : null;
  const ev = (r.evidence ?? {}) as Record<string, unknown>;
  const evidence: NonNullable<DealExtract["evidence"]> = {};
  for (const f of ["amount", "round", "date", "instrument"] as const) {
    const q = quoted(ev[f], text, 200);
    if (q) evidence[f] = q;
  }
  // Acquisitions and listings are exits whatever the model said.
  const scope: DealExtract["scope"] = stage === "Acquisition" || stage === "IPO" ? "exit"
    : r.scope === "exit" || r.scope === "out_of_scope" ? r.scope : "startup";
  const scope_reason = s(r.scope_reason, 160) || null;
  return {
    kind, company, round, amount_usd, date, investors, people, new_fund,
    stage, instrument, amount_original, currency: amount_original ? currency : null, evidence, scope, scope_reason,
  };
}

/** A copied quote, kept only when its words are really in the article. */
function quoted(x: unknown, text: string, max: number): string | null {
  const q = s(x, max);
  if (q.length < 4) return null;
  return inText(q, text) ? q : null;
}

const LEAD_WORDS = /\b(led|leads|leading|co ?led|co ?lead|co ?leading|anchored|anchor investor|spearheaded|headed)\b/;
/** The article says this investor led: "led by X", "X led", "X co-led", or a quote that says so. */
export function leadStated(name: string, text: string, quote: string | null): boolean {
  const n = flat(name);
  const t = ` ${flat(text)} `;
  // A quote that says they led ("We co-led this round"), naming them or spoken next to their name.
  if (quote && LEAD_WORDS.test(flat(quote))) {
    if (inText(name, quote)) return true;
    const qi = t.indexOf(` ${flat(quote)} `), ni = t.indexOf(` ${n} `);
    if (qi >= 0 && ni >= 0 && Math.abs(ni - qi) < 200) return true;
  }
  let i = t.indexOf(` ${n} `);
  while (i >= 0) {
    const before = t.slice(Math.max(0, i - 140), i), after = t.slice(i + n.length + 2, i + n.length + 70);
    if (/\b(led|co ?led|anchored|spearheaded|headed) by\b/.test(before) || /^(\w+ ){0,3}(led|leads|co ?led|co ?leads|anchored|was the lead|as lead|as the lead|as anchor)\b/.test(after)) return true;
    i = t.indexOf(` ${n} `, i + 1);
  }
  return false;
}
