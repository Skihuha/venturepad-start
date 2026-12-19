import { assert, assertEquals } from "jsr:@std/assert@1";
import {
  archiveCandidates, archiveUrl, articleAddress, cdxUrl, isCandidate, nextArchive, parseCdx, nextWp, parseWpPosts, sitemapCandidates, sitemapLocs, slugTitle, wantedMap, wpCandidates, wpPostsUrl, yearFromUrl,
} from "./news-history.ts";

Deno.test("WordPress: one year, oldest first, only the fields we need", () => {
  const u = new URL(wpPostsUrl("disrupt-africa.com", 2015, 3));
  assertEquals(u.origin + u.pathname, "https://disrupt-africa.com/wp-json/wp/v2/posts");
  assertEquals(u.searchParams.get("after"), "2015-01-01T00:00:00");
  assertEquals(u.searchParams.get("before"), "2016-01-01T00:00:00");
  assertEquals(u.searchParams.get("page"), "3");
  assertEquals(u.searchParams.get("_fields"), "link,title,date");
});

Deno.test("WordPress posts are parsed, titles decoded; anything else is not a list", () => {
  const posts = parseWpPosts(JSON.stringify([
    { link: "https://disrupt-africa.com/2015/06/x/", title: { rendered: "Kenya&#8217;s Lynk raises $1m &amp; more" }, date: "2015-06-12T08:00:00" },
    { link: "not a url", title: { rendered: "skip" }, date: "2015-06-12T08:00:00" },
  ]));
  assertEquals(posts, [{ url: "https://disrupt-africa.com/2015/06/x/", title: "Kenya’s Lynk raises $1m & more", date: "2015-06-12" }]);
  assertEquals(parseWpPosts('{"code":"rest_no_route"}'), null);
  assertEquals(parseWpPosts("<html>blocked</html>"), null);
});

Deno.test("only funding headlines, and about Africa on global sites", () => {
  assert(isCandidate("Nigeria's Paystack raises $8m Series A", false));
  assert(!isCandidate("Stripe raises $600m", false));
  assert(isCandidate("Stripe raises $600m", true));
  assert(!isCandidate("Five apps to watch in Lagos", true));
  const c = wpCandidates([
    { url: "https://a.test/1", title: "Lidya secures $1.3m seed funding", date: "2016-03-02" },
    { url: "https://a.test/2", title: "Event recap", date: "2016-03-02" },
  ], 2016, true);
  assertEquals(c, [{ url: "https://a.test/1", title: "Lidya secures $1.3m seed funding", year: 2016, published_on: "2016-03-02" }]);
});

Deno.test("sitemaps: index vs list, wanted child maps", () => {
  const idx = sitemapLocs(`<sitemapindex><sitemap><loc>https://s.test/post-sitemap1.xml</loc></sitemap><sitemap><loc><![CDATA[https://s.test/category-sitemap.xml]]></loc></sitemap></sitemapindex>`);
  assertEquals(idx, { index: true, locs: ["https://s.test/post-sitemap1.xml", "https://s.test/category-sitemap.xml"] });
  assert(wantedMap("https://s.test/post-sitemap1.xml"));
  assert(wantedMap("https://s.test/wp-sitemap-posts-post-3.xml"));
  assert(!wantedMap("https://s.test/category-sitemap.xml"));
  assert(!wantedMap("https://s.test/wp-sitemap-taxonomies-post_tag-1.xml"));
  assert(!wantedMap("https://s.test/author-sitemap.xml"));
});

Deno.test("sitemap URLs: year from the path, slug as title", () => {
  assertEquals(yearFromUrl("https://techcabal.com/2015/06/12/andela-raises-10m/"), 2015);
  assertEquals(yearFromUrl("https://techcabal.com/andela-raises-10m/"), null);
  assertEquals(slugTitle("https://techcabal.com/2015/06/12/andela-raises-10m/"), "andela raises 10m");
  const c = sitemapCandidates([
    "https://techcabal.com/2015/06/12/andela-raises-10m/",
    "https://techcabal.com/2014/06/12/old-co-raises-1m/",
    "https://techcabal.com/2016/02/lagos-meetup-recap/",
    "https://techcabal.com/no-date/startup-raises-2m/",
  ], true);
  assertEquals(c, [{ url: "https://techcabal.com/2015/06/12/andela-raises-10m/", title: "andela raises 10m", year: 2015, published_on: "2015-06-12" }]);
});

Deno.test("WordPress paging: next page, next year, then done", () => {
  assertEquals(nextWp({ year: 2015, page: 1 }, true, 4), { method: "wp", year: 2015, page: 2 });
  assertEquals(nextWp({ year: 2015, page: 4 }, true, 4), { method: "wp", year: 2016, page: 1 });
  assertEquals(nextWp({ year: 2015, page: 2 }, true, null), { method: "wp", year: 2015, page: 3 });
  assertEquals(nextWp({ year: 2015, page: 2 }, false, null), { method: "wp", year: 2016, page: 1 });
  // A site that sends 10 posts a page and no page count: keep going until a page is empty.
  assertEquals(nextWp({ year: 2015, page: 1 }, true, null), { method: "wp", year: 2015, page: 2 });
  assertEquals(nextWp({ year: 2015, page: 1 }, true, 0), { method: "wp", year: 2015, page: 2 });
  assertEquals(nextWp({ year: 2025, page: 1 }, false, 1), null);
});

Deno.test("Internet Archive copy near the article's year", () => {
  assertEquals(archiveUrl("https://a.test/x", 2016), "https://web.archive.org/web/20160701000000/https://a.test/x");
});

Deno.test("Archive index: one month of one site, first capture of each address", () => {
  const u = new URL(cdxUrl("kenyanwallstreet.com", 2017, 3));
  assertEquals(u.host, "web.archive.org");
  assertEquals(u.searchParams.get("url"), "kenyanwallstreet.com");
  assertEquals(u.searchParams.get("matchType"), "domain");
  assertEquals([u.searchParams.get("from"), u.searchParams.get("to")], ["201703", "201703"]);
  assertEquals(u.searchParams.get("collapse"), "urlkey");
  assertEquals(u.searchParams.getAll("filter"), ["statuscode:200", "mimetype:text/html"]);
});

Deno.test("Archive index answers are parsed; anything else is not a list", () => {
  const body = JSON.stringify([["original", "timestamp"], ["http://kenyanwallstreet.com/a/", "20170305101010"], ["bad"], ["x", "notadate"]]);
  assertEquals(parseCdx(body), [{ url: "http://kenyanwallstreet.com/a/", ts: "20170305101010" }]);
  assertEquals(parseCdx("[]"), []);
  assertEquals(parseCdx("<html>busy</html>"), null);
  assertEquals(parseCdx('{"error":1}'), null);
});

Deno.test("Archive addresses: this site's articles only, cleaned", () => {
  assertEquals(articleAddress("http://www.kenyanwallstreet.com:80/twiga-raises-10m/", "kenyanwallstreet.com"), "https://www.kenyanwallstreet.com/twiga-raises-10m/");
  assertEquals(articleAddress("https://kenyanwallstreet.com/tag/funding/", "kenyanwallstreet.com"), null);
  assertEquals(articleAddress("https://kenyanwallstreet.com/page/3/", "kenyanwallstreet.com"), null);
  assertEquals(articleAddress("https://kenyanwallstreet.com/?p=12", "kenyanwallstreet.com"), null);
  assertEquals(articleAddress("https://kenyanwallstreet.com/", "kenyanwallstreet.com"), null);
  assertEquals(articleAddress("https://kenyanwallstreet.com/wp-content/x.jpg", "kenyanwallstreet.com"), null);
  assertEquals(articleAddress("https://other.com/twiga-raises-10m/", "kenyanwallstreet.com"), null);
});

Deno.test("Archive candidates: funding slugs, year from the path or the capture", () => {
  const rows = [
    { url: "http://kenyanwallstreet.com/twiga-foods-raises-10m-series-b/", ts: "20171102000000" },
    { url: "https://kenyanwallstreet.com/twiga-foods-raises-10m-series-b/", ts: "20171103000000" },
    { url: "https://kenyanwallstreet.com/2016/05/04/copia-secures-funding/", ts: "20171101000000" },
    { url: "https://kenyanwallstreet.com/nse-weekly-wrap/", ts: "20171101000000" },
    { url: "https://kenyanwallstreet.com/old-raises/", ts: "20141101000000" },
  ];
  const c = archiveCandidates(rows, "kenyanwallstreet.com", true);
  assertEquals(c.map((x) => [x.url, x.year, x.published_on]), [
    ["https://kenyanwallstreet.com/twiga-foods-raises-10m-series-b/", 2017, null],
    ["https://kenyanwallstreet.com/2016/05/04/copia-secures-funding/", 2016, "2016-05-04"],
  ]);
  assertEquals(c[0].title, "twiga foods raises 10m series b");
  // A global site keeps only African stories.
  const g = archiveCandidates([
    { url: "https://menabytes.com/swvl-raises-series-b/", ts: "20180101000000" },
    { url: "https://menabytes.com/egypt-swvl-raises-series-b/", ts: "20180101000000" },
  ], "menabytes.com", false);
  assertEquals(g.map((x) => x.url), ["https://menabytes.com/egypt-swvl-raises-series-b/"]);
});

Deno.test("Archive paging: month by month to December 2025, then done", () => {
  assertEquals(nextArchive({ year: 2015, month: 1 }), { method: "archive", year: 2015, month: 2 });
  assertEquals(nextArchive({ year: 2015, month: 12 }), { method: "archive", year: 2016, month: 1 });
  assertEquals(nextArchive({ year: 2025, month: 12 }), null);
});
