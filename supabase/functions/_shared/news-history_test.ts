import { assert, assertEquals } from "jsr:@std/assert@1";
import {
  archiveUrl, isCandidate, nextWp, parseWpPosts, sitemapCandidates, sitemapLocs, slugTitle, wantedMap, wpCandidates, wpPostsUrl, yearFromUrl,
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
