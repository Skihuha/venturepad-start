import { assert, assertEquals } from "jsr:@std/assert@1";
import { domainOf, feedCandidates, feedCheckDue, isFeed, shouldActivate, smeDate, smeNews, smeSummary } from "./news-sources.ts";

const row = (value: Record<string, string>, id = 7) => ({ id, value });

Deno.test("sme row: link, domain, year and fields", () => {
  const n = smeNews(row({
    year: "2026", nameoffunder: "Co-led by Beltone Venture Capital and Verod-Kepple Africa Ventures", companyfunded: "Trella",
    stageofcompany: "Early Stage (Founded in 2019)", amountfunded: "US$22 million",
    link: '<a href="https://www.au-startups.com/news/trella-22m-pre-series-c">https://au-startups.com/news/trella-22m-pre-series-c</a>',
  }), 2026);
  assertEquals(n?.domain, "au-startups.com");
  assertEquals(n?.year, 2026);
  assertEquals(n?.company, "Trella");
  assertEquals(n?.url, "https://www.au-startups.com/news/trella-22m-pre-series-c");
});

Deno.test("sme row: no link or a bad link is skipped; an odd year is dropped", () => {
  assertEquals(smeNews(row({ year: "2024", link: "" })), null);
  assertEquals(smeNews(row({ year: "2024", link: "mailto:x@y.com" })), null);
  assertEquals(smeNews(row({ year: "2031", link: "https://a.example.com/x" }), 2026)?.year, null);
});

Deno.test("domainOf: lower case, no www, http(s) only", () => {
  assertEquals(domainOf("https://WWW.TechCabal.com/a"), "techcabal.com");
  assertEquals(domainOf("https://africa.dailynewsegypt.com/x"), "africa.dailynewsegypt.com");
  assertEquals(domainOf("ftp://x.com/a"), null);
  assertEquals(domainOf("not a url"), null);
});

Deno.test("summary says only what the entry says", () => {
  const s = smeSummary({ sme_id: 1, year: 2021, funder: "Naspers", company: "Naked", stage: "Early stage", amount: "US$11 million", url: "https://techcrunch.com/x", domain: "techcrunch.com" });
  assertEquals(s, "Naked raised US$11 million from Naspers in 2021. Stage of the company: Early stage. Listed in the SME Support Centre funding news list, which cites https://techcrunch.com/x.");
  assert(smeSummary({ sme_id: 1, year: null, funder: null, company: "X", stage: null, amount: "Undisclosed amount of funding", url: "u", domain: "d.com" }).startsWith("X raised an undisclosed amount."));
  assert(smeSummary({ sme_id: 2, year: 2026, funder: "Co-led by Novastar Ventures and Norrsken22", company: "Chowdeck", stage: null, amount: "US$21 million", url: "u", domain: "d.com" })
    .startsWith("Chowdeck raised US$21 million in a round co-led by Novastar Ventures and Norrsken22 in 2026."));
  assertEquals(smeDate(2022), "2022-01-01");
  assertEquals(smeDate(null), null);
});

Deno.test("feeds: WordPress path first; RSS with items only", () => {
  assertEquals(feedCandidates("techmoran.com")[0], "https://techmoran.com/feed/");
  assert(isFeed('<?xml version="1.0"?><rss version="2.0"><channel><title>T</title><item><title>A raises $1m</title><link>https://a.com/1</link></item></channel></rss>'));
  assert(!isFeed('<rss version="2.0"><channel><title>T</title></channel></rss>'));
  assert(!isFeed("<html><body>Not found</body></html>"));
  assert(!isFeed(null));
});

Deno.test("activation: news only, busy or recent", () => {
  assert(shouldActivate({ kind: "news", sme_articles: 2, last_year: 2021 }, 2026));
  assert(shouldActivate({ kind: "news", sme_articles: 1, last_year: 2025 }, 2026));
  assert(!shouldActivate({ kind: "news", sme_articles: 1, last_year: 2022 }, 2026));
  assert(!shouldActivate({ kind: "company", sme_articles: 9, last_year: 2026 }, 2026));
});

Deno.test("feed checks: unchecked now, failed weekly, none monthly, ok never", () => {
  const now = Date.parse("2026-12-19T00:00:00Z"), day = 86_400_000;
  assert(feedCheckDue({ feed_status: "unchecked", feed_checked_at: null }, now));
  assert(!feedCheckDue({ feed_status: "failed", feed_checked_at: new Date(now - 3 * day).toISOString() }, now));
  assert(feedCheckDue({ feed_status: "failed", feed_checked_at: new Date(now - 8 * day).toISOString() }, now));
  assert(!feedCheckDue({ feed_status: "none", feed_checked_at: new Date(now - 20 * day).toISOString() }, now));
  assert(feedCheckDue({ feed_status: "none", feed_checked_at: new Date(now - 31 * day).toISOString() }, now));
  assert(!feedCheckDue({ feed_status: "ok", feed_checked_at: null }, now));
});
