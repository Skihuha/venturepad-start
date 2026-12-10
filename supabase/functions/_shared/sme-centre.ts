// ── SME Support Centre (sme-supportcentre.com) ──────────────────────────────
// Two public portals, both WordPress "Ninja Tables" that the page loads from
// admin-ajax as JSON (the same request a visitor's browser makes):
//   /trade-events/          trade fairs, expos and business forums across Africa
//   /funding-opportunities/ grants and funding calls for African businesses
// The data URL carries a nonce, so it is read from the page each run.
import type { RawEvent } from "./events-core.ts";

export const SME_EVENTS_PAGE = "https://sme-supportcentre.com/trade-events/";
export const SME_FUNDING_PAGE = "https://sme-supportcentre.com/funding-opportunities/";
const UA = "Mozilla/5.0 (compatible; VenturePrepFeeds/1.0; +https://ventureprepservices.com)";

/** The table's JSON data URL, from the page's inline settings. */
export function tableDataUrl(html: string): string | null {
  const m = /"data_request_url":"([^"]+)"/.exec(html);
  if (!m) return null;
  const url = m[1].replace(/\\u0026/g, "&").replace(/\\\//g, "/");
  return url.startsWith("https://sme-supportcentre.com/") ? url : null;
}

export interface TableRow { id: number; value: Record<string, string> }

/** Fetch every row of the table on a portal page. */
export async function fetchTable(page: string, timeoutMs = 25_000): Promise<TableRow[]> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(page, { signal: ctrl.signal, headers: { "user-agent": UA, accept: "text/html" } });
    if (!res.ok) throw new Error(`page HTTP ${res.status}`);
    const url = tableDataUrl(await res.text());
    if (!url) throw new Error("no table on the page");
    const data = await fetch(url, { signal: ctrl.signal, headers: { "user-agent": UA, referer: page, accept: "application/json" } });
    if (!data.ok) throw new Error(`table HTTP ${data.status}`);
    const rows = await data.json();
    if (!Array.isArray(rows)) throw new Error("table is not a list");
    return rows.map((r: any) => ({ id: Number(r?.value?.___id___ ?? 0), value: r?.value ?? {} })).filter((r) => r.id > 0);
  } finally { clearTimeout(t); }
}

const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&#0?39;|&rsquo;|&#8217;/g, "'").replace(/&quot;|&#8220;|&#8221;/g, '"')
  .replace(/&nbsp;/g, " ").replace(/&#8211;|&ndash;/g, "–").replace(/&#038;/g, "&");
export const text = (s: unknown) => typeof s === "string" ? decode(s.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, " ")).replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim() : "";

/** Links in a cell: [{url, label}] (http(s) only). */
export function links(cell: unknown): Array<{ url: string; label: string }> {
  if (typeof cell !== "string") return [];
  const out: Array<{ url: string; label: string }> = [];
  for (const m of cell.matchAll(/<a\s[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    const url = decode(m[1]).trim();
    if (/^https?:\/\//i.test(url)) out.push({ url, label: text(m[2]) });
  }
  if (!out.length) for (const m of cell.matchAll(/https?:\/\/[^\s"<>]+/g)) out.push({ url: m[0], label: "" });
  return out;
}

// ── Dates ─────────────────────────────────────────────────────────────────────
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MON = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const iso = (y: number, m: number, d: number) => {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? dt.toISOString().slice(0, 10) : null;
};
const mon = (s: string) => MONTHS.indexOf(s.slice(0, 3).toLowerCase()) + 1;

/** "08 - 11 December 2026", "30 November - 03 December 2026", "02 December 2026".
 *  Several runs ("10 - 11 March 2027 (Cape Town); 16 - 17 March 2027 (Jo'burg)") give the first.
 *  "TBC" and other text give null. */
export function parseEventDates(s: string): { start: string; end: string | null } | null {
  const first = s.split(/;/)[0];
  const range = new RegExp(`(\\d{1,2})(?:\\s+${MON})?(?:\\s+(\\d{4}))?\\s*[-–]\\s*(\\d{1,2})\\s+${MON}\\s+(\\d{4})`, "i").exec(first);
  if (range) {
    const [, d1, m1, y1, d2, m2, y2] = range;
    const endY = Number(y2), endM = mon(m2);
    const startM = m1 ? mon(m1) : endM;
    const startY = y1 ? Number(y1) : (startM > endM ? endY - 1 : endY);
    const start = iso(startY, startM, Number(d1)), end = iso(endY, endM, Number(d2));
    return start && end ? { start, end: end > start ? end : null } : null;
  }
  const one = new RegExp(`(\\d{1,2})\\s+${MON}\\s+(\\d{4})`, "i").exec(first);
  if (one) { const d = iso(Number(one[3]), mon(one[2]), Number(one[1])); return d ? { start: d, end: null } : null; }
  return null;
}

/** Deadline cell: "02/12/2026" (d/m/y), "Round 1: 29-11-2026, Round 2: 01-03-2027", "Rolling", "Open".
 *  Gives the next date on or after `today` (rounds already passed are skipped). */
export function parseDeadline(s: string, today: string): { date: string | null; rolling: boolean; past: boolean } {
  const dates: string[] = [];
  for (const m of s.matchAll(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b/g)) {
    const d = iso(Number(m[3]), Number(m[2]), Number(m[1]));
    if (d) dates.push(d);
  }
  for (const m of s.matchAll(new RegExp(`(\\d{1,2})\\s+${MON}\\s+(\\d{4})`, "gi"))) {
    const d = iso(Number(m[3]), mon(m[2]), Number(m[1]));
    if (d) dates.push(d);
  }
  // Day/month without a year ("Bi-annual: 30/06 and 31/12"): the next time it comes round.
  if (!dates.length) for (const m of s.matchAll(/\b(\d{1,2})\/(\d{1,2})\b(?![/.-]\d)/g)) {
    const y = Number(today.slice(0, 4));
    const d = [iso(y, Number(m[2]), Number(m[1])), iso(y + 1, Number(m[2]), Number(m[1]))].find((x) => x && x >= today);
    if (d) dates.push(d);
  }
  if (dates.length) {
    const next = dates.filter((d) => d >= today).sort()[0];
    return { date: next ?? null, rolling: false, past: !next };
  }
  return { date: null, rolling: /\b(rolling|open|ongoing|continuous)\b/i.test(s) && !/specific deadline/i.test(s), past: false };
}

// ── Countries → the codes opportunities use (ISO2, or AFRICA / EAST_AFRICA … / GLOBAL) ──
const COUNTRY: Record<string, string> = {
  algeria: "DZ", angola: "AO", benin: "BJ", botswana: "BW", "burkina faso": "BF", burundi: "BI", "cabo verde": "CV", "cape verde": "CV",
  cameroon: "CM", "central african republic": "CF", chad: "TD", comoros: "KM", congo: "CG", "democratic republic of the congo": "CD", drc: "CD",
  "dr congo": "CD", djibouti: "DJ", egypt: "EG", "equatorial guinea": "GQ", eritrea: "ER", eswatini: "SZ", ethiopia: "ET", gabon: "GA",
  gambia: "GM", "the gambia": "GM", ghana: "GH", guinea: "GN", "guinea-bissau": "GW", "ivory coast": "CI", "côte d'ivoire": "CI", "cote d'ivoire": "CI",
  kenya: "KE", lesotho: "LS", liberia: "LR", libya: "LY", madagascar: "MG", malawi: "MW", mali: "ML", mauritania: "MR", mauritius: "MU",
  morocco: "MA", mozambique: "MZ", namibia: "NA", niger: "NE", nigeria: "NG", rwanda: "RW", senegal: "SN", seychelles: "SC",
  "sierra leone": "SL", somalia: "SO", "south africa": "ZA", "south sudan": "SS", sudan: "SD", tanzania: "TZ", togo: "TG", tunisia: "TN",
  uganda: "UG", zambia: "ZM", zimbabwe: "ZW",
};
const REGION: Array<[RegExp, string]> = [
  [/\bglobal|worldwide|international|all countries|low- and middle-income|lmics?\b|\boda\b|oda-eligible|oecd|developing (countries|markets)|commonwealth/i, "GLOBAL"],
  [/\beast(ern)? africa/i, "EAST_AFRICA"], [/\bwest(ern)? africa/i, "WEST_AFRICA"], [/\bnorth(ern)? africa/i, "NORTH_AFRICA"],
  [/\bsouthern africa/i, "SOUTHERN_AFRICA"], [/\bcentral africa/i, "CENTRAL_AFRICA"],
  [/\b(sub-saharan )?africa(n)?\b(?! *(?:union|development))/i, "AFRICA"],
];
export function countryCodes(s: string): string[] {
  const lower = ` ${s.toLowerCase()} `;
  const out = new Set<string>();
  // Longest names first so "south sudan" doesn't also count as "sudan".
  let rest = lower;
  for (const name of Object.keys(COUNTRY).sort((a, b) => b.length - a.length)) {
    const re = new RegExp(`(^|[^a-z])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=[^a-z]|$)`, "g");
    if (re.test(rest)) { out.add(COUNTRY[name]); rest = rest.replace(re, "$1 "); }
  }
  for (const [re, code] of REGION) {
    if (code === "AFRICA" && [...out].some((c) => c.endsWith("_AFRICA"))) continue; // "East Africa" already says it
    if (re.test(rest)) out.add(code);
  }
  return [...out].slice(0, 12);
}

// ── Rows → our shapes ─────────────────────────────────────────────────────────
export const rowUrl = (page: string, id: number) => `${page}#nt-${id}`;

/** A trade-events row as an event (its own website as the link). */
export function smeEvent(r: TableRow): RawEvent | null {
  const v = r.value;
  const title = text(v.eventname);
  const dates = parseEventDates(text(v.date));
  if (!title || !dates) return null;
  const venue = text(v.venue) || null;
  const country = text(v.country) || null;
  const site = links(v.link)[0]?.url ?? rowUrl(SME_EVENTS_PAGE, r.id);
  return {
    source: "sme", url: site, title: title.slice(0, 200), start: dates.start, end: dates.end,
    venue, address: venue, city: null, country, online: /\b(online|virtual)\b/i.test(`${venue} ${country}`),
    organizer: null, description: text(v.eventdescription) || null, price: null, image: null, attendees: null,
  };
}

export interface SmeFunding {
  id: number; source_url: string; funder: string; text: string; sectors: string[]; countries: string[];
  countriesText: string; apply: Array<{ url: string; label: string }>; deadlineText: string;
  deadline: string | null; rolling: boolean; past: boolean;
}

export function smeFunding(r: TableRow, today: string): SmeFunding | null {
  const v = r.value;
  const funder = text(v.funder);
  const body = text(v.update);
  if (!funder || !body) return null;
  const deadlineText = text(v.applicationdeadline);
  const dl = parseDeadline(deadlineText, today);
  const countriesText = text(v.countries);
  return {
    id: r.id, source_url: rowUrl(SME_FUNDING_PAGE, r.id), funder: funder.slice(0, 120), text: body,
    sectors: text(v.sector).split(/[,;/\n]|\s+(?:and|&)\s+(?=[A-Z])/).map((s) => s.trim().replace(/\.$/, "")).filter((s) => s && s.length <= 40).slice(0, 3),
    countries: countryCodes(countriesText), countriesText, apply: links(v.link), deadlineText,
    deadline: dl.date, rolling: dl.rolling, past: dl.past,
  };
}

/** A title from the call's own words: "Applications are open for the X, a …" -> "X". */
export function fundingTitle(f: SmeFunding): string {
  const m = /\b(?:open for|applications? for|calls? for|invites? applications (?:for|to)|accepting applications for|now open[:,]?)\s+(?:the\s+)?(.{6,110}?)(?:,|\s+(?:a|an|which|that|to|for|aimed|designed|offering|supporting|seeking)\s|\.|\(|$)/i.exec(f.text);
  if (m && !/^(proposals|applications|startups|businesses|entrepreneurs|organisations|organizations)$/i.test(m[1].trim())) return m[1].trim().replace(/\s+/g, " ");
  const label = f.apply.find((a) => a.label && !/^https?:/i.test(a.label) && a.label.length > 6)?.label;
  if (label) return label.slice(0, 120);
  return `${f.funder} funding call`;
}

// ── Same call listed twice ────────────────────────────────────────────────────
// SME Support Centre often lists one call several times (re-posted weeks apart,
// under slightly different names). The apply page is what makes it the same call.
/** The apply page without query, fragment or trailing slash; null for a bare homepage. */
export function applyKey(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    const path = u.pathname.replace(/\/+$/, "").toLowerCase();
    if (!path) return null; // a homepage can hold many calls
    return `${u.hostname.replace(/^www\./, "").toLowerCase()}${path}`;
  } catch { return null; }
}

export interface ListedCall { id: string; slug: string; status: string; deadline: string | null; application_url: string | null; data_source: string | null; created_at: string }

/** Rows that repeat another listing's call: one per apply page is kept (shown first,
 *  then still dated, then oldest); only rows from `source` are ever dropped. */
export function duplicateCalls(rows: ListedCall[], source: string, today: string): Array<{ id: string; keeper: ListedCall }> {
  const rank = (r: ListedCall) => [r.status === "open" ? 0 : r.status === "upcoming" ? 1 : 2, r.deadline && r.deadline >= today ? 0 : 1];
  const groups = new Map<string, ListedCall[]>();
  for (const r of rows) {
    const k = applyKey(r.application_url);
    if (k) groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  const out: Array<{ id: string; keeper: ListedCall }> = [];
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    const sorted = [...g].sort((a, b) => {
      const [a1, a2] = rank(a), [b1, b2] = rank(b);
      return a1 - b1 || a2 - b2 || a.created_at.localeCompare(b.created_at);
    });
    const keeper = sorted[0];
    for (const r of sorted.slice(1)) if (r.data_source === source) out.push({ id: r.id, keeper });
  }
  return out;
}
