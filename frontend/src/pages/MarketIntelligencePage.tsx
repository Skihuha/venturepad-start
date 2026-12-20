import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  TrendingUp, BarChart3, Newspaper, ExternalLink, DollarSign,
  Building2, Search, Star, Target, Gem, Users2, CheckCircle2, Network, ArrowRight, Activity,
} from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiClient } from "@/lib/api-client";
import { toast } from "sonner";
import { MarketSignalsHeatmap } from "@/components/market-intel/MarketSignalsHeatmap";
import { MarketInsightsBreakdown } from "@/components/market-intel/MarketInsightsBreakdown";
import { DealsExplorer } from "@/components/market-intel/DealsExplorer";
import { PulseTab } from "@/components/market-intel/pulse/PulseTab";
import { LeadsTab } from "@/components/market-intel/pulse/LeadsTab";
import { CoinvestorsTab } from "@/components/market-intel/pulse/CoinvestorsTab";
import { FundingMapCard } from "@/components/market-intel/FundingMapCard";
import { MarketSignalsByRole } from "@/components/market-intel/MarketSignalsByRole";
import { MarketPatterns } from "@/components/market-intel/MarketPatterns";
import { MonthlyReports } from "@/components/market-intel/MonthlyReports";
import { DataPlanPanel } from "@/components/market-intel/DataPlanPanel";
import { useAuthStore } from "@/stores/auth-store";
import { filtersFromParams, paramsWithFilters } from "@/lib/market-explorer";

// ── Market Intelligence: Deals first (the explorer: every round with its sources,
// DealsExplorer.tsx), then Pulse (what's moving now: pulse/PulseTab.tsx) Leads (who leads: pulse/LeadsTab.tsx) and Co-investors (pulse/CoinvestorsTab.tsx, ?fund=), same filters, then Market Signals (one view each for founders, advisors and
// investors), Patterns and Market Reports. "Similar companies" moved to the Funding page as "Raising like
// you" (OpportunitiesPage.tsx); old ?tab=companies links are sent there.
// Time-bound application content (grants, accelerators, open investor calls)
// also lives on the Opportunities page. ─────────────────────────────────────
const VIEWS = [
  { value: "deals", label: "Deals", icon: TrendingUp },
  { value: "pulse", label: "Pulse", icon: Activity },
  { value: "leads", label: "Leads", icon: Target },
  { value: "coinvestors", label: "Co-investors", icon: Users2 },
  { value: "signals", label: "Market Signals", icon: BarChart3 },
  { value: "patterns", label: "Patterns", icon: Network },
  { value: "reports", label: "Market Reports", icon: Newspaper },
];

// ── Market Reports (funding news articles) ────────────────────────────────────
interface FundingArticle {
  id: string;
  title: string;
  url: string | null;
  excerpt: string | null;
  source_name: string | null;
  tags: string[];
  amount_usd: number | null;
  created_at: string;
}

function formatAmount(amount: number | null): string {
  if (!amount) return "";
  if (amount >= 1_000_000) return `$${(amount / 1_000_000).toFixed(1)}M`.replace(".0M", "M");
  if (amount >= 1_000) return `$${(amount / 1_000).toFixed(0)}K`;
  return `$${amount}`;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function MarketReportCard({ article }: { article: FundingArticle }) {
  return (
    <Card className="p-5 flex flex-col hover:border-primary/50 transition-all">
      <div className="flex items-center justify-between mb-2 gap-2">
        <span className="text-xs text-muted-foreground font-medium">{article.source_name || "Market Report"}</span>
        {article.amount_usd && (
          <Badge variant="outline" className="border-none bg-emerald-500/10 text-emerald-600 text-xs font-bold gap-1">
            <DollarSign className="h-3 w-3" /> {formatAmount(article.amount_usd)}
          </Badge>
        )}
      </div>
      <h3 className="font-bold text-sm mb-2 leading-snug">{article.title}</h3>
      {article.excerpt && <p className="text-xs text-muted-foreground line-clamp-3 mb-3 flex-1">{article.excerpt}</p>}
      <div className="flex flex-wrap gap-1 mb-3">
        {(article.tags || []).slice(0, 3).map((t) => (
          <span key={t} className="bg-primary/10 text-primary px-1.5 py-0.5 rounded text-xs">{t}</span>
        ))}
      </div>
      <div className="flex items-center justify-between mt-auto pt-3 border-t border-border/50">
        <span className="text-xs text-muted-foreground">{formatDate(article.created_at)}</span>
        {article.url && (
          <a href={article.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-xs font-semibold text-primary hover:underline min-h-[40px] px-2 -mr-2">
            Read more <ExternalLink className="h-3 w-3" />
          </a>
        )}
      </div>
    </Card>
  );
}

// ── Main component ───────────────────────────────────────────────────────────
export default function MarketIntelligencePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeView = searchParams.get("tab") || "deals";
  // The filters (country, sector, stage…) stay in the URL across Deals and Pulse; the
  // open round doesn't.
  const setActiveView = (view: string) => setSearchParams((p) => {
    const keep = ["deals", "pulse", "leads", "coinvestors"].includes(view) ? paramsWithFilters(new URLSearchParams(), filtersFromParams(p)) : new URLSearchParams();
    if (view !== "deals") keep.set("tab", view);
    if (view === "coinvestors" && p.get("fund")) keep.set("fund", p.get("fund")!);
    return keep;
  });
  const user = useAuthStore((s) => s.user);
  const isFounder = (user?.role ?? "founder") === "founder";


  const { data: reportsData, isLoading: reportsLoading } = useQuery({
    queryKey: ["market-reports"],
    queryFn: () => apiClient.get<{ articles: FundingArticle[] }>("/articles?category=funding&limit=200"),
    staleTime: 5 * 60_000,
    retry: 1,
    enabled: activeView === "reports",
  });

  const reports = Array.isArray(reportsData?.articles) ? reportsData.articles : [];
  const [reportLimit, setReportLimit] = useState(20);

  // The Investor Finder moved to its own agent.
  if (activeView === "finder") return <Navigate to="/investor-agent" replace />;
  // Similar companies now lives on the Funding page.
  if (activeView === "companies") {
    const keep = new URLSearchParams(searchParams);
    keep.set("tab", "raising");
    return <Navigate to={`/opportunities?${keep.toString()}`} replace />;
  }

  return (
    <div className="max-w-5xl mx-auto w-full space-y-8 animate-fade-in pb-12">
      {/* ── Page header ──────────────────────────────────────────────────── */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="font-sans text-2xl lg:text-3xl font-bold">Market</h1>
          <p className="text-muted-foreground mt-1">
            Every African startup round we can source, with who led it and where it was reported
          </p>
        </div>
        <div className="hidden md:flex gap-2 shrink-0">
        <Link to="/africa-funding" className="inline-flex items-center justify-center rounded-md border px-4 h-10 text-sm font-semibold hover:bg-muted">
          Public summary
        </Link>
        <Link to="/market-intelligence/graph"
          className="hidden md:inline-flex items-center justify-center gap-2 rounded-md border px-4 h-10 text-sm font-semibold hover:bg-muted shrink-0">
          <Network className="h-4 w-4" /> Investor graph
        </Link>
        </div>
      </div>

      {/* Phones: lead with "who fits me", the graph is a power-user tool */}
      <div className={isFounder ? "md:hidden grid grid-cols-[1fr_auto] gap-2" : "hidden"}>
        <Link to="/investor-agent" className="flex items-center justify-between gap-2 rounded-[8px] border-2 border-primary/30 bg-primary/5 px-4 min-h-[52px] text-sm font-semibold">
          Find the investors who fit you <ArrowRight className="h-4 w-4 text-primary shrink-0" />
        </Link>
        <Link to="/market-intelligence/graph" aria-label="Investor graph" className="flex items-center justify-center rounded-[8px] border px-4 min-h-[52px]">
          <Network className="h-5 w-5" />
        </Link>
      </div>

      {/* ── View tabs ────────────────────────────────────────────────────── */}
      <Tabs value={activeView} onValueChange={setActiveView}>
        <TabsList className="w-full overflow-x-auto h-12 px-2 border justify-start mobile-scroll-x touch-pan-x scrollbar-none flex scroll-fade-x">
          {VIEWS.map((v) => (
            <TabsTrigger key={v.value} value={v.value} className="px-3.5 sm:px-4 gap-1.5 shrink-0 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground text-xs sm:text-sm">
              <v.icon className="h-3.5 w-3.5" /> {v.label}
            </TabsTrigger>
          ))}
        </TabsList>

        {/* ── Deals: the explorer ─────────────────────────────────────── */}
        <TabsContent value="deals" className="mt-8">
          {activeView === "deals" && <DealsExplorer />}
        </TabsContent>

        {/* ── Pulse: what's moving now ────────────────────────────────── */}
        <TabsContent value="pulse" className="mt-8">
          {activeView === "pulse" && <PulseTab />}
        </TabsContent>

        {/* ── Leads: who sets the terms ───────────────────────────────── */}
        <TabsContent value="leads" className="mt-8">
          {activeView === "leads" && <LeadsTab />}
        </TabsContent>

        {/* ── Co-investors: who would I be in a round with ──────────────── */}
        <TabsContent value="coinvestors" className="mt-8">
          {activeView === "coinvestors" && <CoinvestorsTab />}
        </TabsContent>

        {/* ── Market Signals ───────────────────────────────────────────── */}
        <TabsContent value="signals" className="mt-8 space-y-8">
          <MarketSignalsByRole />
          <h2 className="font-semibold text-lg pt-4 border-t">All market data</h2>
          <FundingMapCard />
          <MarketSignalsHeatmap />
          <MarketInsightsBreakdown />
        </TabsContent>

        {/* ── Patterns + monthly report ───────────────────────────────── */}
        <TabsContent value="patterns" className="mt-8 space-y-8">
          {activeView === "patterns" && <>
            <DataPlanPanel />
            <MonthlyReports admin={user?.role === "admin"} />
            <MarketPatterns />
          </>}
        </TabsContent>

        {/* ── Market Reports ────────────────────────────────────────────── */}
        <TabsContent value="reports" className="mt-8">
          {reportsLoading ? (
            <div className="text-center py-16 text-muted-foreground text-sm animate-pulse">Loading market reports…</div>
          ) : reports.length === 0 ? (
            <div className="text-center py-24 bg-card border rounded-[8px]">
              <Newspaper className="h-12 w-12 text-muted-foreground mx-auto mb-4 opacity-50" />
              <h3 className="text-lg font-semibold">No market reports yet</h3>
              <p className="text-muted-foreground mt-1">Funding announcements and ecosystem news will appear here as they're tracked.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {reports.slice(0, reportLimit).map((a) => (
                <MarketReportCard key={a.id} article={a} />
              ))}
              {reports.length > reportLimit && (
                <Button variant="outline" className="h-11 md:col-span-2 lg:col-span-3" onClick={() => setReportLimit((n) => n + 20)} data-testid="reports-more">
                  Show 20 more ({reports.length - reportLimit} left)
                </Button>
              )}
            </div>
          )}
        </TabsContent>


      </Tabs>

    </div>
  );
}
