import { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import {
  TrendingUp, BarChart3, Newspaper, ExternalLink, DollarSign,
  Building2, Search, Star, Target, Gem, Users2, CheckCircle2,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuthStore } from "@/stores/auth-store";
import { apiClient } from "@/lib/api-client";
import { useInvestorCRMStore } from "@/stores/investor-crm-store";
import { toast } from "sonner";
import { DealRow, type MarketIntelDeal } from "@/components/market-intel/DealRow";
import { MarketSignalsHeatmap } from "@/components/market-intel/MarketSignalsHeatmap";
import { MarketInsightsBreakdown } from "@/components/market-intel/MarketInsightsBreakdown";
import { CompanyCard, type MarketIntelCompany } from "@/components/market-intel/CompanyCard";
import { InvestorDetailDialog } from "@/components/market-intel/InvestorDetailDialog";
import { MarketIntelFilters, useMarketIntelFilterParams } from "@/components/market-intel/MarketIntelFilters";
import { MarketIntelPaywall } from "@/components/market-intel/MarketIntelPaywall";
import { InvestorCard, CATEGORIES, isBestMatch, type Investor } from "@/components/market-intel/InvestorCard";

// ── Market Intelligence: pure market data (deals, signals, reports, investor
// research, comparable companies). Time-bound application content (Grants,
// Accelerators, Open Investor Calls) lives on the separate Opportunities page —
// see OpportunitiesPage.tsx. ──────────────────────────────────────────────────
const VIEWS = [
  { value: "deals", label: "Recent Deals", icon: TrendingUp },
  { value: "signals", label: "Market Signals", icon: BarChart3 },
  { value: "reports", label: "Market Reports", icon: Newspaper },
  { value: "finder", label: "Investor Finder", icon: Building2 },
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
          <a href={article.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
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

  // ── Investor Finder / Similar Companies ────────────────────────────────────
  const user = useAuthStore((s) => s.user);
  const founderType: string = (user as any)?.founder_type ?? "for_profit";
  const founderSector = ((user as any)?.sector ?? "").toLowerCase();
  const founderStage: string = (user as any)?.stage ?? "";

  const { addInvestor } = useInvestorCRMStore();

  const handleAddToCRM = (inv: Investor) => {
    addInvestor({
      name: inv.contact_name || inv.name,
      organization: inv.organization,
      stageId: "lead",
      email: inv.contact_email,
      website: inv.website,
      investor_listing_id: inv.id,
    });
    toast.success(`${inv.contact_name || inv.name} added to your CRM`);
  };

  const [searchQuery, setSearchQuery] = useState("");
  const [activeTab, setActiveTab] = useState("all");

  const [selectedInvestor, setSelectedInvestor] = useState<Investor | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const handleViewDetails = (inv: Investor) => {
    setSelectedInvestor(inv);
    setDetailOpen(true);
  };

  const queryClient = useQueryClient();
  const handleEnriched = (id: string, updates: Partial<Investor>) => {
    setSelectedInvestor((prev) => (prev && prev.id === id ? { ...prev, ...updates } : prev));
    queryClient.setQueryData<{ items: Investor[]; source: string; total: number }>(["investors"], (old) => {
      if (!old) return old;
      return { ...old, items: (Array.isArray(old.items) ? old.items : []).map((i) => (i.id === id ? { ...i, ...updates } : i)) };
    });
  };

  const { data: apiData, isLoading: investorsLoading, isError: investorsError } = useQuery({
    queryKey: ["investors"],
    queryFn: async () => {
      const response = await apiClient.get<Partial<{ items: Investor[]; source: string; total: number }>>("/investors/all");
      const items = Array.isArray(response?.items) ? response.items : [];
      return {
        ...response,
        items: items.map((investor) => ({
          ...investor,
          stage_focus: Array.isArray(investor.stage_focus) ? investor.stage_focus : [],
          sector_focus_json: Array.isArray(investor.sector_focus_json) ? investor.sector_focus_json : [],
          geography_focus: Array.isArray(investor.geography_focus) ? investor.geography_focus : [],
          founder_type_focus: Array.isArray(investor.founder_type_focus) ? investor.founder_type_focus : [],
          portfolio_companies: Array.isArray(investor.portfolio_companies) ? investor.portfolio_companies : [],
        })),
      };
    },
    staleTime: 5 * 60_000,
    retry: 1,
    enabled: activeView === "finder",
  });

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

  const allInvestors: Investor[] = apiData?.items || [];

  const typeFiltered = allInvestors.filter((inv) =>
    !inv.founder_type_focus?.length || inv.founder_type_focus.includes(founderType) || inv.founder_type_focus.includes("for_profit")
  );

  const sorted = [...typeFiltered].sort((a, b) => {
    const aCanonical = a.is_canonical ? 10 : 0;
    const bCanonical = b.is_canonical ? 10 : 0;
    const aScore = aCanonical + (isBestMatch(a, founderSector) ? 2 : 0) + (a.hidden_gem ? 1 : 0);
    const bScore = bCanonical + (isBestMatch(b, founderSector) ? 2 : 0) + (b.hidden_gem ? 1 : 0);
    return bScore - aScore;
  });

  const displayed = sorted.filter((inv) => {
    const matchesTab = activeTab === "all" || inv.category === activeTab;
    // Strict rule: If it's a grant or accelerator without a direct application link, hide it (unless it is an Intel-verified canonical profile)
    if (!inv.is_canonical && (inv.category === "grants" || inv.category === "accelerators") && (!inv.has_direct_apply || !inv.application_url)) {
      return false;
    }
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      !q ||
      inv.name.toLowerCase().includes(q) ||
      (inv.description || "").toLowerCase().includes(q) ||
      (inv.organization || "").toLowerCase().includes(q) ||
      (inv.sector_focus_json || []).some((s) => s.toLowerCase().includes(q));
    return matchesTab && matchesSearch;
  });

  const bestMatchCount = sorted.filter((inv) => isBestMatch(inv, founderSector)).length;
  const hiddenGemCount = sorted.filter((inv) => inv.hidden_gem).length;
  const showBanner = !!(founderSector || founderType || founderStage);
  const sectorLabel = founderSector ? founderSector.charAt(0).toUpperCase() + founderSector.slice(1) : "";
  const typeLabel = founderType === "nonprofit" ? "nonprofit" : "for-profit";
  const stageLabel = founderStage ? ` at ${founderStage} stage` : "";

  return (
    <div className="max-w-5xl mx-auto w-full space-y-8 animate-fade-in pb-12">
      {/* ── Page header ──────────────────────────────────────────────────── */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="font-sans text-2xl lg:text-3xl font-bold">Market Intelligence</h1>
          <p className="text-muted-foreground mt-1">
            Recent deals, market signals, and investor and company data across your ecosystem
            {apiData?.source === "db" && <span className="ml-2 text-xs text-emerald-600 font-semibold">● Live DB</span>}
          </p>
        </div>
        {activeView === "finder" && (
          <div className="relative w-full md:w-80">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search investors, sectors..."
              className="pl-9 h-12 bg-card border-2"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        )}
      </div>

      {/* ── View tabs ────────────────────────────────────────────────────── */}
      <Tabs value={activeView} onValueChange={setActiveView}>
        <TabsList className="w-full overflow-x-auto h-12 px-2 border justify-start mobile-scroll-x touch-pan-x scrollbar-none flex">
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
              {reports.map((a) => (
                <MarketReportCard key={a.id} article={a} />
              ))}
            </div>
          )}
        </TabsContent>

        {/* ── Investor Finder ──────────────────────────────────────────── */}
        <TabsContent value="finder" className="mt-8 space-y-8">
          {showBanner && allInvestors.length > 0 && (
            <div className="flex items-start gap-3 px-4 py-3 rounded-[8px] border border-blue-200 bg-blue-50 dark:border-blue-500/20 dark:bg-blue-500/10 text-blue-800 dark:text-blue-300 text-sm">
              <Target className="h-4 w-4 mt-0.5 shrink-0" />
              <span>
                Showing <strong>{typeFiltered.length}</strong> opportunities matched to{" "}
                {sectorLabel && <strong>{sectorLabel} </strong>}
                <strong>{typeLabel}</strong> founders{stageLabel && <strong>{stageLabel}</strong>}.{" "}
                {bestMatchCount > 0 && (
                  <><strong>{bestMatchCount}</strong> have a <span className="inline-flex items-center gap-0.5 font-semibold text-emerald-600 dark:text-emerald-400"><Star className="h-3 w-3 fill-current" /> Best Match</span> for your sector.{" "}</>
                )}
                {hiddenGemCount > 0 && (
                  <><strong>{hiddenGemCount}</strong> are <span className="inline-flex items-center gap-0.5 font-semibold text-purple-600 dark:text-purple-400"><Gem className="h-3 w-3" /> Hidden Gems</span> — lesser-known but highly active.</>
                )}
              </span>
            </div>
          )}

          <Tabs defaultValue="all" onValueChange={setActiveTab}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <TabsList className="w-full sm:w-auto overflow-x-auto h-12 px-2 border mobile-scroll-x touch-pan-x scrollbar-none flex justify-start">
                {CATEGORIES.map((cat) => (
                  <TabsTrigger key={cat.value} value={cat.value} className="px-4 sm:px-6 shrink-0 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground text-xs sm:text-sm">
                    {cat.label}
                  </TabsTrigger>
                ))}
              </TabsList>
              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 shrink-0 self-start sm:self-auto">
                <CheckCircle2 className="h-3.5 w-3.5" /> Direct Application Portals Only
              </div>
            </div>

            <TabsContent value={activeTab} className="mt-8">
              {investorsLoading && !apiData ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div key={i} className="rounded-[8px] border bg-card p-6 space-y-4 animate-pulse">
                      <div className="h-4 w-24 bg-muted rounded-full" />
                      <div className="h-5 w-3/4 bg-muted rounded" />
                      <div className="h-4 w-1/2 bg-muted rounded" />
                      <div className="space-y-2">
                        <div className="h-3 bg-muted rounded" />
                        <div className="h-3 bg-muted rounded w-5/6" />
                        <div className="h-3 bg-muted rounded w-4/6" />
                      </div>
                      <div className="h-9 bg-muted rounded-lg mt-4" />
                    </div>
                  ))}
                </div>
              ) : investorsError ? (
                <div className="text-center py-24 bg-card border rounded-[8px]">
                  <Building2 className="h-12 w-12 text-destructive mx-auto mb-4 opacity-50" />
                  <h3 className="text-lg font-semibold">Couldn't load investors</h3>
                  <p className="text-muted-foreground mt-1">Something went wrong on our end — try refreshing.</p>
                </div>
              ) : displayed.length === 0 ? (
                <div className="text-center py-24 bg-card border rounded-[8px]">
                  <Building2 className="h-12 w-12 text-muted-foreground mx-auto mb-4 opacity-50" />
                  <h3 className="text-lg font-semibold">No matches for this filter</h3>
                  <p className="text-muted-foreground mt-1">Try a different category or clear the search.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {displayed.map((inv) => (
                    <InvestorCard key={inv.id} inv={inv} founderSector={founderSector} addInvestorToCRM={handleAddToCRM} onViewDetails={handleViewDetails} />
                  ))}
                </div>
              )}
            </TabsContent>
          </Tabs>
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

      <InvestorDetailDialog
        investor={selectedInvestor}
        open={detailOpen}
        onOpenChange={setDetailOpen}
        onAddToCRM={handleAddToCRM}
        onEnriched={handleEnriched}
      />
    </div>
  );
}
