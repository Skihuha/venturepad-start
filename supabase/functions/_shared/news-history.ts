// ── History: funding articles from news sites' own archives, 2015 onward ────────
// Investors look at 6–7 years of rounds, and our deals before 2026 were thin. The
// sites that covered African rounds then still host the articles. For each site in
// history_sites we list its posts one year at a time:
//   1. the WordPress posts API (/wp-json/wp/v2/posts?after=…&before=…): title, link and date;
//   2. otherwise its sitemaps, keeping article URLs whose path has the year (/2015/06/…),
//      with the slug as the title;
//   3. otherwise (the site refuses us, or its addresses carry no year) the Internet
//      Archive's capture index, one month at a time: every page the Archive saw first
//      that month, with the slug as the title.
// Only funding headlines are kept (FUNDING_RE, plus an Africa mention for global sites),
// then deal-radar reads them like any other article. An article that is gone is read
// from its Internet Archive copy, which is then the cited source.
import { FUNDING_RE, isAfricaText } from "./investor-edge.ts";
import { isCohortHeadline } from "./cohorts.ts";

export const HISTORY_FIRST_YEAR = 2015;
export const HISTORY_LAST_YEAR = 2025;   // the current year comes from the daily feeds

export type Cursor =
  | { method: "wp"; year: number; page: number }
  | { method: "sitemap"; maps: string[]; i: number }
  | { method: "archive"; year: number; month: number }
  | { method: "none" };

export type Candidate = { url: string; title: string; year: number; published_on: string | null };

/** One page of a WordPress site's posts for one year, oldest first. */
export function wpPostsUrl(domain: string, year: number, page: number): string {
  const q = new URLSearchParams({
    after: `${year}-01-01T00:00:00`, before: `${year + 1}-01-01T00:00:00`,
    per_page: "100", page: String(page), orderby: "date", order: "asc", _fields: "link,title,date",
  });
  return `https://${domain}/wp-json/wp/v2/posts?${q}`;
}

const decode = (s: string) => s
  .replace(/<[^>]+>/g, "")
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
  .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#039;|&apos;/g, "'").replace(/&nbsp;/g, " ")
  .replace(/\s+/g, " ").trim();

/** The posts in a WordPress API answer; null when the answer isn't a list of posts. */
export function parseWpPosts(body: string): { url: string; title: string; date: string | null }[] | null {
  let v: unknown;
  try { v = JSON.parse(body); } catch { return null; }
  if (!Array.isArray(v)) return null;
  const out: { url: string; title: string; date: string | null }[] = [];
  for (const p of v as Record<string, unknown>[]) {
    const url = typeof p?.link === "string" ? p.link : "";
    const t = p?.title as { rendered?: unknown } | string | undefined;
    const title = decode(typeof t === "string" ? t : typeof t?.rendered === "string" ? t.rendered : "");
    const date = typeof p?.date === "string" && /^\d{4}-\d{2}-\d{2}/.test(p.date) ? p.date.slice(0, 10) : null;
    if (/^https?:\/\//.test(url)) out.push({ url, title, date });
  }
  return out;
}

/** <loc> entries of a sitemap or sitemap index, and which it is. */
export function sitemapLocs(xml: string): { index: boolean; locs: string[] } {
  const locs = [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)\s*(?:\]\]>)?\s*<\/loc>/gi)].map((m) => decode(m[1]));
  return { index: /<sitemapindex[\s>]/i.test(xml), locs };
}

/** Child sitemaps worth listing: posts and news, not tags, authors, pages or images. */
export function wantedMap(url: string): boolean {
  const name = url.split("/").pop() ?? "";
  if (/(category|tag|author|page-sitemap|attachment|image|video|product|event|job|wp-sitemap-(users|taxonomies))/i.test(name)) return false;
  return /\.xml(\.gz)?$/i.test(name) || /sitemap/i.test(name);
}

/** The year in an article's path (/2015/06/slug or /2015/06/12/slug). */
export function yearFromUrl(url: string): number | null {
  const m = url.match(/\/(20\d{2})\/(0[1-9]|1[0-2])\//);
  return m ? Number(m[1]) : null;
}

/** A readable title from the last part of the address: "naked-raises-11m" → "naked raises 11m". */
export function slugTitle(url: string): string {
  try {
    const parts = new URL(url).pathname.split("/").filter(Boolean);
    return decodeURIComponent(parts[parts.length - 1] ?? "").replace(/\.\w+$/, "").replace(/[-_]+/g, " ").trim();
  } catch { return ""; }
}

/** A funding headline, or a programme naming startups (cohorts.ts), about Africa when the site isn't African. */
export function isCandidate(title: string, africaSite: boolean): boolean {
  if (isCohortHeadline(title, africaSite)) return true;
  if (!FUNDING_RE.test(title)) return false;
  return africaSite || isAfricaText(title);
}

const inRange = (y: number | null): y is number => y !== null && y >= HISTORY_FIRST_YEAR && y <= HISTORY_LAST_YEAR;

/** Funding candidates from one WordPress page. */
export function wpCandidates(posts: { url: string; title: string; date: string | null }[], year: number, africaSite: boolean): Candidate[] {
  return posts.filter((p) => isCandidate(p.title, africaSite))
    .map((p) => ({ url: p.url, title: p.title.slice(0, 300), year: p.date ? Number(p.date.slice(0, 4)) : year, published_on: p.date }))
    .filter((c) => inRange(c.year));
}

/** Funding candidates from one sitemap's article URLs (the year must be in the path). */
export function sitemapCandidates(urls: string[], africaSite: boolean): Candidate[] {
  const out: Candidate[] = [];
  for (const url of urls) {
    const year = yearFromUrl(url);
    if (!inRange(year)) continue;
    const title = slugTitle(url);
    if (!isCandidate(title, africaSite)) continue;
    const m = url.match(/\/(20\d{2})\/(\d{2})\/(\d{2})\//);
    out.push({ url, title: title.slice(0, 300), year, published_on: m ? `${m[1]}-${m[2]}-${m[3]}` : null });
  }
  return out;
}

/** The step after one WordPress page: next page, next year, or done. Without the page
 *  count (some sites strip X-WP-TotalPages, and some send fewer posts than asked), keep
 *  going until a page comes back empty. */
export function nextWp(c: { year: number; page: number }, gotAny: boolean, totalPages: number | null): Cursor | null {
  const more = totalPages !== null && totalPages > 0 ? c.page < totalPages : gotAny;
  if (more) return { method: "wp", year: c.year, page: c.page + 1 };
  if (c.year < HISTORY_LAST_YEAR) return { method: "wp", year: c.year + 1, page: 1 };
  return null;
}

/** The Internet Archive's copy nearest to the article's year (it redirects to the snapshot). */
export function archiveUrl(url: string, year: number | null): string {
  return `https://web.archive.org/web/${year ?? HISTORY_LAST_YEAR}0701000000/${url}`;
}

// ── The Internet Archive's capture index (CDX) ──────────────────────────────

/** Pages of the site the Archive captured in one month, each address once (its first capture). */
export function cdxUrl(domain: string, year: number, month: number): string {
  const ym = `${year}${String(month).padStart(2, "0")}`;
  const q = new URLSearchParams({
    url: domain, matchType: "domain", from: ym, to: ym, collapse: "urlkey",
    fl: "original,timestamp", output: "json", limit: "8000",
  });
  return `https://web.archive.org/cdx/search/cdx?${q}&filter=statuscode:200&filter=mimetype:text/html`;
}

/** Rows of a CDX JSON answer ([["original","timestamp"], [url, ts], …]); null when it isn't one. */
export function parseCdx(body: string): { url: string; ts: string }[] | null {
  let v: unknown;
  try { v = JSON.parse(body); } catch { return null; }
  if (!Array.isArray(v)) return null;
  const out: { url: string; ts: string }[] = [];
  for (const row of v) {
    if (!Array.isArray(row) || typeof row[0] !== "string" || typeof row[1] !== "string") continue;
    if (row[0] === "original" || !/^\d{8}/.test(row[1])) continue;
    out.push({ url: row[0], ts: row[1] });
  }
  return out;
}

const NOT_ARTICLE = /\/(tag|tags|category|author|page|feed|amp|wp-content|wp-json|wp-admin|wp-includes|search|events?|jobs?)(\/|$)|\.(jpe?g|png|gif|svg|css|js|xml|pdf|ico)$/i;

/** One clean https address for an Archive row, or null when it isn't an article on this site. */
export function articleAddress(raw: string, domain: string): string | null {
  let u: URL;
  try { u = new URL(raw.replace(/^http:/i, "https:")); } catch { return null; }
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  if (host !== domain.replace(/^www\./, "")) return null;
  if (u.search || NOT_ARTICLE.test(u.pathname)) return null;
  if (u.pathname.split("/").filter(Boolean).length === 0) return null;
  u.port = ""; u.hash = "";
  return u.toString();
}

/** Funding candidates from one month of Archive captures. The year is the one in the
 *  address when there is one, else the month it was first captured. */
export function archiveCandidates(rows: { url: string; ts: string }[], domain: string, africaSite: boolean): Candidate[] {
  const seen = new Set<string>();
  const out: Candidate[] = [];
  for (const r of rows) {
    const url = articleAddress(r.url, domain);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const year = yearFromUrl(url) ?? Number(r.ts.slice(0, 4));
    if (!inRange(year)) continue;
    const title = slugTitle(url);
    if (!isCandidate(title, africaSite)) continue;
    const m = url.match(/\/(20\d{2})\/(\d{2})\/(\d{2})\//);
    out.push({ url, title: title.slice(0, 300), year, published_on: m ? `${m[1]}-${m[2]}-${m[3]}` : null });
  }
  return out;
}

/** The month after this one, or null after December of the last year. */
export function nextArchive(c: { year: number; month: number }): Cursor | null {
  if (c.month < 12) return { method: "archive", year: c.year, month: c.month + 1 };
  if (c.year < HISTORY_LAST_YEAR) return { method: "archive", year: c.year + 1, month: 1 };
  return null;
}
