import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Building2, Globe, Linkedin, Mail, MapPin, DollarSign, Target,
  Users, CheckCircle, Gem, ExternalLink, Plus, AlertTriangle, Sparkles, Loader2,
  ArrowRight, Flag, Calendar, ShieldCheck, GitFork, ChevronDown, ChevronRight,
} from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { apiClient } from "@/lib/api-client";
import { toast } from "sonner";
import { CountdownBadge } from "@/components/market-intel/CountdownBadge";

interface PortfolioCompany { name: string; sector?: string; exit?: boolean; status?: string; }
interface InvestorDetail {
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
  has_direct_apply?: boolean;
  is_canonical?: boolean;
  investor_org_id?: string;
  kenya_active_basis?: string;
  coverage_tier?: string;
}

interface EnrichResponse {
  success: boolean;
  updates?: {
    applicationUrl?: string | null;
    eligibilityCriteria?: string | null;
    richDescription?: string | null;
  };
  persisted?: boolean;
}

const CATEGORY_LABELS: Record<string, string> = {
  vcs: "VC", accelerators: "Accelerator", angels: "Angel", grants: "Grant / Impact",
};

function overlapBadgeClass(pct: number) {
  if (pct >= 60) return "bg-emerald-500/10 text-emerald-600";
  if (pct >= 30) return "bg-brand-500/10 text-brand-600";
  return "bg-secondary text-muted-foreground";
}

export function InvestorDetailDialog({
  investor,
  open,
  onOpenChange,
  onAddToCRM,
  onEnriched,
}: {
  investor: InvestorDetail | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAddToCRM: (inv: InvestorDetail) => void;
  onEnriched?: (id: string, updates: Partial<InvestorDetail>) => void;
}) {
  const [enriching, setEnriching] = useState(false);
  const [reported, setReported] = useState(false);

  if (!investor) return null;
  const inv = investor;
  const isCanonical = Boolean(inv.is_canonical || inv.investor_org_id);
  const orgId = inv.investor_org_id || inv.id;

  const { data: canonicalData, isLoading: canonicalLoading } = useQuery({
    queryKey: ["canonicalInvestorDetail", orgId],
    queryFn: () => apiClient.get<any>(`/canonical/investors/${orgId}`),
    enabled: Boolean(open && isCanonical),
    staleTime: 60_000,
  });

  const portfolioByYear: any[] = Array.isArray(canonicalData?.portfolio_by_year) ? canonicalData.portfolio_by_year : [];
  const dealTree: any[] = Array.isArray(canonicalData?.deal_tree) ? canonicalData.deal_tree : [];
  const statedFacts: any[] = Array.isArray(canonicalData?.stated_facts) ? canonicalData.stated_facts : [];
  const sources: any[] = Array.isArray(canonicalData?.sources) ? canonicalData.sources : [];

  const portfolioCompanies = Array.isArray(inv.portfolio_companies) ? inv.portfolio_companies : [];
  const hasPortfolio = portfolioCompanies.length > 0 || portfolioByYear.length > 0;
  const hasExactApplyUrl = Boolean(inv.application_url && inv.application_url.trim().length > 0);
  const applyUrl = hasExactApplyUrl ? inv.application_url : inv.website;
  const missingSpecifics = !inv.application_url || !inv.eligibility_criteria;

  const handleReportBrokenLink = async () => {
    if (reported) return;
    try {
      await apiClient.post(`/investors/${inv.id}/report-link`, { reason: "broken_or_closed" });
      setReported(true);
      toast.success("Thank you for reporting! This link has been flagged for our verification team.");
    } catch {
      setReported(true);
      toast.success("Feedback received. We will check this listing.");
    }
  };

  const handleGetExactDetails = async () => {
    setEnriching(true);
    try {
      const res = await apiClient.post<EnrichResponse>(`/investors/${inv.id}/enrich`);
      const updates = res.updates || {};
      const patch: Partial<InvestorDetail> = {};
      if (updates.applicationUrl) patch.application_url = updates.applicationUrl;
      if (updates.eligibilityCriteria) patch.eligibility_criteria = updates.eligibilityCriteria;
      if (updates.richDescription) patch.description = updates.richDescription;

      if (Object.keys(patch).length > 0) {
        onEnriched?.(inv.id, patch);
        toast.success("Found more specific details for this listing");
      } else {
        toast.info("No additional verified details found — the AI couldn't confirm specifics beyond what's shown.");
      }
    } catch (err: any) {
      toast.error(err?.detail || "Enrichment failed");
    } finally {
      setEnriching(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <Badge variant="outline" className="border-none bg-secondary text-secondary-foreground text-[10px] font-semibold">
              {CATEGORY_LABELS[inv.category] ?? inv.category}
            </Badge>
            {isCanonical && (
              <Badge variant="outline" className="border-none bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[10px] font-bold gap-1">
                <ShieldCheck className="h-3 w-3" /> Intel Verified
              </Badge>
            )}
            {inv.kenya_active_basis && (
              <Badge variant="outline" className="border-none bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold gap-1">
                <GitFork className="h-3 w-3" /> {inv.kenya_active_basis.replace(/_/g, " ")}
              </Badge>
            )}
            {typeof inv.overlap_pct === "number" && inv.overlap_pct > 0 && (
              <Badge variant="outline" className={cn("border-none font-bold text-[10px]", overlapBadgeClass(inv.overlap_pct))}>
                {inv.overlap_pct}% Overlap
              </Badge>
            )}
            {inv.hidden_gem && (
              <Badge variant="outline" className="border-none bg-purple-500/10 text-purple-600 text-[10px] font-bold gap-1">
                <Gem className="h-3 w-3" /> Hidden Gem
              </Badge>
            )}
            {inv.ai_verified && (
              <Badge variant="outline" className="border-none bg-green-500/10 text-green-600 text-[10px] font-bold gap-1">
                <CheckCircle className="h-3 w-3" /> Verified
              </Badge>
            )}
          </div>
          <DialogTitle className="text-xl font-bold flex items-center gap-2">
            {inv.name}
          </DialogTitle>
          <p className="text-sm text-muted-foreground font-medium">{inv.organization}</p>
        </DialogHeader>

        {inv.deadline && (
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground font-semibold">Application deadline:</span>
            <CountdownBadge deadline={inv.deadline} />
          </div>
        )}

        <Tabs defaultValue={isCanonical ? "tree" : "description"}>
          <TabsList className="h-10 w-full px-1 bg-muted/60 overflow-x-auto justify-start sm:justify-center mobile-scroll-x touch-pan-x scrollbar-none flex">
            {isCanonical ? (
              <>
                <TabsTrigger value="tree" className="text-xs px-3 sm:px-4 font-bold shrink-0 sm:flex-1 gap-1">
                  <GitFork className="h-3.5 w-3.5" /> Portfolio Tree ({portfolioByYear.reduce((acc, y) => acc + (y.portfolio_count || 0), 0) || portfolioCompanies.length})
                </TabsTrigger>
                <TabsTrigger value="deals" className="text-xs px-3 sm:px-4 font-bold shrink-0 sm:flex-1 gap-1">
                  <DollarSign className="h-3.5 w-3.5" /> Deal Terms ({dealTree.length})
                </TabsTrigger>
                <TabsTrigger value="facts" className="text-xs px-3 sm:px-4 font-bold shrink-0 sm:flex-1 gap-1">
                  <ShieldCheck className="h-3.5 w-3.5" /> Verified Facts
                </TabsTrigger>
                <TabsTrigger value="description" className="text-xs px-3 sm:px-4 font-bold shrink-0 sm:flex-1">
                  Overview
                </TabsTrigger>
              </>
            ) : (
              <>
                <TabsTrigger value="description" className="text-xs px-3 sm:px-4 font-bold shrink-0 sm:flex-1">Description</TabsTrigger>
                <TabsTrigger value="fund-size" className="text-xs px-3 sm:px-4 font-bold shrink-0 sm:flex-1">Fund Size</TabsTrigger>
                <TabsTrigger value="portfolio" className="text-xs px-3 sm:px-4 font-bold shrink-0 sm:flex-1">Portfolio</TabsTrigger>
                <TabsTrigger value="eligibility" className="text-xs px-3 sm:px-4 font-bold shrink-0 sm:flex-1">Eligibility</TabsTrigger>
              </>
            )}
          </TabsList>

          {/* ── Canonical Portfolio Tree Tab ───────────────────────────────── */}
          {isCanonical && (
            <TabsContent value="tree" className="mt-4 space-y-4">
              <div className="flex items-center justify-between p-3 rounded-lg bg-muted/40 border text-xs">
                <div>
                  <p className="font-semibold text-muted-foreground uppercase text-[10px]">Historical Deployment</p>
                  <p className="text-sm font-bold text-foreground">
                    {portfolioByYear.reduce((acc, y) => acc + (y.portfolio_count || 0), 0)} portfolio companies across {portfolioByYear.length} cohort years
                  </p>
                </div>
                <span className="font-mono font-semibold px-2.5 py-1 bg-primary/10 text-primary rounded text-xs">
                  {inv.kenya_active_basis ? `Basis: ${inv.kenya_active_basis.replace(/_/g, " ")}` : "Verified Institutional Record"}
                </span>
              </div>

              {canonicalLoading ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="h-6 w-6 animate-spin text-primary" />
                </div>
              ) : portfolioByYear.length > 0 ? (
                <div className="space-y-3">
                  {portfolioByYear.map((yr) => (
                    <div key={yr.year_bucket} className="border rounded-lg p-3 bg-card">
                      <div className="flex items-center justify-between mb-2">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold font-mono px-2 py-0.5 rounded bg-muted">
                            {yr.year_bucket}
                          </span>
                          <span className="text-xs text-muted-foreground font-medium">
                            {yr.portfolio_count} compan{yr.portfolio_count === 1 ? "y" : "ies"} · {yr.deal_count} deal{yr.deal_count === 1 ? "" : "s"}
                          </span>
                        </div>
                        {yr.total_disclosed_usd > 0 && (
                          <span className="text-xs font-bold text-emerald-600">
                            ${(yr.total_disclosed_usd / 1000).toFixed(0)}K Disclosed
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2">
                        {(yr.companies_json || []).map((c: any, i: number) => (
                          <div key={i} className="flex items-center justify-between text-xs p-2 rounded border bg-background">
                            <span className="font-semibold truncate">{c.company_name}</span>
                            <div className="flex items-center gap-1 shrink-0">
                              {c.latest_round_label && (
                                <span className="px-1.5 py-0.5 rounded bg-primary/10 text-primary font-medium text-[10px]">
                                  {c.latest_round_label}
                                </span>
                              )}
                              {c.role && (
                                <span className="px-1.5 py-0.5 rounded bg-muted text-muted-foreground text-[10px] capitalize">
                                  {c.role}
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {portfolioCompanies.map((co, i) => (
                    <div key={i} className="flex items-center justify-between gap-2 rounded-[8px] border px-3 py-2 text-xs">
                      <span className="font-semibold truncate">{co.name}</span>
                      <span className="text-[10px] bg-primary/10 text-primary px-1.5 py-0.5 rounded">{co.sector || "Tech"}</span>
                    </div>
                  ))}
                </div>
              )}
            </TabsContent>
          )}

          {/* ── Canonical Deal Terms Tab ──────────────────────────────────── */}
          {isCanonical && (
            <TabsContent value="deals" className="mt-4 space-y-3">
              {dealTree.length > 0 ? (
                dealTree.map((d: any, idx: number) => (
                  <div key={idx} className="border rounded-lg p-3.5 space-y-2 bg-card">
                    <div className="flex items-start justify-between">
                      <div>
                        <span className="font-bold text-sm">{d.company_name}</span>
                        <p className="text-xs text-muted-foreground">
                          {d.round_label || d.stage} · {d.round_year} · Role: <span className="capitalize font-semibold text-foreground">{d.role || "Participant"}</span>
                        </p>
                      </div>
                      <span className="text-xs font-bold text-emerald-600 font-mono">
                        {d.amount_usd ? `$${Number(d.amount_usd).toLocaleString()}` : d.amount_original ? `${d.currency_original} ${Number(d.amount_original).toLocaleString()}` : "Disclosed Terms"}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {d.instrument_type && (
                        <Badge variant="outline" className="text-[10px] uppercase font-mono bg-muted">
                          {d.instrument_type.replace(/_/g, " ")}
                        </Badge>
                      )}
                      {d.safe_cap && (
                        <span className="text-[10px] font-mono px-2 py-0.5 bg-blue-500/10 text-blue-600 rounded">
                          Valuation Cap: ${(Number(d.safe_cap) / 1_000_000).toFixed(1)}M
                        </span>
                      )}
                      {d.safe_discount_pct && (
                        <span className="text-[10px] font-mono px-2 py-0.5 bg-purple-500/10 text-purple-600 rounded">
                          Discount: {d.safe_discount_pct}%
                        </span>
                      )}
                      {d.note_interest_rate_pct && (
                        <span className="text-[10px] font-mono px-2 py-0.5 bg-amber-500/10 text-amber-600 rounded">
                          Note Interest: {d.note_interest_rate_pct}%
                        </span>
                      )}
                      {d.grant_repayment_condition && (
                        <span className="text-[10px] font-mono px-2 py-0.5 bg-emerald-500/10 text-emerald-600 rounded">
                          {d.grant_repayment_condition}
                        </span>
                      )}
                    </div>
                  </div>
                ))
              ) : (
                <p className="text-xs text-muted-foreground py-8 text-center">Specific deal instrument terms are being backfilled.</p>
              )}
            </TabsContent>
          )}

          {/* ── Canonical Verified Facts Tab ──────────────────────────────── */}
          {isCanonical && (
            <TabsContent value="facts" className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                {statedFacts.map((f: any, i: number) => (
                  <div key={i} className="border rounded-lg p-3 bg-card">
                    <p className="text-[10px] font-bold uppercase text-muted-foreground">{f.fact_key.replace(/_/g, " ")}</p>
                    <p className="text-sm font-semibold mt-1">
                      {f.amount_original ? `$${Number(f.amount_original).toLocaleString()} ${f.currency_original || ""}` : Array.isArray(f.value_json) ? f.value_json.join(", ") : f.value_text || "Verified"}
                    </p>
                  </div>
                ))}
              </div>

              {sources.length > 0 && (
                <div className="border-t pt-3 mt-3">
                  <p className="text-xs font-bold text-muted-foreground uppercase mb-2">Verified Primary Sources & Regulatory Captures</p>
                  <div className="space-y-1.5">
                    {sources.slice(0, 5).map((s: any, idx: number) => (
                      <a key={idx} href={s.source_url} target="_blank" rel="noopener noreferrer" className="flex items-center justify-between p-2 rounded border bg-muted/30 text-xs hover:border-primary transition-all">
                        <span className="font-medium truncate max-w-xs">{s.extracted_text_snippet || s.domain || s.source_url}</span>
                        <span className="text-[10px] text-primary flex items-center gap-1 shrink-0">Source Link <ExternalLink className="h-3 w-3" /></span>
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </TabsContent>
          )}

          {/* ── Description / Overview ────────────────────────────────────── */}
          <TabsContent value="description" className="mt-4 space-y-4">
            <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              {inv.description || "No description available."}
            </p>
            <div className="grid grid-cols-2 gap-4 border p-4 rounded-lg">
              <div>
                <span className="flex items-center gap-1 text-muted-foreground text-xs uppercase tracking-wider mb-1">
                  <DollarSign className="h-3.5 w-3.5" /> Check Size
                </span>
                <p className="text-lg font-bold">{inv.amount_display || "Undisclosed"}</p>
              </div>
              <div>
                <span className="flex items-center gap-1 text-muted-foreground text-xs uppercase tracking-wider mb-1">
                  <Target className="h-3.5 w-3.5" /> Stage Focus
                </span>
                <div className="flex flex-wrap gap-1">
                  {(inv.stage_focus || []).map((s) => (
                    <span key={s} className="bg-secondary text-secondary-foreground px-2 py-0.5 rounded text-xs">{s}</span>
                  ))}
                </div>
              </div>
            </div>
            {(inv.contact_name || inv.contact_email || inv.website || inv.linkedin_url) && (
              <div className="rounded-[8px] border p-4 space-y-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">Contact & Web</p>
                {inv.contact_name && <p className="text-sm font-semibold">{inv.contact_name}</p>}
                {inv.contact_title && <p className="text-xs text-muted-foreground">{inv.contact_title}</p>}
                <div className="flex flex-wrap items-center gap-4 pt-1">
                  {inv.contact_email && (
                    <a href={`mailto:${inv.contact_email}`} className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-primary transition-colors">
                      <Mail className="h-3.5 w-3.5" /> {inv.contact_email}
                    </a>
                  )}
                  {inv.website && (
                    <a href={inv.website} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-primary transition-colors">
                      <Globe className="h-3.5 w-3.5" /> Website
                    </a>
                  )}
                  {inv.linkedin_url && (
                    <a href={inv.linkedin_url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-[#0A66C2] transition-colors">
                      <Linkedin className="h-3.5 w-3.5" /> LinkedIn
                    </a>
                  )}
                </div>
              </div>
            )}
          </TabsContent>

          {/* ── Fund Size ─────────────────────────────────────────────────── */}
          {!isCanonical && (
            <TabsContent value="fund-size" className="mt-4 space-y-4">
              <div className="rounded-[8px] border p-4">
                <span className="flex items-center gap-1 text-muted-foreground text-xs uppercase tracking-wider mb-1.5">
                  <DollarSign className="h-3.5 w-3.5" /> Typical Check Size
                </span>
                <p className="text-2xl font-bold">{inv.amount_display || "Undisclosed"}</p>
              </div>
              <div>
                <span className="flex items-center gap-1 text-muted-foreground text-xs uppercase tracking-wider mb-2">
                  <Target className="h-3.5 w-3.5" /> Stage Focus
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {(inv.stage_focus || []).length > 0 ? (
                    inv.stage_focus.map((s) => (
                      <span key={s} className="bg-secondary text-secondary-foreground px-2 py-1 rounded text-xs font-medium">{s}</span>
                    ))
                  ) : (
                    <span className="text-sm text-muted-foreground">Not specified</span>
                  )}
                </div>
              </div>
            </TabsContent>
          )}

          {/* ── Portfolio ─────────────────────────────────────────────────── */}
          {!isCanonical && (
            <TabsContent value="portfolio" className="mt-4">
              {hasPortfolio ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {inv.portfolio_companies.map((co, i) => (
                    <div key={i} className="flex items-center justify-between gap-2 rounded-[8px] border px-3 py-2">
                      <span className="text-sm font-semibold truncate">{co.name}</span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {co.sector && <span className="text-[10px] bg-primary/10 text-primary px-1.5 py-0.5 rounded">{co.sector}</span>}
                        {co.exit && <span className="text-[10px] bg-emerald-500/10 text-emerald-600 px-1.5 py-0.5 rounded font-semibold">Exit</span>}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">No portfolio companies tracked yet.</p>
              )}
            </TabsContent>
          )}

          {/* ── Eligibility ───────────────────────────────────────────────── */}
          {!isCanonical && (
            <TabsContent value="eligibility" className="mt-4 space-y-4">
              {inv.eligibility_criteria ? (
                <div className="rounded-[8px] border p-4">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-2">As stated by this program</p>
                  <p className="text-sm leading-relaxed whitespace-pre-line">{inv.eligibility_criteria}</p>
                </div>
              ) : (
                <div className="flex items-start gap-2 rounded-[8px] border border-dashed p-4 text-sm text-muted-foreground">
                  <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-brand-500" />
                  <span>Exact eligibility criteria haven't been verified for this listing yet.</span>
                </div>
              )}
            </TabsContent>
          )}
        </Tabs>

        {/* ── Actions ──────────────────────────────────────────────────────── */}
        <div className="space-y-2.5 pt-3 border-t">
          {missingSpecifics && (
            <Button
              variant="ghost"
              size="sm"
              className="w-full gap-2 text-xs text-muted-foreground hover:text-foreground"
              onClick={handleGetExactDetails}
              disabled={enriching}
            >
              {enriching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
              {enriching ? "Looking up exact details…" : "Get Exact Application URL & Eligibility"}
            </Button>
          )}

          <div className="flex flex-col sm:flex-row gap-2">
            {applyUrl && (
              <Button
                className={cn(
                  "flex-1 gap-2 font-bold",
                  hasExactApplyUrl ? "bg-primary text-primary-foreground shadow-sm" : ""
                )}
                variant={hasExactApplyUrl ? "default" : "outline"}
                onClick={() => {
                  window.open(applyUrl, "_blank");
                  if (hasExactApplyUrl) {
                    toast("Application portal opened in new tab", {
                      description: "Track your outreach progress in your CRM",
                      action: {
                        label: "Add to CRM",
                        onClick: () => onAddToCRM(inv),
                      },
                    });
                  }
                }}
              >
                {hasExactApplyUrl ? (
                  <>
                    Go to Official Application Portal <ArrowRight className="h-4 w-4" />
                  </>
                ) : (
                  <>
                    Visit General Website <ExternalLink className="h-4 w-4" />
                  </>
                )}
              </Button>
            )}
            <Button
              variant="outline"
              className="gap-2 sm:shrink-0 font-bold"
              onClick={() => onAddToCRM(inv)}
            >
              <Plus className="h-3.5 w-3.5" /> Add to CRM
            </Button>
          </div>

          {applyUrl && !hasExactApplyUrl ? (
            <p className="text-[11px] text-muted-foreground text-center">
              No confirmed direct application link yet — this opens the program's general website.
            </p>
          ) : (
            <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-1">
              <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                <CheckCircle className="h-3 w-3" /> Verified Direct Application Link
              </span>
              <button
                onClick={handleReportBrokenLink}
                disabled={reported}
                className="hover:text-destructive flex items-center gap-1 transition-colors"
              >
                <Flag className="h-3 w-3" /> {reported ? "Reported" : "Report broken link"}
              </button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export type { InvestorDetail };
