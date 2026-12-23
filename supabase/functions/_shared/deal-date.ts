// ── When was a round announced? ──────────────────────────────────────────────
// The model reads a date off the page, but many news sites print TODAY's date at the top
// of every page ("Saturday, December 19 2026" over a 2023 article), and a footer or a
// "latest news" box has others. So the page's date is only believed when it can be true:
//   - never after the article itself (its address, its published_time, or its feed date);
//   - never well after the year a list or archive filed the article under.
// With no article date and no believable date, only the filed year is kept.

export interface RoundDate { date: string; precision: "day" | "month" | "year" }

const real = (y: number, m: number, d: number) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return y >= 2010 && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : null;
};

/** The date written in an article's address: /2022/09/06/ gives the day, /2022/09/ the month. */
export function urlDate(url: string): RoundDate | null {
  const u = url.replace(/^https?:\/\/web\.archive\.org\/web\/\d+[a-z_]*\//, "").split(/[?#]/)[0];
  const m = u.match(/\/(20[12]\d)\/(0[1-9]|1[0-2])\/(?:(0[1-9]|[12]\d|3[01])(?=\/|$))?/);
  if (!m) return null;
  const day = m[3] ? real(+m[1], +m[2], +m[3]) : null;
  return day ? { date: day, precision: "day" } : { date: `${m[1]}-${m[2]}-01`, precision: "month" };
}

/** The publication date a page states about itself (article:published_time, or JSON-LD datePublished). */
export function metaDate(html: string | null): string | null {
  if (!html) return null;
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    if (!/(property|name|itemprop)\s*=\s*["'](article:published_time|datePublished)["']/i.test(tag)) continue;
    const d = tag.match(/content\s*=\s*["'](20\d\d)-(\d\d)-(\d\d)/i);
    if (d) return real(+d[1], +d[2], +d[3]);
  }
  const d = html.match(/"datePublished"\s*:\s*"(20\d\d)-(\d\d)-(\d\d)/);
  return d ? real(+d[1], +d[2], +d[3]) : null;
}

const isYearOnly = (d: string) => d.endsWith("-01-01");

export function roundDate(i: {
  said: string | null;          // what the model read
  url: string; html: string | null;
  feed: string | null;          // the feed's or the archive's date for the article
  listed: number | null;        // the year a list or an archive filed it under
  today: string;
}): RoundDate | null {
  const lastOk = i.listed ? `${i.listed + 1}-03-31` : i.today;
  const ok = (d: string | null) => (d && d <= lastOk && d <= i.today ? d : null);
  const inUrl = urlDate(i.url);
  // "1 January" on file is how a year-only date is stored, not a day anyone published on.
  const feed = i.feed && /^\d{4}-\d{2}-\d{2}$/.test(i.feed) && !isYearOnly(i.feed) ? i.feed : null;
  const article = (inUrl?.precision === "day" ? inUrl.date : null) ?? ok(metaDate(i.html)) ?? ok(feed);
  let said = ok(i.said);
  if (said && isYearOnly(said)) said = null;
  // No date for the article itself, and the page "says" today: that is the page's clock.
  if (said && !article && i.listed && Date.parse(i.today) - Date.parse(said) <= 2 * 86_400_000) said = null;
  if (article) return { date: said && said <= article ? said : article, precision: "day" };
  if (inUrl) return said && said.slice(0, 7) <= inUrl.date.slice(0, 7) ? { date: said, precision: "day" } : inUrl;
  if (said) return { date: said, precision: "day" };
  const year = i.listed ?? (i.said && isYearOnly(i.said) ? Number(i.said.slice(0, 4)) : null);
  return year ? { date: `${year}-01-01`, precision: "year" } : null;
}
