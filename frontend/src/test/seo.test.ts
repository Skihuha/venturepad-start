// Public pages for search engines and assistants: every page has its own words, private
// pages stay out, and guides match their short index.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GUIDES as INDEX } from "@/lib/guides-index";
import { GUIDES } from "@/lib/guides";
import { applySeo, fundSeo, isDataPage, jsonLdText, sectorSeo, seedSeo, seoFor, STATIC_PATHS } from "@/lib/seo";
import { HOME_TITLE, pageTitle } from "@/lib/page-title";
import { reportSlug, shownDate, type SectorPage } from "@/lib/public-pages";
import { cleanDescription } from "@/lib/public-calls";
import { sourceOf } from "@/lib/traffic-source";
import { usd } from "@/lib/market-explorer";

const sector = { country: "Kenya", country_slug: "kenya", sector: "Fintech", noun: "fintech", sector_slug: "fintech", rounds: 11, investors: 25, startups: 10, updated: "2026-12-24", median: null, top: [], latest: [] } as SectorPage;

describe("titles and descriptions", () => {
  it("are different on every page and a sensible length", () => {
    const all = STATIC_PATHS.map((p) => seoFor(p)!);
    expect(new Set(all.map((s) => s.title)).size).toBe(all.length);
    expect(new Set(all.map((s) => s.description)).size).toBe(all.length);
    for (const s of all) { expect(s.title.length, s.title).toBeLessThanOrEqual(75); expect(s.description.length, s.description).toBeLessThanOrEqual(175); }
  });
  it("the homepage says the same in index.html, the tab and the sitemap page", () => {
    const html = readFileSync("index.html", "utf8");
    expect(seoFor("/")!.title).toBe(HOME_TITLE);
    expect(html).toContain(`<title>${HOME_TITLE}</title>`);
    expect(html).toContain(`<meta name="description" content="${seoFor("/")!.description}" />`);
  });
  it("match the browser tab, and private pages have none", () => {
    expect(pageTitle("/guides/pitch-deck-slides")).toBe(seoFor("/guides/pitch-deck-slides")!.title);
    expect(seoFor("/dashboard")).toBeNull();
    expect(seoFor("/r/some-token")).toBeNull();
  });
  it("carry the page's own numbers", () => {
    expect(sectorSeo(sector).title).toBe("Who invests in fintech startups in Kenya? · VenturePrep");
    expect(sectorSeo(sector).description).toContain("25 investors backed 10 fintech startups in Kenya");
    expect(seedSeo({ from: "", to: "", updated: "2026-12-24", countries: [], years: [], stages: [{ name: "Seed", n: 64, low: 1, median: 2_500_000, high: 3 }] }, usd).description).toContain("$2.5M, from 64 published rounds");
    expect(fundSeo({ name: "Sample Fund", slug: "sample-fund", rounds: 9, startups: 8, website: null, hq: null, updated: "", countries: [], stages: [], recent: [] }).title).toContain("Sample Fund");
  });
});

describe("in the page's head", () => {
  it("a public page names its address; a private one asks not to be listed", () => {
    applySeo("/about/", seoFor("/about"));
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe("https://ventureprepservices.com/about");
    expect(document.querySelector('meta[name="robots"]')).toBeNull();
    applySeo("/dashboard", null);
    expect(document.querySelector('link[rel="canonical"]')).toBeNull();
    expect(document.querySelector('meta[name="robots"]')?.getAttribute("content")).toBe("noindex");
  });
  it("structured data can't break out of its tag", () => {
    expect(jsonLdText({ title: "", description: "", jsonLd: [{ name: "</script><script>" }] })).not.toContain("</script>");
  });
  it("knows which pages wait for their data", () => {
    for (const p of ["/investors/kenya/fintech", "/investors/fund/x", "/africa-funding/2026-11"]) expect(isDataPage(p)).toBe(true);
    for (const p of ["/investors", "/africa-funding", "/investors/company/1", "/"]) expect(isDataPage(p)).toBe(false);
  });
});

describe("guides", () => {
  it("match their index and answer first", () => {
    expect(GUIDES.map(({ slug, title, description, updated }) => ({ slug, title, description, updated }))).toEqual(INDEX);
    for (const g of GUIDES) { expect(g.answer.length).toBeGreaterThan(80); for (const s of g.sections) expect((s.list?.length ?? 0) + (s.text?.length ?? 0), `${g.slug}: ${s.heading}`).toBeGreaterThan(0); }
  });
});

describe("small readers", () => {
  it("dates say only what we know", () => {
    expect([shownDate("2026"), shownDate("2026-12"), shownDate("2026-12-04")]).toEqual(["2026", "Dec 2026", "4 Dec 2026"]);
    expect([reportSlug({ month: "2026-11-01", period: "month" }), reportSlug({ month: "2026-07-01", period: "quarter" })]).toEqual(["2026-11", "2026-q3"]);
  });
  it("a call's description never carries page code", () => {
    expect(cleanDescription("Apply now (adsbygoogle = window.adsbygoogle || []).push({}); for a grant of up to ten thousand")).toBeNull();
    expect(cleanDescription("Grants of up to $10,000 for early startups working on clean water in Kenya.")).toContain("clean water");
  });
  it("names where a visit came from, never the address", () => {
    expect(sourceOf("https://chatgpt.com/c/123", "")).toBe("chatgpt");
    expect(sourceOf("", "?utm_source=chatgpt.com")).toBe("chatgpt");
    expect(sourceOf("https://www.google.co.ke/", "")).toBe("google");
    expect(sourceOf("https://gemini.google.com/app", "")).toBe("gemini");
    expect(sourceOf("https://ventureprepservices.com/tools", "")).toBe("direct");
    expect(sourceOf("https://notgoogle.example/x?secret=1", "")).toBe("other_site");
    expect(sourceOf("", "?utm_source=a%20person@mail.test")).toBe("other");
  });
});

it("robots.txt names the sitemap and blocks nobody", () => {
  const r = readFileSync("public/robots.txt", "utf8");
  expect(r).toContain("Sitemap: https://ventureprepservices.com/sitemap.xml");
  expect(r).not.toMatch(/^Disallow: \S/m);
  for (const b of ["OAI-SearchBot", "GPTBot", "PerplexityBot", "ClaudeBot", "Google-Extended", "Bingbot"]) expect(r).toContain(`User-agent: ${b}`);
});
