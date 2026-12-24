// ── What search engines and assistants read about each public page ───────────
// One title, description and structured data per page. Used twice, so they always match:
// by the build (src/prerender.tsx writes them into the page's HTML) and by the browser
// when someone moves between pages (components/layout/RouteAnnouncer.tsx, useSeo).
// Every number in a description comes from the page's own data.
import { useEffect } from "react";
import { TOOLS } from "@/lib/tools";
import { GUIDES } from "@/lib/guides-index";
import type { FundPageData, SectorPage, SeedSizePage } from "@/lib/public-pages";

export const SITE_URL = "https://ventureprepservices.com";
export const SITE_LINE = "VenturePrep helps founders in Africa find investors who back startups like theirs, and get their deck and pitch ready.";
export interface Seo { title: string; description: string; jsonLd?: Record<string, unknown>[] }

const t = (name: string) => `${name} · VenturePrep`;
const ORG_ID = `${SITE_URL}/#organization`;
export const ORGANIZATION = {
  "@type": "Organization", "@id": ORG_ID, name: "VenturePrep", url: `${SITE_URL}/`, logo: `${SITE_URL}/icon-512.png`, description: SITE_LINE,
  areaServed: { "@type": "Place", name: "Africa" }, parentOrganization: { "@type": "Organization", name: "HUHU Woodworks" },
  sameAs: ["https://whatsapp.com/channel/0029VbCpU1o7tkj090SXzX40"],
};
const publisher = { "@id": ORG_ID };
const dataset = (name: string, description: string, path: string, updated?: string) => ({
  "@type": "Dataset", name, description, url: SITE_URL + path, creator: publisher, isAccessibleForFree: true,
  ...(updated ? { dateModified: updated } : {}), spatialCoverage: "Africa", measurementTechnique: `${SITE_URL}/methodology`,
});

const SOLUTIONS: Record<string, [string, string]> = {
  "pre-seed-and-seed": ["Fundraising help for pre-seed and seed founders", "For first-time founders in Africa: how investors will read you, what your deck is missing, and who to write to first. Founder DNA is free."],
  "seed-to-series-a": ["Prepare for a seed or Series A raise", "Test your deck and numbers before investors do: slide-by-slide review, hard practice questions, term sheets in plain words and tracked data rooms."],
  accelerators: ["For accelerators: see where every founder stands", "Invite your cohort with single-use links, run sessions and see each founder's readiness in one portal."],
  incubators: ["For incubators: see where every founder stands", "Invite your founders, run sessions, and see each one's readiness in one place, so mentors know where to spend their time."],
  investors: ["For investors in African startups", "African startup rounds in your thesis, each linked to its article, and founders who chose to be seen."],
};

const STATIC: Record<string, Seo> = {
  "/": { title: "VenturePrep — Everything between you and closing the round", description: "Find investors who back startups like yours, fix your deck, practise the hard questions and share your data room, with MyGee, your co-founder. For founders in Africa.",
    jsonLd: [ORGANIZATION, { "@type": "WebSite", "@id": `${SITE_URL}/#website`, name: "VenturePrep", url: `${SITE_URL}/`, publisher }] },
  "/about": { title: t("About us"), description: `${SITE_LINE} Who runs it and where the data comes from.`, jsonLd: [{ "@type": "AboutPage", name: "About VenturePrep", url: `${SITE_URL}/about`, mainEntity: ORGANIZATION }] },
  "/tools": { title: t("Fundraising tools for founders"), description: "Deck review, pitch practice, investor matching, term sheet reading, data rooms and more for founders in Africa: what each does, a sample and what it costs." },
  "/tools/dilution-calculator": { title: t("SAFE and equity dilution calculator"), description: "Free, no sign-up: see how much of your company you keep after a SAFE or a priced round, with the working shown.",
    jsonLd: [{ "@type": "WebApplication", name: "Dilution calculator", url: `${SITE_URL}/tools/dilution-calculator`, applicationCategory: "FinanceApplication", operatingSystem: "Any", offers: { "@type": "Offer", price: 0, priceCurrency: "USD" }, publisher }] },
  "/investors": { title: t("Investors in African startups, by country and sector"), description: "Who invests in startups in Kenya, Nigeria, Egypt, South Africa and beyond, by sector. Every name comes from a published round, with the article.", jsonLd: [dataset("Investors in African startups by country and sector", "Investors seen in published African startup rounds in the last three years.", "/investors")] },
  "/africa-funding": { title: t("African startup funding: rounds, totals and reports"), description: "African startup funding in the last 12 months: rounds, disclosed totals and median seed and Series A sizes, counted from published articles.", jsonLd: [dataset("African startup funding rounds", "Published funding rounds of African startups, each linked to the articles that report it.", "/africa-funding")] },
  "/seed-round-size": { title: t("How big is a seed round in Africa?"), description: "Median pre-seed, seed and Series A round sizes for African startups, by country and year, from published rounds." },
  "/methodology": { title: t("How we collect African funding data"), description: "Where VenturePrep's funding rounds come from, how each is checked, what counts as a round, how leads are decided and what is missing." },
  "/funding-calls": { title: t("Grants and funding open now for African startups"), description: "Grants, competitions, accelerators and investor calls open to African founders, closing soonest first, each linked to the funder's own page." },
  "/this-week": { title: t("This week: funding and events for African founders"), description: "Funding calls closing soon and investor events in the next two weeks for African founders." },
  "/events": { title: t("Investor events for African founders"), description: "Demo days, pitch nights and meetups where African founders can meet investors, soonest first." },
  "/guides": { title: t("Fundraising guides for African founders"), description: "Straight answers: what slides a deck needs, what investors ask, what goes in a data room and how to raise a first round in Kenya." },
  "/gee": { title: t("MyGee for Chrome"), description: "MyGee helps you write funding applications on any site, using the facts in your own documents." },
  "/agent0": { title: t("Take the free Founder DNA check"), description: "A free check for founders: what kind of founder you are on six traits, how investors will read you, the questions they'll ask and how to answer." },
  "/advisor/apply": { title: t("Become an advisor"), description: "Help African founders prepare to raise. Apply to be a VenturePrep advisor and set your own fee." },
  "/terms": { title: t("Terms of Service"), description: "The terms for using VenturePrep." },
  "/privacy": { title: t("Privacy Policy"), description: "What VenturePrep collects, why, who sees it and how to have it deleted." },
};
for (const [k, [name, description]] of Object.entries(SOLUTIONS)) STATIC[`/solutions/${k}`] = { title: t(name), description };
for (const tool of TOOLS) STATIC[`/tools/${tool.slug}`] = { title: t(TOOL_TITLE(tool.slug, tool.name)), description: clip(tool.oneLine) };
for (const g of GUIDES) STATIC[`/guides/${g.slug}`] = {
  title: t(g.title), description: g.description,
  jsonLd: [{ "@type": "Article", headline: g.title, description: g.description, dateModified: g.updated, datePublished: g.updated, author: publisher, publisher, mainEntityOfPage: `${SITE_URL}/guides/${g.slug}` }],
};

function TOOL_TITLE(slug: string, name: string): string {
  const what: Record<string, string> = {
    "founder-dna": "how investors will read you", "deck-doctor": "pitch deck review", simulator: "practise your pitch", "investor-agent": "find investors who fit",
    "deal-room": "term sheets in plain words", funding: "grants and funding calls", market: "African startup deals", vault: "documents and data rooms",
    crm: "track investor conversations", advisors: "book an experienced advisor", events: "where to meet investors",
  };
  return what[slug] ? `${name}: ${what[slug]}` : name;
}
function clip(s: string): string { return s.length <= 160 ? s : `${s.slice(0, 157).replace(/\s+\S*$/, "")}…`; }

/** Public pages whose words don't depend on data: always built, always in the sitemap. */
export const STATIC_PATHS = Object.keys(STATIC);
const clean = (p: string) => p.replace(/\/+$/, "") || "/";
export const seoFor = (path: string): Seo | null => STATIC[clean(path)] ?? null;

/** Pages whose title needs their data: /investors/kenya/fintech, /investors/fund/x, /africa-funding/2026-11. */
export const isDataPage = (path: string) => /^\/(investors\/(?!company\/)[^/]+\/[^/]+|africa-funding\/[^/]+)$/.test(clean(path));

// ── Pages made from data ─────────────────────────────────────────────────────
export const sectorSeo = (p: SectorPage): Seo => {
  const path = `/investors/${p.country_slug}/${p.sector_slug}`;
  const description = `${p.investors} investors backed ${p.startups} ${p.noun} startups in ${p.country} in the last three years. See who they are, what they backed and the article behind each round.`;
  return { title: t(`Who invests in ${p.noun} startups in ${p.country}?`), description, jsonLd: [dataset(`Investors in ${p.noun} startups in ${p.country}`, description, path, p.updated), crumbs(["Investors", "/investors"], [`${p.sector} in ${p.country}`, path])] };
};
export const fundSeo = (f: FundPageData): Seo => {
  const path = `/investors/fund/${f.slug}`;
  return { title: t(`${f.name}: African startups it has backed`), description: clip(`${f.name} was in ${f.rounds} published African startup rounds in the last three years. See the startups, countries and stages, each with its article.`), jsonLd: [crumbs(["Investors", "/investors"], [f.name, path])] };
};
export const seedSeo = (s: SeedSizePage, money: (n: number) => string): Seo => {
  const seed = s.stages.find((x) => x.name === "Seed");
  const base = STATIC["/seed-round-size"];
  if (!seed) return base;
  const description = `The median seed round in Africa is ${money(seed.median)}, from ${seed.n} published rounds in the last two years. See the range by country, stage and year.`;
  return { ...base, description, jsonLd: [dataset("Seed round sizes in Africa", description, "/seed-round-size", s.updated)] };
};
export const reportSeo = (label: string, slug: string, rounds: number): Seo => {
  const description = `${rounds} startup rounds were published in Africa in ${label}: countries, sectors, largest rounds and who led most.`;
  return { title: t(`African startup funding in ${label}`), description, jsonLd: [dataset(`African startup funding, ${label}`, description, `/africa-funding/${slug}`)] };
};
function crumbs(...items: [string, string][]) {
  return { "@type": "BreadcrumbList", itemListElement: items.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: SITE_URL + path })) };
}
export const jsonLdText = (s: Seo) => s.jsonLd?.length ? JSON.stringify({ "@context": "https://schema.org", "@graph": s.jsonLd }).replace(/</g, "\\u003c") : null;

// ── In the browser ───────────────────────────────────────────────────────────
function upsert(selector: string, make: () => HTMLElement, set: (el: HTMLElement) => void) {
  let el = document.head.querySelector<HTMLElement>(selector);
  if (!el) { el = make(); document.head.appendChild(el); }
  set(el);
}
const node = (tag: string, attrs: Record<string, string>) => () => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };

/** Description, address and structured data for the page now open. Private pages ask not to be listed. */
export function applySeo(path: string, seo: Seo | null) {
  const url = SITE_URL + clean(path);
  if (seo) {
    document.title = seo.title;
    upsert('meta[name="description"]', node("meta", { name: "description" }), (e) => e.setAttribute("content", seo.description));
    upsert('link[rel="canonical"]', node("link", { rel: "canonical" }), (e) => e.setAttribute("href", url));
    document.head.querySelector('meta[name="robots"]')?.remove();
  } else {
    document.head.querySelector('link[rel="canonical"]')?.remove();
    upsert('meta[name="robots"]', node("meta", { name: "robots" }), (e) => e.setAttribute("content", "noindex"));
  }
  document.getElementById("vp-ld")?.remove();
  const ld = seo && jsonLdText(seo);
  if (ld) { const s = node("script", { type: "application/ld+json", id: "vp-ld" })(); s.textContent = ld; document.head.appendChild(s); }
}
/** For pages made from data: call once it has loaded. */
export function useSeo(path: string, seo: Seo | null) {
  const key = seo ? seo.title + seo.description : "";
  useEffect(() => { if (seo) applySeo(path, seo); }, [path, key]); // eslint-disable-line react-hooks/exhaustive-deps
}
