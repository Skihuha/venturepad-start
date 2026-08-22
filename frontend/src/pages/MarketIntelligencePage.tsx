import { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import {
  TrendingUp, BarChart3, Newspaper, ExternalLink, DollarSign,
  Building2, Search, CheckCircle, Globe, Linkedin,
  Star, MapPin, Target, Gem, ChevronDown, ChevronUp, Plus,
  Users2, Award, AlertTriangle,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuthStore } from "@/stores/auth-store";
import { apiClient } from "@/lib/api-client";
import { useInvestorCRMStore } from "@/stores/investor-crm-store";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { DealRow, type MarketIntelDeal } from "@/components/market-intel/DealRow";
import { MarketSignalsHeatmap } from "@/components/market-intel/MarketSignalsHeatmap";
import { MarketInsightsBreakdown } from "@/components/market-intel/MarketInsightsBreakdown";
import { CompanyCard, type MarketIntelCompany } from "@/components/market-intel/CompanyCard";
import { CountdownBadge } from "@/components/market-intel/CountdownBadge";
import { InvestorDetailDialog } from "@/components/market-intel/InvestorDetailDialog";
import { MarketIntelFilters, useMarketIntelFilterParams } from "@/components/market-intel/MarketIntelFilters";
import { MarketIntelPaywall } from "@/components/market-intel/MarketIntelPaywall";

// ── Market Intelligence view tabs (full merge of the former /investors and
// /market-intelligence pages — see plan "Phase 2: Consolidated Front-End") ────
const VIEWS = [
  { value: "deals", label: "Recent Deals", icon: TrendingUp },
  { value: "signals", label: "Market Signals", icon: BarChart3 },
  { value: "reports", label: "Market Reports", icon: Newspaper },
  { value: "finder", label: "Investor Finder", icon: Building2 },
  { value: "companies", label: "Similar Companies", icon: Users2 },
  { value: "grants", label: "Grants & Calls", icon: Award },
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

// ── Investor Finder + Grants & Calls ───────────────────────────────────────────
const CATEGORIES = [
  { value: "all", label: "All" },
  { value: "vcs", label: "VCs" },
  { value: "accelerators", label: "Accelerators" },
  { value: "angels", label: "Angels" },
  { value: "grants", label: "Grants & Impact" },
];

const CATEGORY_COLORS: Record<string, string> = {
  vcs: "bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300",
  accelerators: "bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300",
  angels: "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300",
  grants: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
};

const CATEGORY_LABELS: Record<string, string> = {
  vcs: "VC", accelerators: "Accelerator", angels: "Angel", grants: "Grant / Impact",
};

interface PortfolioCompany { name: string; sector?: string; exit?: boolean; }
interface Investor {
  id: string; name: string; organization: string; category: string;
  description: string; amount_display: string;
  stage_focus: string[]; sector_focus_json: string[];
  geography_focus: string[]; founder_type_focus: string[];
  website: string; contact_name: string; contact_title: string;
  contact_email: string; linkedin_url: string;
  portfolio_companies: PortfolioCompany[];
  hidden_gem: boolean; ai_verified: boolean;
  is_ai_generated?: boolean;
  application_url?: string;
  eligibility_criteria?: string;
  overlap_pct?: number;
  deadline?: string | null;
}

function isBestMatch(inv: Investor, founderSector: string): boolean {
  if (!founderSector) return false;
  return inv.sector_focus_json.some(
    (s) => s.toLowerCase().includes(founderSector) || founderSector.includes(s.toLowerCase()) || s.toLowerCase() === "all sectors"
  );
}

function overlapBadgeClass(pct: number) {
  if (pct >= 60) return "bg-emerald-500/10 text-emerald-600";
  if (pct >= 30) return "bg-amber-500/10 text-amber-600";
  return "bg-secondary text-muted-foreground";
}

function InvestorCard({ inv, founderSector, addInvestorToCRM, onViewDetails }: { inv: Investor; founderSector: string; addInvestorToCRM: (inv: Investor) => void; onViewDetails: (inv: Investor) => void }) {
  const [showPortfolio, setShowPortfolio] = useState(false);
  const bestMatch = isBestMatch(inv, founderSector);
  const hasPortfolio = inv.portfolio_companies && inv.portfolio_companies.length > 0;

  return (
    <Card
      className={`p-6 flex flex-col h-full hover:shadow-none transition-all border-border hover:border-primary/50 cursor-pointer group ${bestMatch ? "ring-1 ring-emerald-400/40 dark:ring-emerald-500/30" : ""}`}
      onClick={() => onViewDetails(inv)}
    >
      <div className="flex items-center justify-between mb-4">
        <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${CATEGORY_COLORS[inv.category] ?? "bg-secondary text-secondary-foreground"}`}>
          {CATEGORY_LABELS[inv.category] ?? inv.category}
        </span>
        <div className="flex items-center gap-1.5 flex-wrap justify-end">
          {typeof inv.overlap_pct === "number" && inv.overlap_pct > 0 && (
            <Badge variant="outline" className={cn("border-none font-bold text-[10px] py-1", overlapBadgeClass(inv.overlap_pct))}>
              {inv.overlap_pct}% Overlap
            </Badge>
          )}
          {inv.hidden_gem && (
            <span className="flex items-center gap-1 text-xs font-semibold text-purple-600 bg-purple-50 px-2 py-1 rounded-full dark:bg-purple-500/10 dark:text-purple-400">
              <Gem className="h-3 w-3" /> Hidden Gem
            </span>
          )}
          {bestMatch && (
            <span className="flex items-center gap-1 text-xs font-semibold text-emerald-600 bg-emerald-50 px-2 py-1 rounded-full dark:bg-emerald-500/10 dark:text-emerald-400">
              <Star className="h-3 w-3 fill-current" /> Best Match
            </span>
          )}
          {inv.ai_verified && (
            <span className="flex items-center gap-1 text-xs font-semibold text-green-600 bg-green-50 px-2 py-1 rounded-full dark:bg-green-500/10 dark:text-green-400">
              <CheckCircle className="h-3 w-3" /> Verified
            </span>
          )}
          {inv.is_ai_generated && (
            <span className="flex items-center gap-1 text-xs font-semibold text-amber-600 bg-amber-50 px-2 py-1 rounded-full dark:bg-amber-500/10 dark:text-amber-400">
              <AlertTriangle className="h-3 w-3" /> AI-suggested
            </span>
          )}
        </div>
      </div>

      <h3 className="font-sans font-bold text-xl mb-0.5 leading-tight group-hover:text-primary transition-colors">{inv.name}</h3>
      <p className="text-sm text-muted-foreground font-medium mb-3">{inv.organization}</p>

      <p className="text-sm line-clamp-3 mb-5 text-zinc-600 dark:text-zinc-400 flex-1">{inv.description}</p>

      <div className="grid grid-cols-2 gap-y-4 gap-x-3 text-sm mb-5 pb-5 border-b border-border/50">
        <div>
          <span className="flex items-center gap-1 text-muted-foreground text-xs uppercase tracking-wider mb-1">
            <DollarSign className="h-3 w-3" /> Check Size
          </span>
          <span className="font-semibold text-xs leading-snug">{inv.amount_display || "Undisclosed"}</span>
        </div>
        <div>
          <span className="flex items-center gap-1 text-muted-foreground text-xs uppercase tracking-wider mb-1">
            <Target className="h-3 w-3" /> Stage
          </span>
          <div className="flex flex-wrap gap-1">
            {(inv.stage_focus || []).map((s) => (
              <span key={s} className="bg-secondary text-secondary-foreground px-1.5 py-0.5 rounded text-xs">{s}</span>
            ))}
          </div>
        </div>
        <div className="col-span-2">
          <span className="flex items-center gap-1 text-muted-foreground text-xs uppercase tracking-wider mb-1">
            <Building2 className="h-3 w-3" /> Sectors
          </span>
          <div className="flex flex-wrap gap-1">
            {(inv.sector_focus_json || []).map((s) => (
              <span key={s} className="bg-primary/10 text-primary px-1.5 py-0.5 rounded text-xs">{s}</span>
            ))}
          </div>
        </div>
        <div className="col-span-2">
          <span className="flex items-center gap-1 text-muted-foreground text-xs uppercase tracking-wider mb-1">
            <MapPin className="h-3 w-3" /> Geography
          </span>
          <div className="flex flex-wrap gap-1">
            {(inv.geography_focus || []).map((g) => (
              <span key={g} className="bg-secondary text-secondary-foreground px-1.5 py-0.5 rounded text-xs">{g}</span>
            ))}
          </div>
        </div>
      </div>

      {hasPortfolio && (
        <div className="mb-4">
          <button
            className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors mb-2"
            onClick={(e) => { e.stopPropagation(); setShowPortfolio(!showPortfolio); }}
          >
            {showPortfolio ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            Past Portfolio ({inv.portfolio_companies.length} companies)
          </button>
          {showPortfolio && (
            <div className="flex flex-wrap gap-1.5">
              {inv.portfolio_companies.map((co, i) => (
                <span key={i} className="text-xs bg-muted px-2 py-1 rounded-full text-muted-foreground border">
                  {co.name}{co.sector ? ` · ${co.sector}` : ""}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="mb-5 px-1 py-1">
        <p className="text-sm font-semibold leading-tight">{inv.contact_name}</p>
        <p className="text-xs text-muted-foreground mb-3">{inv.contact_title}</p>
        <div className="flex items-center gap-3">
          {inv.website && (
            <a href={inv.website} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-primary transition-colors">
              <Globe className="h-4 w-4" /><span>Website</span>
            </a>
          )}
          {inv.linkedin_url && (
            <a href={inv.linkedin_url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-[#0A66C2] transition-colors">
              <Linkedin className="h-4 w-4" /><span>LinkedIn</span>
            </a>
          )}
        </div>
      </div>

      {inv.deadline && (
        <div className="mb-4">
          <CountdownBadge deadline={inv.deadline} />
        </div>
      )}

      <div className="flex gap-2 mt-auto">
        <Button
          className="flex-1 gap-2 border-primary/20 hover:border-primary/40"
          variant="outline"
          onClick={(e) => { e.stopPropagation(); onViewDetails(inv); }}
        >
          View Details <ExternalLink className="h-4 w-4" />
        </Button>
      </div>
      <Button
        size="sm"
        variant="outline"
        className="w-full mt-2 rounded-[8px] border-2 gap-2 font-bold text-xs hover:bg-primary/5 hover:border-primary/30 hover:text-primary transition-all"
        onClick={(e) => {
          e.stopPropagation();
          addInvestorToCRM(inv);
        }}
      >
        <Plus className="h-3.5 w-3.5" /> Add to CRM Pipeline
      </Button>
    </Card>
  );
}

// ── Main component ───────────────────────────────────────────────────────────
export default function MarketIntelligencePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeView = searchParams.get("tab") || "deals";
  const setActiveView = (view: string) => setSearchParams(view === "deals" ? {} : { tab: view });
  const { toast } = useToast();
  const queryClientRoot = useQueryClient();

  // ── Market Intelligence Pro checkout return handler ───────────────────────
  // Fallback path: cron_subscription_billing's webhook is the reliable path, this
  // just gives immediate feedback when the user is still on the page after checkout.
  useEffect(() => {
    const subRef = searchParams.get("sub_ref");
    if (!subRef) return;
    apiClient.post(`/subscriptions/market-intel/verify?reference=${encodeURIComponent(subRef)}`, {})
      .then(() => {
        toast({ title: "Market Intelligence Pro activated 🎉", description: "You now have full access." });
        queryClientRoot.invalidateQueries({ queryKey: ["market-intel-deals"] });
        queryClientRoot.invalidateQueries({ queryKey: ["market-intel-companies"] });
      })
      .catch((e: any) => {
        toast({ title: "Couldn't confirm payment", description: e.detail || e.message, variant: "destructive" });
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
      return apiClient.get<{ items: MarketIntelDeal[]; total: number; gated?: boolean; total_available?: number }>(`/market-intel/deals${qs ? `?${qs}` : ""}`);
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

  const reports = reportsData?.articles || [];

  // ── Investor Finder / Companies / Grants ──────────────────────────────────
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
      return { ...old, items: old.items.map((i) => (i.id === id ? { ...i, ...updates } : i)) };
    });
  };

  const { data: apiData, isLoading: investorsLoading, isError: investorsError } = useQuery({
    queryKey: ["investors"],
    queryFn: () => apiClient.get<{ items: Investor[]; source: string; total: number }>("/investors/all"),
    staleTime: 5 * 60_000,
    retry: 1,
  });

  const { data: companiesData, isLoading: companiesLoading, isError: companiesError } = useQuery({
    queryKey: ["market-intel-companies", filters.sector, filters.country, filters.stage],
    queryFn: () => {
      const params = new URLSearchParams();
      if (filters.sector) params.set("sector", filters.sector);
      if (filters.country) params.set("country", filters.country);
      if (filters.stage) params.set("stage", filters.stage);
      const qs = params.toString();
      return apiClient.get<{ items: MarketIntelCompany[]; total: number; gated?: boolean; total_available?: number }>(`/market-intel/companies${qs ? `?${qs}` : ""}`);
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
    const aScore = (isBestMatch(a, founderSector) ? 2 : 0) + (a.hidden_gem ? 1 : 0);
    const bScore = (isBestMatch(b, founderSector) ? 2 : 0) + (b.hidden_gem ? 1 : 0);
    return bScore - aScore;
  });

  const displayed = sorted.filter((inv) => {
    const matchesTab = activeTab === "all" || inv.category === activeTab;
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

  const grantsWithDeadline = allInvestors
    .filter((inv) => inv.category === "grants")
    .sort((a, b) => {
      if (!a.deadline && !b.deadline) return 0;
      if (!a.deadline) return 1;
      if (!b.deadline) return -1;
      return new Date(a.deadline).getTime() - new Date(b.deadline).getTime();
    });

  return (
    <div className="max-w-5xl mx-auto w-full space-y-8 animate-fade-in pb-12">
      {/* ── Page header ──────────────────────────────────────────────────── */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="font-sans text-2xl lg:text-3xl font-bold">Market Intelligence</h1>
          <p className="text-muted-foreground mt-1">
            Investor matches, recent deals, and funding trends across your ecosystem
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
        <TabsList className="w-full overflow-x-auto h-12 px-2 border justify-start">
          {VIEWS.map((v) => (
            <TabsTrigger key={v.value} value={v.value} className="px-4 gap-1.5 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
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
            <TabsList className="w-full md:w-auto overflow-x-auto h-12 px-2 border">
              {CATEGORIES.map((cat) => (
                <TabsTrigger key={cat.value} value={cat.value} className="px-6 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
                  {cat.label}
                </TabsTrigger>
              ))}
            </TabsList>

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

        {/* ── Grants & Calls ───────────────────────────────────────────── */}
        <TabsContent value="grants" className="mt-8">
          {investorsLoading && !apiData ? (
            <div className="text-center py-16 text-muted-foreground text-sm animate-pulse">Loading grants…</div>
          ) : investorsError ? (
            <div className="text-center py-24 bg-card border rounded-[8px]">
              <Award className="h-12 w-12 text-destructive mx-auto mb-4 opacity-50" />
              <h3 className="text-lg font-semibold">Couldn't load grants</h3>
              <p className="text-muted-foreground mt-1">Something went wrong on our end — try refreshing.</p>
            </div>
          ) : grantsWithDeadline.length === 0 ? (
            <div className="text-center py-24 bg-card border rounded-[8px]">
              <Award className="h-12 w-12 text-muted-foreground mx-auto mb-4 opacity-50" />
              <h3 className="text-lg font-semibold">No open calls right now</h3>
              <p className="text-muted-foreground mt-1">Check back soon for new grants and applications.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {grantsWithDeadline.map((inv) => (
                <InvestorCard key={inv.id} inv={inv} founderSector={founderSector} addInvestorToCRM={handleAddToCRM} onViewDetails={handleViewDetails} />
              ))}
            </div>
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
