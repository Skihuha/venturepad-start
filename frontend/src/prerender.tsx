// ── Public pages as real HTML ────────────────────────────────────────────────
// Most search engines' helpers and AI crawlers don't run JavaScript, so without this every
// address looked like the same homepage. scripts/prerender.mjs runs this file after the
// build, on Node: each public page is drawn with its live data and written to its own file.
// Data comes from the page's own queries: draw once, fetch what the page asked for, draw
// again, until it asks for nothing new.
import { renderToString } from "react-dom/server";
import { dehydrate, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Route, Routes, StaticRouter } from "react-router-dom";
import { TooltipProvider } from "@/components/ui/tooltip";
import { PublicLayout } from "@/components/layout/PublicLayout";
import { periodLabel } from "@/components/market-intel/MonthlyReports";
import { usd } from "@/lib/market-explorer";
import { loadPageIndex, loadPublicPage, loadReports, reportSlug, type FundPageData, type PageRef, type PublicReport, type SectorPage, type SeedSizePage } from "@/lib/public-pages";
import { fundSeo, jsonLdText, reportSeo, sectorSeo, seedSeo, seoFor, SITE_URL, STATIC_PATHS, type Seo } from "@/lib/seo";
import Index from "@/pages/Index";
import ToolPreviewPage from "@/pages/ToolPreviewPage";
import SolutionsPage from "@/pages/SolutionsPage";
import AfricaFundingPage from "@/pages/AfricaFundingPage";
import MethodologyPage from "@/pages/MethodologyPage";
import ThisWeekPage from "@/pages/ThisWeekPage";
import PublicEventsPage from "@/pages/PublicEventsPage";
import TermsPage from "@/pages/TermsPage";
import PrivacyPage from "@/pages/PrivacyPage";
import GeePage from "@/pages/GeePage";
import InvestorsHubPage from "@/pages/public/InvestorsHubPage";
import WhoInvestsPage from "@/pages/public/WhoInvestsPage";
import PublicFundPage from "@/pages/public/PublicFundPage";
import SeedRoundSizePage from "@/pages/public/SeedRoundSizePage";
import FundingReportPage from "@/pages/public/FundingReportPage";
import FundingCallsPage from "@/pages/public/FundingCallsPage";
import PublicDilutionPage from "@/pages/public/PublicDilutionPage";
import GuidesPage from "@/pages/public/GuidesPage";
import GuidePage from "@/pages/public/GuidePage";
import AboutPage from "@/pages/public/AboutPage";

const pub = (el: React.ReactNode) => <PublicLayout footer>{el}</PublicLayout>;
/** Pages that keep only their title and description: they start with a form, not with words. */
const HEAD_ONLY = ["/agent0", "/advisor/apply"];

function Tree({ path, client }: { path: string; client: QueryClient }) {
  return (
    <QueryClientProvider client={client}><TooltipProvider><StaticRouter location={path}>
      <Routes>
        <Route path="/" element={<main id="main"><Index /></main>} />
        <Route path="/tools" element={<ToolPreviewPage />} />
        <Route path="/tools/dilution-calculator" element={pub(<PublicDilutionPage />)} />
        <Route path="/tools/:slug" element={<ToolPreviewPage />} />
        <Route path="/solutions/:audience" element={<main id="main"><SolutionsPage /></main>} />
        <Route path="/africa-funding" element={pub(<AfricaFundingPage />)} />
        <Route path="/africa-funding/:period" element={pub(<FundingReportPage />)} />
        <Route path="/seed-round-size" element={pub(<SeedRoundSizePage />)} />
        <Route path="/investors" element={pub(<InvestorsHubPage />)} />
        <Route path="/investors/fund/:slug" element={pub(<PublicFundPage />)} />
        <Route path="/investors/:country/:sector" element={pub(<WhoInvestsPage />)} />
        <Route path="/funding-calls" element={pub(<FundingCallsPage />)} />
        <Route path="/guides" element={pub(<GuidesPage />)} />
        <Route path="/guides/:slug" element={pub(<GuidePage />)} />
        <Route path="/about" element={pub(<AboutPage />)} />
        <Route path="/methodology" element={pub(<MethodologyPage />)} />
        <Route path="/this-week" element={pub(<ThisWeekPage />)} />
        <Route path="/events" element={pub(<PublicEventsPage />)} />
        <Route path="/terms" element={pub(<TermsPage />)} />
        <Route path="/privacy" element={pub(<PrivacyPage />)} />
        <Route path="/gee" element={pub(<GeePage />)} />
      </Routes>
    </StaticRouter></TooltipProvider></QueryClientProvider>
  );
}

export interface Built { path: string; html: string | null; data: string | null; seo: Seo; ld: string | null; updated: string | null }
export { SITE_URL };

/** The database doesn't have this function yet (its migration runs after the site is built). */
const notThereYet = (e: unknown) => (e as { code?: string })?.code === "PGRST202";
async function optional<T>(p: Promise<T>, empty: T, missing: string[], name: string): Promise<T> {
  try { return await p; } catch (e) { if (notThereYet(e)) { missing.push(name); return empty; } throw e; }
}

/** Every public page: its address, its head, and when its facts last changed. */
export async function listPages(): Promise<{ pages: { path: string; seo: Seo; updated: string | null }[]; missing: string[] }> {
  const missing: string[] = [];
  const index = await optional<PageRef[]>(loadPageIndex(), [], missing, "answer pages");
  const reports = await optional<PublicReport[]>(loadReports(36), [], missing, "reports");
  const needsData = new Set(index.length ? [] : ["/investors", "/seed-round-size"]);
  const pages: { path: string; seo: Seo; updated: string | null }[] = [];
  for (const path of STATIC_PATHS) {
    if (needsData.has(path) || (path === "/seed-round-size" && !index.some((p) => p.kind === "seed"))) continue;
    pages.push({ path, seo: seoFor(path)!, updated: null });
  }
  const made = await Promise.all(index.map(async (p) => {
    const v = await loadPublicPage<unknown>(p.key);
    if (!v) return null;
    if (p.kind === "seed") { const at = pages.find((x) => x.path === "/seed-round-size")!; at.seo = seedSeo(v as SeedSizePage, usd); at.updated = p.updated; return null; }
    return { path: `/${p.key}`, seo: p.kind === "fund" ? fundSeo(v as FundPageData) : sectorSeo(v as SectorPage), updated: p.updated };
  }));
  pages.push(...made.filter((x) => x !== null));
  for (const r of reports) { const s = reportSlug(r); pages.push({ path: `/africa-funding/${s}`, seo: reportSeo(periodLabel(r.month, r.period), s, r.body.rounds), updated: r.approved_at?.slice(0, 10) ?? null }); }
  return { pages, missing };
}

export async function buildPage(p: { path: string; seo: Seo; updated: string | null }): Promise<Built> {
  const base = { ...p, ld: jsonLdText(p.seo) };
  if (HEAD_ONLY.includes(p.path)) return { ...base, html: null, data: null };
  const client = new QueryClient({ defaultOptions: { queries: { retry: 2, staleTime: Infinity } } });
  let html = "";
  for (let i = 0; i < 4; i++) {
    html = renderToString(<Tree path={p.path} client={client} />);
    const wanted = client.getQueryCache().getAll().filter((q) => q.state.status === "pending" && (q.options as { enabled?: unknown }).enabled !== false && q.options.queryFn);
    if (!wanted.length) break;
    await Promise.all(wanted.map((q) => q.fetch()));
  }
  const data = JSON.stringify(dehydrate(client)).replace(/</g, "\\u003c");
  client.clear();
  return { ...base, html, data };
}
