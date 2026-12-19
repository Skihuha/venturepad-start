// ── Funding-news sources: the SME Support Centre deal list and the sites behind it ─
// sme-supportcentre.com/funding-news/ is a table of African funding rounds, each
// row with funder, company, stage, amount, year and a link to the article that
// reported it. deal-radar's "sme" run keeps every row (sme_funding_news), notes
// every site those links point to (news_sources), and reads each article the
// usual way. When an article is gone, the SME entry itself is read instead and
// the deal keeps only its year (smeSummary, smeDate). News sites get their RSS
// feed looked for (feedCandidates, isFeed); the busy ones join the daily read
// (shouldActivate).
import { links, text, type TableRow } from "./sme-centre.ts";
import { parseRss } from "./investor-edge.ts";

export const SME_NEWS_PAGE = "https://sme-supportcentre.com/funding-news/";
export const SME_SOURCE = "sme-supportcentre.com";

export interface SmeNews {
  sme_id: number; year: number | null; funder: string | null; company: string | null;
  stage: string | null; amount: string | null; url: string; domain: string;
}

/** "https://www.TechCabal.com/x" → "techcabal.com"; null for anything but http(s). */
export function domainOf(url: string): string | null {
  try {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) return null;
    const d = u.hostname.toLowerCase().replace(/^www\./, "");
    return /^[a-z0-9.-]+\.[a-z]{2,}$/.test(d) ? d : null;
  } catch { return null; }
}

const clip = (s: string, n: number) => (s.trim().slice(0, n) || null);

/** One row of the table, or null when it has no usable article link. */
export function smeNews(r: TableRow, thisYear = new Date().getUTCFullYear()): SmeNews | null {
  const v = r.value ?? {};
  const url = links(v.link)[0]?.url?.trim();
  const domain = url ? domainOf(url) : null;
  if (!url || !domain) return null;
  const y = Number(text(v.year).match(/\b(20\d\d)\b/)?.[1]);
  return {
    sme_id: r.id,
    year: y >= 2010 && y <= thisYear ? y : null,
    funder: clip(text(v.nameoffunder), 300), company: clip(text(v.companyfunded), 200),
    stage: clip(text(v.stageofcompany), 120), amount: clip(text(v.amountfunded), 120),
    url: url.slice(0, 1000), domain,
  };
}

/**
 * The SME entry as a short text for the deal reader, used only when the article
 * itself can't be read. It says no more than the entry does.
 */
const by = (funder: string | null) => !funder ? ""
  : /^(co-)?led by /i.test(funder) ? ` in a round ${funder.charAt(0).toLowerCase()}${funder.slice(1)}` : ` from ${funder}`;

export function smeSummary(n: SmeNews): string {
  const who = n.company ?? "A company";
  const amount = n.amount && !/undisclosed/i.test(n.amount) ? n.amount : "an undisclosed amount";
  const parts = [
    `${who} raised ${amount}${by(n.funder)}${n.year ? ` in ${n.year}` : ""}.`,
    n.stage ? `Stage of the company: ${n.stage}.` : "",
    `Listed in the SME Support Centre funding news list, which cites ${n.url}.`,
  ];
  return parts.filter(Boolean).join(" ");
}

/** A deal known only by its year is dated 1 January of that year, with precision "year". */
export function smeDate(year: number | null): string | null {
  return year ? `${year}-01-01` : null;
}

/** Where a site's RSS feed usually lives (WordPress first: most African tech news runs on it). */
export function feedCandidates(domain: string): string[] {
  const base = `https://${domain}`;
  return [`${base}/feed/`, `${base}/rss`, `${base}/feed`, `${base}/rss.xml`, `${base}/feed.xml`, `${base}/?feed=rss2`];
}

/** An RSS feed with at least one item (Atom and HTML pages don't count: parseRss reads RSS items). */
export function isFeed(body: string | null | undefined): boolean {
  if (!body || !/<rss[\s>]|<rdf:RDF[\s>]/i.test(body.slice(0, 3000))) return false;
  return parseRss(body).length > 0;
}

/** A news site's working feed is read daily when the site has carried more than one deal or a recent one. */
export function shouldActivate(s: { kind: string; sme_articles: number; last_year: number | null }, thisYear = new Date().getUTCFullYear()): boolean {
  return s.kind === "news" && (s.sme_articles >= 2 || (s.last_year ?? 0) >= thisYear - 1);
}

/** When a site without a feed is looked at again: a site with none, monthly; one that didn't answer, weekly. */
export function feedCheckDue(s: { feed_status: string; feed_checked_at: string | null }, now = Date.now()): boolean {
  if (s.feed_status === "unchecked") return true;
  const at = s.feed_checked_at ? new Date(s.feed_checked_at).getTime() : 0;
  if (s.feed_status === "failed") return now - at >= 7 * 86_400_000;
  if (s.feed_status === "none") return now - at >= 30 * 86_400_000;
  return false;
}
