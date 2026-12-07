import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import {
  TrendingUp, BarChart3, Newspaper, ExternalLink, DollarSign,
  Building2, Search, Star, Target, Gem, Users2, CheckCircle2, Network, ArrowRight,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiClient } from "@/lib/api-client";
import { toast } from "sonner";
import { DealRow, type MarketIntelDeal } from "@/components/market-intel/DealRow";
import { MarketSignalsHeatmap } from "@/components/market-intel/MarketSignalsHeatmap";
import { MarketInsightsBreakdown } from "@/components/market-intel/MarketInsightsBreakdown";
import { CompanyCard, type MarketIntelCompany } from "@/components/market-intel/CompanyCard";
import { MarketIntelFilters, useMarketIntelFilterParams } from "@/components/market-intel/MarketIntelFilters";
import { MarketIntelPaywall } from "@/components/market-intel/MarketIntelPaywall";
import { FundingMapCard } from "@/components/market-intel/FundingMapCard";

// ── Market Intelligence: pure market data (deals, signals, reports, investor
// research, comparable companies). Time-bound application content (Grants,
// Accelerators, Open Investor Calls) lives on the separate Opportunities page —
// see OpportunitiesPage.tsx. ──────────────────────────────────────────────────
const VIEWS = [
  { value: "deals", label: "Recent Deals", icon: TrendingUp },
  { value: "signals", label: "Market Signals", icon: BarChart3 },
  { value: "reports", label: "Market Reports", icon: Newspaper },
  { value: "companies", label: "Similar Companies", icon: Users2 },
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
          <Badge variant="outline" className="border-none bg-emerald-500/10 text-emerald-600 text-[10px] font-bold gap-1">
            <DollarSign className="h-3 w-3" /> {formatAmount(article.amount_usd)}
          </Badge>
        )}
      </div>
      <h3 className="font-bold text-sm mb-2 leading-snug">{article.title}</h3>
      {article.excerpt && <p className="text-xs text-muted-foreground line-clamp-3 mb-3 flex-1">{article.excerpt}</p>}
      <div className="flex flex-wrap gap-1 mb-3">
        {(article.tags || []).slice(0, 3).map((t) => (
          <span key={t} className="bg-primary/10 text-primary px-1.5 py-0.5 rounded text-[10px]">{t}</span>
        ))}
      </div>
      <div className="flex items-center justify-between mt-auto pt-3 border-t border-border/50">
        <span className="text-[10px] text-muted-foreground">{formatDate(article.created_at)}</span>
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
  const setActiveView = (view: string) => setSearchParams(view === "deals" ? {} : { tab: view });
  const { toast: toastUi } = useToast();
  const queryClientRoot = useQueryClient();

  // ── Market Intelligence Pro checkout return handler ───────────────────────
  // Fallback path: cron_subscription_billing's webhook is the reliable path, this
  // just gives immediate feedback when the user is still on the page after checkout.
  useEffect(() => {
    const subRef = searchParams.get("sub_ref");
    if (!subRef) return;
    apiClient.post(`/subscriptions/market-intel/verify?reference=${encodeURIComponent(subRef)}`, {})
      .then(() => {
        toastUi({ title: "Market Intelligence Pro activated 🎉", description: "You now have full access." });
        queryClientRoot.invalidateQueries({ queryKey: ["market-intel-deals"] });
        queryClientRoot.invalidateQueries({ queryKey: ["market-intel-companies"] });
      })
      .catch((e: any) => {
        toastUi({ title: "Couldn't confirm payment", description: e.detail || e.message, variant: "destructive" });
      })
      .finally(() => {
        const next = new URLSearchParams(searchParams);
        next.delete("sub_ref");
        setSearchParams(next, { replace: true });
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Deals / Signals / Reports ─────────────────────────────────────────────
  const filters = useMarketIntelFilterParams();

  const { data: dealsData, isLoading: dealsLoading } = useQuery({
    queryKey: ["market-intel-deals", filters.sector, filters.country, filters.stage],
    queryFn: () => {
      const params = new URLSearchParams();
      if (filters.sector) params.set("sector", filters.sector);
      if (filters.country) params.set("country", filters.country);
      if (filters.stage) params.set("stage", filters.stage);
      const qs = params.toString();
      return apiClient.get<Partial<{ items: MarketIntelDeal[]; total: number; gated?: boolean; total_available?: number }>>(`/market-intel/deals${qs ? `?${qs}` : ""}`).then((response) => ({
        ...response,
        items: Array.isArray(response?.items) ? response.items : [],
        total: typeof response?.total === "number" ? response.total : 0,
      }));
    },
    staleTime: 5 * 60_000,
    retry: 1,
    enabled: activeView === "deals",
  });

  const { data: reportsData, isLoading: reportsLoading } = useQuery({
    queryKey: ["market-reports"],
    queryFn: () => apiClient.get<{ articles: FundingArticle[] }>("/articles?category=funding&limit=200"),
    staleTime: 5 * 60_000,
    retry: 1,
    enabled: activeView === "reports",
  });

  const reports = Array.isArray(reportsData?.articles) ? reportsData.articles : [];
  const [reportLimit, setReportLimit] = useState(20);

  // ── Similar Companies ──────────────────────────────────────────────────────

  const { data: companiesData, isLoading: companiesLoading, isError: companiesError } = useQuery({
    queryKey: ["market-intel-companies", filters.sector, filters.country, filters.stage],
    queryFn: () => {
      const params = new URLSearchParams();
      if (filters.sector) params.set("sector", filters.sector);
      if (filters.country) params.set("country", filters.country);
      if (filters.stage) params.set("stage", filters.stage);
      const qs = params.toString();
      return apiClient.get<Partial<{ items: MarketIntelCompany[]; total: number; gated?: boolean; total_available?: number }>>(`/market-intel/companies${qs ? `?${qs}` : ""}`).then((response) => ({
        ...response,
        items: Array.isArray(response?.items) ? response.items : [],
        total: typeof response?.total === "number" ? response.total : 0,
      }));
    },
    staleTime: 5 * 60_000,
    retry: 1,
    enabled: activeView === "companies",
  });

  // The Investor Finder moved to its own agent.
  if (activeView === "finder") return <Navigate to="/investor-agent" replace />;

  return (
    <div className="max-w-5xl mx-auto w-full space-y-8 animate-fade-in pb-12">
      {/* ── Page header ──────────────────────────────────────────────────── */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="font-sans text-2xl lg:text-3xl font-bold">Market Intelligence</h1>
          <p className="text-muted-foreground mt-1">
            Recent deals, market signals, and investor and company data across your ecosystem
          </p>
        </div>
        <Link to="/market-intelligence/graph"
          className="hidden md:inline-flex items-center justify-center gap-2 rounded-md border px-4 h-10 text-sm font-semibold hover:bg-muted shrink-0">
          <Network className="h-4 w-4" /> Investor graph
        </Link>
      </div>

      {/* Phones: lead with "who fits me", the graph is a power-user tool */}
      <div className="md:hidden grid grid-cols-[1fr_auto] gap-2">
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

        {/* ── Recent Deals ─────────────────────────────────────────────── */}
        <TabsContent value="deals" className="mt-8 space-y-4">
          <MarketIntelFilters />
          {dealsLoading ? (
            <div className="text-center py-16 text-muted-foreground text-sm animate-pulse">Loading recent deals…</div>
          ) : !dealsData || dealsData.items.length === 0 ? (
            <div className="text-center py-24 bg-card border rounded-[8px]">
              <TrendingUp className="h-12 w-12 text-muted-foreground mx-auto mb-4 opacity-50" />
              <h3 className="text-lg font-semibold">No deals tracked yet</h3>
              <p className="text-muted-foreground mt-1">Recent funding rounds will appear here as they're ingested.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {dealsData.items.map((d) => (
                <DealRow key={d.id} deal={d} />
              ))}
              {dealsData.gated && (
                <div className="pt-4">
                  <MarketIntelPaywall totalAvailable={dealsData.total_available} />
                </div>
              )}
            </div>
          )}
        </TabsContent>

        {/* ── Market Signals ───────────────────────────────────────────── */}
        <TabsContent value="signals" className="mt-8 space-y-8">
          <FundingMapCard />
          <MarketSignalsHeatmap />
          <MarketInsightsBreakdown />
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


        {/* ── Similar Companies ────────────────────────────────────────── */}
        <TabsContent value="companies" className="mt-8 space-y-4">
          <MarketIntelFilters />
          {companiesLoading ? (
            <div className="text-center py-16 text-muted-foreground text-sm animate-pulse">Loading similar companies…</div>
          ) : companiesError ? (
            <div className="text-center py-24 bg-card border rounded-[8px]">
              <Users2 className="h-12 w-12 text-destructive mx-auto mb-4 opacity-50" />
              <h3 className="text-lg font-semibold">Couldn't load companies</h3>
              <p className="text-muted-foreground mt-1">Something went wrong on our end — try refreshing.</p>
            </div>
          ) : !companiesData || companiesData.items.length === 0 ? (
            <div className="text-center py-24 bg-card border rounded-[8px]">
              <Users2 className="h-12 w-12 text-muted-foreground mx-auto mb-4 opacity-50" />
              <h3 className="text-lg font-semibold">No tracked companies yet</h3>
              <p className="text-muted-foreground mt-1">Companies appear here as deals are ingested into Market Intelligence.</p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {companiesData.items.map((c) => (
                  <CompanyCard key={c.id} company={c} />
                ))}
              </div>
              {companiesData.gated && (
                <div className="pt-6">
                  <MarketIntelPaywall totalAvailable={companiesData.total_available} />
                </div>
              )}
            </>
          )}
        </TabsContent>
      </Tabs>

    </div>
  );
}
