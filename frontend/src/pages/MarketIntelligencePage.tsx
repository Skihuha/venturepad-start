import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { TrendingUp, BarChart3, Newspaper, ExternalLink, DollarSign } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiClient } from "@/lib/api-client";
import { DealRow, type MarketIntelDeal } from "@/components/market-intel/DealRow";
import { MarketSignalsHeatmap } from "@/components/market-intel/MarketSignalsHeatmap";
import { MarketInsightsBreakdown } from "@/components/market-intel/MarketInsightsBreakdown";

// ── Market Intelligence view tabs ────────────────────────────────────────────
const VIEWS = [
  { value: "deals", label: "Recent Deals", icon: TrendingUp },
  { value: "signals", label: "Market Signals", icon: BarChart3 },
  { value: "reports", label: "Market Reports", icon: Newspaper },
];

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

export default function MarketIntelligencePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeView = searchParams.get("tab") || "deals";
  const setActiveView = (view: string) => setSearchParams(view === "deals" ? {} : { tab: view });

  const { data: dealsData, isLoading: dealsLoading } = useQuery({
    queryKey: ["market-intel-deals"],
    queryFn: () => apiClient.get<{ items: MarketIntelDeal[]; total: number }>("/market-intel/deals"),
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

  return (
    <div className="max-w-5xl mx-auto w-full space-y-8 animate-fade-in pb-12">
      {/* ── Page header ──────────────────────────────────────────────────── */}
      <div>
        <h1 className="font-sans text-2xl lg:text-3xl font-bold">Market Intelligence</h1>
        <p className="text-muted-foreground mt-1">Recent deals, funding trends, and market reports across your ecosystem</p>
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
        <TabsContent value="deals" className="mt-8">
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
      </Tabs>
    </div>
  );
}
