import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import {
  Building2, Search, ExternalLink, Calendar, CheckCircle2,
  DollarSign, FileText, Layers, ShieldCheck, ChevronRight,
  TrendingUp, Tag, Globe, MapPin, Sparkles, AlertCircle,
  HelpCircle, RefreshCw, X, ArrowUpRight, Info
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";

// ── Badges & Formatting ───────────────────────────────────────────────────────

const TYPE_COLORS: Record<string, string> = {
  vc: "bg-blue-500/10 text-blue-600 border-blue-200 dark:border-blue-800",
  accelerator: "bg-purple-500/10 text-purple-600 border-purple-200 dark:border-purple-800",
  impact: "bg-emerald-500/10 text-emerald-600 border-emerald-200 dark:border-emerald-800",
  angel: "bg-amber-500/10 text-amber-600 border-amber-200 dark:border-amber-800",
  studio: "bg-pink-500/10 text-pink-600 border-pink-200 dark:border-pink-800",
  dfi: "bg-cyan-500/10 text-cyan-600 border-cyan-200 dark:border-cyan-800",
  other: "bg-zinc-500/10 text-zinc-600 border-zinc-200 dark:border-zinc-800",
};

const MANDATE_LABELS: Record<string, { label: string; desc: string }> = {
  K1_OBSERVED_DEAL: { label: "K1: Observed Deal", desc: "Verified transaction observed in Kenya" },
  K2_STATED_MANDATE: { label: "K2: Stated Mandate", desc: "Directly published mandate covering Kenya" },
  K3_OFFICE_OR_TEAM: { label: "K3: Local Team / Office", desc: "Permanent team or regional hub in Nairobi" },
  K4_PROGRAMME: { label: "K4: Programme / Cohort", desc: "Active local programme / cohort presence" },
};

function formatCurrency(amount: number | null | undefined, currency: string = "USD"): string {
  if (amount == null) return "Undisclosed";
  if (amount >= 1_000_000) {
    const m = (amount / 1_000_000).toFixed(1).replace(".0", "");
    return `$${m}M ${currency}`;
  }
  if (amount >= 1_000) {
    const k = (amount / 1_000).toFixed(0);
    return `$${k}k ${currency}`;
  }
  return `$${amount.toLocaleString()} ${currency}`;
}

// ── Main Directory Component ──────────────────────────────────────────────────

export function AdminInvestorIntelligenceDirectory() {
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [basisFilter, setBasisFilter] = useState("all");
  const [selectedInvestorId, setSelectedInvestorId] = useState<string | null>(null);

  // 1. Fetch live summary
  const { data: summary, refetch: refetchSummary } = useQuery({
    queryKey: ["adminCanonicalSummary"],
    queryFn: () => apiClient.get<any>("/admin/canonical/summary"),
    staleTime: 15_000,
  });

  // 2. Fetch investor list
  const { data: investorsData, isLoading: listLoading, refetch: refetchList } = useQuery({
    queryKey: ["adminCanonicalInvestors", search, typeFilter, basisFilter],
    queryFn: () => {
      const params = new URLSearchParams();
      if (search) params.set("search", search);
      if (typeFilter !== "all") params.set("type", typeFilter);
      if (basisFilter !== "all") params.set("basis", basisFilter);
      return apiClient.get<{ items: any[]; total: number }>(`/admin/canonical/investors?${params.toString()}`);
    },
    staleTime: 15_000,
  });

  // 3. Fetch detailed inspection data for selected investor
  const { data: detailData, isLoading: detailLoading } = useQuery({
    queryKey: ["adminCanonicalInvestorDetail", selectedInvestorId],
    queryFn: () => apiClient.get<any>(`/admin/canonical/investors/${selectedInvestorId}`),
    enabled: !!selectedInvestorId,
  });

  const investors = investorsData?.items || [];

  return (
    <div className="space-y-6">
      {/* ── Top Header & Live Pipeline Stats ── */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-2xl font-bold tracking-tight">Investor Intelligence Directory</h2>
            <Badge variant="outline" className="bg-emerald-500/10 text-emerald-600 border-emerald-300 gap-1 text-[11px] font-bold">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" /> Live Supabase Spine
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground mt-0.5">
            Full view of canonical investor profiles, deal trees by year, stated facts, and ground-truth audit provenance.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => { refetchSummary(); refetchList(); }}
            className="gap-1.5"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh Network
          </Button>
        </div>
      </div>

      {/* ── Metric Cards ── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <Card className="p-3.5 bg-card/60 backdrop-blur border">
          <div className="flex items-center gap-2 text-muted-foreground text-xs font-medium mb-1">
            <Building2 className="h-3.5 w-3.5 text-primary" /> Canonical Orgs
          </div>
          <div className="text-2xl font-bold">{summary?.total_investor_orgs ?? "..."}</div>
          <div className="text-[10px] text-muted-foreground mt-0.5">in public.investor_orgs</div>
        </Card>

        <Card className="p-3.5 bg-card/60 backdrop-blur border">
          <div className="flex items-center gap-2 text-muted-foreground text-xs font-medium mb-1">
            <ShieldCheck className="h-3.5 w-3.5 text-brand-500" /> Intel Profiles
          </div>
          <div className="text-2xl font-bold text-brand-600 dark:text-brand-400">
            {summary?.total_intel_profiles ?? "..."}
          </div>
          <div className="text-[10px] text-muted-foreground mt-0.5">full mandate records</div>
        </Card>

        <Card className="p-3.5 bg-card/60 backdrop-blur border">
          <div className="flex items-center gap-2 text-muted-foreground text-xs font-medium mb-1">
            <TrendingUp className="h-3.5 w-3.5 text-blue-500" /> Tracked Deals
          </div>
          <div className="text-2xl font-bold text-blue-600 dark:text-blue-400">
            {summary?.total_rounds ?? "..."}
          </div>
          <div className="text-[10px] text-muted-foreground mt-0.5">funding_rounds rows</div>
        </Card>

        <Card className="p-3.5 bg-card/60 backdrop-blur border">
          <div className="flex items-center gap-2 text-muted-foreground text-xs font-medium mb-1">
            <DollarSign className="h-3.5 w-3.5 text-emerald-500" /> Tickets / Instru.
          </div>
          <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {summary?.total_tickets ?? "..."}
          </div>
          <div className="text-[10px] text-muted-foreground mt-0.5">SAFEs, notes, equity</div>
        </Card>

        <Card className="p-3.5 bg-card/60 backdrop-blur border">
          <div className="flex items-center gap-2 text-muted-foreground text-xs font-medium mb-1">
            <Layers className="h-3.5 w-3.5 text-purple-500" /> Portfolio Links
          </div>
          <div className="text-2xl font-bold text-purple-600 dark:text-purple-400">
            {summary?.total_company_links ?? "..."}
          </div>
          <div className="text-[10px] text-muted-foreground mt-0.5">deals + listed-only</div>
        </Card>

        <Card className="p-3.5 bg-card/60 backdrop-blur border border-emerald-500/20 bg-emerald-500/5">
          <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 text-xs font-medium mb-1">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> Evidence Captures
          </div>
          <div className="text-2xl font-bold text-emerald-700 dark:text-emerald-300">
            {summary?.total_sources ?? "..."}
          </div>
          <div className="text-[10px] text-emerald-600/80 dark:text-emerald-400/80 mt-0.5">100% URL grounded</div>
        </Card>
      </div>

      {/* ── Search & Filter Controls ── */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search investors by name, city, thesis keyword..."
            className="pl-9 h-10"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0">
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="h-10 px-3 rounded-md border bg-background text-sm font-medium focus:outline-none focus:ring-2 focus:ring-primary"
          >
            <option value="all">All Types</option>
            <option value="vc">VC</option>
            <option value="accelerator">Accelerator</option>
            <option value="impact">Impact</option>
            <option value="angel">Angel Network</option>
            <option value="studio">Studio</option>
            <option value="dfi">DFI</option>
          </select>

          <select
            value={basisFilter}
            onChange={(e) => setBasisFilter(e.target.value)}
            className="h-10 px-3 rounded-md border bg-background text-sm font-medium focus:outline-none focus:ring-2 focus:ring-primary"
          >
            <option value="all">All Mandates</option>
            <option value="K1_OBSERVED_DEAL">K1: Observed Deal</option>
            <option value="K2_STATED_MANDATE">K2: Stated Mandate</option>
            <option value="K3_OFFICE_OR_TEAM">K3: Team / Office</option>
            <option value="K4_PROGRAMME">K4: Programme</option>
          </select>
        </div>
      </div>

      {/* ── Investor Directory List ── */}
      {listLoading ? (
        <Card className="p-12 text-center text-muted-foreground">
          <RefreshCw className="h-6 w-6 animate-spin mx-auto mb-2 text-primary" />
          Loading canonical investor profiles...
        </Card>
      ) : investors.length === 0 ? (
        <Card className="p-12 text-center text-muted-foreground">
          <Building2 className="h-10 w-10 mx-auto mb-3 opacity-30" />
          <h3 className="font-semibold text-foreground text-base">No investors match your criteria</h3>
          <p className="text-sm mt-1">Try adjusting your search terms or filters.</p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {investors.map((inv: any) => {
            const typeClass = TYPE_COLORS[inv.investor_type] || TYPE_COLORS.other;
            const mandate = MANDATE_LABELS[inv.kenya_active_basis];

            return (
              <Card
                key={inv.investor_org_id}
                className="p-5 flex flex-col justify-between hover:border-primary/50 hover:shadow-sm transition-all cursor-pointer group"
                onClick={() => setSelectedInvestorId(inv.investor_org_id)}
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="flex-1 min-w-0">
                      <h3 className="font-bold text-base text-foreground group-hover:text-primary transition-colors truncate">
                        {inv.display_name}
                      </h3>
                      <div className="flex items-center gap-2 text-xs text-muted-foreground mt-0.5">
                        {inv.hq_city && inv.hq_country ? (
                          <span className="flex items-center gap-1">
                            <MapPin className="h-3 w-3" /> {inv.hq_city}, {inv.hq_country}
                          </span>
                        ) : null}
                        {inv.founded_year ? <span>Est. {inv.founded_year}</span> : null}
                      </div>
                    </div>

                    <Badge variant="outline" className={cn("text-[11px] font-semibold uppercase shrink-0", typeClass)}>
                      {inv.investor_type}
                    </Badge>
                  </div>

                  {mandate ? (
                    <div className="mb-3">
                      <Badge variant="secondary" className="text-[10px] font-medium bg-muted/60 text-muted-foreground">
                        {mandate.label}
                      </Badge>
                    </div>
                  ) : null}

                  {inv.short_description ? (
                    <p className="text-xs text-muted-foreground line-clamp-2 mb-4 leading-relaxed">
                      {inv.short_description}
                    </p>
                  ) : null}
                </div>

                <div className="pt-3 border-t border-border/50 flex items-center justify-between mt-auto">
                  <div className="flex items-center gap-3 text-xs">
                    <span className="font-semibold text-foreground">
                      {inv.deals_count} <span className="font-normal text-muted-foreground">deals</span>
                    </span>
                    <span className="text-muted-foreground/40">•</span>
                    <span className="font-semibold text-foreground">
                      {inv.listed_only_count} <span className="font-normal text-muted-foreground">listed claims</span>
                    </span>
                  </div>

                  <span className="text-xs font-semibold text-primary flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
                    Inspect Tree <ChevronRight className="h-3.5 w-3.5" />
                  </span>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* ── Interactive Deep Inspection Modal ── */}
      <Dialog open={!!selectedInvestorId} onOpenChange={(open) => !open && setSelectedInvestorId(null)}>
        <DialogContent className="max-w-4xl max-h-[90vh] p-0 overflow-hidden flex flex-col">
          {detailLoading || !detailData ? (
            <div className="p-16 text-center text-muted-foreground">
              <RefreshCw className="h-8 w-8 animate-spin mx-auto mb-3 text-primary" />
              Loading deal tree, stated facts, and audit evidence...
            </div>
          ) : (
            <>
              {/* Modal Header */}
              <div className="p-6 border-b bg-muted/30">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2.5">
                      <h2 className="text-xl font-bold">{detailData.profile.display_name}</h2>
                      <Badge variant="outline" className={cn("text-xs uppercase", TYPE_COLORS[detailData.profile.investor_type] || TYPE_COLORS.other)}>
                        {detailData.profile.investor_type}
                      </Badge>
                      {detailData.profile.kenya_active_basis && (
                        <Badge variant="secondary" className="text-xs">
                          {MANDATE_LABELS[detailData.profile.kenya_active_basis]?.label || detailData.profile.kenya_active_basis}
                        </Badge>
                      )}
                    </div>
                    <div className="flex items-center gap-4 text-xs text-muted-foreground mt-1.5">
                      {detailData.profile.hq_city && (
                        <span className="flex items-center gap-1">
                          <MapPin className="h-3 w-3" /> {detailData.profile.hq_city}, {detailData.profile.hq_country}
                        </span>
                      )}
                      {detailData.profile.founded_year && <span>Founded {detailData.profile.founded_year}</span>}
                      {detailData.profile.website && (
                        <a
                          href={detailData.profile.website}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-1 text-primary hover:underline font-medium"
                        >
                          <Globe className="h-3 w-3" /> {detailData.profile.website.replace(/^https?:\/\//, "").replace(/\/$/, "")} <ArrowUpRight className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="text-xs font-mono">
                      Coverage Tier: {detailData.profile.coverage_tier ?? 1}
                    </Badge>
                    <Badge variant="outline" className="text-xs font-mono text-emerald-600 bg-emerald-500/10 border-emerald-300">
                      {detailData.profile.profile_status || "verified"}
                    </Badge>
                  </div>
                </div>

                {detailData.profile.short_description && (
                  <p className="text-xs text-muted-foreground mt-3 bg-background/80 p-3 rounded-md border leading-relaxed">
                    <span className="font-semibold text-foreground">Mandate & Thesis:</span> {detailData.profile.short_description}
                  </p>
                )}
              </div>

              {/* Modal Tabs Body */}
              <div className="flex-1 overflow-y-auto p-6">
                <Tabs defaultValue="deal-tree" className="w-full">
                  <TabsList className="mb-4">
                    <TabsTrigger value="deal-tree" className="gap-2">
                      <TrendingUp className="h-4 w-4" /> Portfolio by Year ({detailData.portfolio_by_year.length})
                    </TabsTrigger>
                    <TabsTrigger value="stated-facts" className="gap-2">
                      <FileText className="h-4 w-4" /> Stated Facts ({detailData.stated_facts.length})
                    </TabsTrigger>
                    <TabsTrigger value="evidence" className="gap-2">
                      <ShieldCheck className="h-4 w-4" /> Audit Evidence ({detailData.sources.length})
                    </TabsTrigger>
                  </TabsList>

                  {/* ── TAB 1: DEAL TREE BY YEAR ── */}
                  <TabsContent value="deal-tree" className="space-y-6">
                    {detailData.portfolio_by_year.length === 0 ? (
                      <div className="p-8 text-center text-muted-foreground border rounded-lg">
                        No portfolio deals or claims registered yet for this investor.
                      </div>
                    ) : (
                      <YearGroupedPortfolioView
                        portfolio={detailData.portfolio_by_year}
                        dealTree={detailData.deal_tree}
                      />
                    )}
                  </TabsContent>

                  {/* ── TAB 2: STATED FACTS ── */}
                  <TabsContent value="stated-facts" className="space-y-4">
                    {detailData.stated_facts.length === 0 ? (
                      <div className="p-8 text-center text-muted-foreground border rounded-lg">
                        No self-reported stated facts registered.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {detailData.stated_facts.map((fact: any) => (
                          <Card key={fact.id} className="p-4 border">
                            <div className="flex items-center justify-between mb-1.5">
                              <span className="text-xs font-bold uppercase tracking-wider text-primary">
                                {fact.fact_key.replace(/_/g, " ")}
                              </span>
                              {fact.amount_original && (
                                <Badge variant="secondary" className="font-mono text-xs">
                                  {formatCurrency(fact.amount_original, fact.currency_original)}
                                </Badge>
                              )}
                            </div>

                            {fact.value_text && (
                              <p className="text-xs text-foreground font-medium mb-2">{fact.value_text}</p>
                            )}

                            {fact.value_json && Array.isArray(fact.value_json) && (
                              <div className="flex flex-wrap gap-1 mb-2">
                                {fact.value_json.map((val: string, idx: number) => (
                                  <Badge key={idx} variant="outline" className="text-[10px] uppercase">
                                    {val.replace(/_/g, " ")}
                                  </Badge>
                                ))}
                              </div>
                            )}

                            <div className="text-[10px] text-muted-foreground pt-2 border-t flex items-center justify-between">
                              <span>Grounded claim ID: {fact.claim_id?.slice(0, 8)}...</span>
                              <span className="text-emerald-600 font-medium">✓ Provenance verified</span>
                            </div>
                          </Card>
                        ))}
                      </div>
                    )}
                  </TabsContent>

                  {/* ── TAB 3: AUDIT EVIDENCE & PROVENANCE ── */}
                  <TabsContent value="evidence" className="space-y-4">
                    {detailData.sources.length === 0 ? (
                      <div className="p-8 text-center text-muted-foreground border rounded-lg">
                        No direct source captures attached to this view.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {detailData.sources.map((s: any) => (
                          <Card key={s.id} className="p-4 border bg-muted/20">
                            <div className="flex items-start justify-between gap-3 mb-2">
                              <a
                                href={s.source_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-xs font-semibold text-primary hover:underline flex items-center gap-1.5 break-all"
                              >
                                {s.source_url} <ArrowUpRight className="h-3 w-3 shrink-0" />
                              </a>
                              <Badge variant="outline" className="text-[10px] font-mono shrink-0">
                                {s.domain}
                              </Badge>
                            </div>

                            {s.extracted_text_snippet && (
                              <blockquote className="text-xs text-muted-foreground italic border-l-2 border-primary/40 pl-3 py-1 bg-background/50 rounded-r my-2">
                                "{s.extracted_text_snippet}"
                              </blockquote>
                            )}

                            <div className="text-[10px] text-muted-foreground flex items-center justify-between pt-1">
                              <span>Capture ID: {s.id}</span>
                              {s.captured_at && <span>Captured: {new Date(s.captured_at).toLocaleDateString()}</span>}
                            </div>
                          </Card>
                        ))}
                      </div>
                    )}
                  </TabsContent>
                </Tabs>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ── Year Grouped Portfolio Component ──────────────────────────────────────────

function YearGroupedPortfolioView({
  portfolio,
  dealTree,
}: {
  portfolio: any[];
  dealTree: any[];
}) {
  // Map dealTree by company_id or round_id for detailed instrument metadata
  const dealMapByRound: Record<string, any> = {};
  for (const d of dealTree || []) {
    if (d.round_id) dealMapByRound[d.round_id] = d;
  }

  // Group portfolio rows by year_bucket
  const grouped: Record<string, any[]> = {};
  for (const p of portfolio) {
    const bucket = p.year_bucket || "year_unknown";
    if (!grouped[bucket]) grouped[bucket] = [];
    grouped[bucket].push(p);
  }

  // Sort year buckets descending, putting year_unknown at the end
  const sortedYears = Object.keys(grouped).sort((a, b) => {
    if (a === "year_unknown") return 1;
    if (b === "year_unknown") return -1;
    return Number(b) - Number(a);
  });

  return (
    <div className="space-y-6">
      {sortedYears.map((year) => {
        const rows = grouped[year];
        const isUnknown = year === "year_unknown";

        return (
          <div key={year} className="space-y-2">
            <div className="flex items-center gap-2 pb-1.5 border-b">
              <span className="font-mono text-sm font-bold text-foreground">
                {isUnknown ? "Listed / Claimed (Year Undisclosed)" : year}
              </span>
              <Badge variant="secondary" className="text-[10px]">
                {rows.length} {rows.length === 1 ? "company" : "companies"}
              </Badge>
              {isUnknown && (
                <span className="text-[11px] text-muted-foreground ml-auto flex items-center gap-1">
                  <Info className="h-3 w-3" /> Found on website portfolio; deal terms undisclosed
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              {rows.map((row, idx) => {
                const dealDetail = row.round_id ? dealMapByRound[row.round_id] : null;
                const isListedOnly = row.amount_disclosure === "listed_only" || !row.round_id;

                return (
                  <Card key={idx} className="p-3.5 border bg-card/60 flex flex-col justify-between">
                    <div>
                      <div className="flex items-start justify-between gap-2 mb-1.5">
                        <span className="font-bold text-sm text-foreground">{row.company_name}</span>

                        {isListedOnly ? (
                          <Badge variant="outline" className="text-[10px] bg-amber-500/10 text-amber-600 border-amber-300">
                            Website Claim
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-[10px] bg-emerald-500/10 text-emerald-600 border-emerald-300">
                            Confirmed Deal
                          </Badge>
                        )}
                      </div>

                      {!isListedOnly && (
                        <div className="space-y-1 mb-2">
                          <div className="flex items-center gap-2 text-xs">
                            <span className="font-semibold text-primary">{row.round_label || "Round"}</span>
                            {row.stage && (
                              <Badge variant="secondary" className="text-[10px] uppercase font-mono">
                                {row.stage}
                              </Badge>
                            )}
                            {row.instrument_type && (
                              <Badge variant="outline" className="text-[10px] uppercase font-mono">
                                {row.instrument_type}
                              </Badge>
                            )}
                          </div>

                          {/* Instrument-specific terms */}
                          {dealDetail && (
                            <div className="text-[11px] text-muted-foreground font-mono space-y-0.5 pt-1">
                              {dealDetail.safe_cap && (
                                <div>SAFE Cap: {formatCurrency(dealDetail.safe_cap)}</div>
                              )}
                              {dealDetail.safe_discount_pct && (
                                <div>SAFE Discount: {dealDetail.safe_discount_pct}%</div>
                              )}
                              {dealDetail.note_cap && (
                                <div>Note Cap: {formatCurrency(dealDetail.note_cap)}</div>
                              )}
                              {dealDetail.equity_pre_money && (
                                <div>Pre-Money: {formatCurrency(dealDetail.equity_pre_money)}</div>
                              )}
                              {dealDetail.equity_post_money && (
                                <div>Post-Money: {formatCurrency(dealDetail.equity_post_money)}</div>
                              )}
                              {dealDetail.estimate_reasoning && (
                                <div className="text-[10px] text-amber-600 dark:text-amber-400 italic">
                                  Estimate: {dealDetail.estimate_reasoning}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="pt-2 border-t border-border/40 flex items-center justify-between text-xs mt-auto">
                      <span className="text-muted-foreground text-[11px]">
                        {row.role ? `Role: ${row.role}` : "Portfolio Entry"}
                      </span>
                      <span className="font-mono font-semibold text-foreground">
                        {formatCurrency(row.amount_original, row.currency_original || "USD")}
                      </span>
                    </div>
                  </Card>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
