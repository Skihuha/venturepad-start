import { useState } from "react";
import {
  Building2, Globe, Linkedin, Mail, MapPin, DollarSign, Target,
  Users, CheckCircle, Gem, ExternalLink, Plus, AlertTriangle, Sparkles, Loader2,
  ArrowRight, Flag,
} from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { apiClient } from "@/lib/api-client";
import { toast } from "sonner";
import { CountdownBadge } from "@/components/market-intel/CountdownBadge";

interface PortfolioCompany { name: string; sector?: string; exit?: boolean; }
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
  const hasPortfolio = (inv.portfolio_companies || []).length > 0;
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
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <Badge variant="outline" className="border-none bg-secondary text-secondary-foreground text-[10px] font-semibold">
              {CATEGORY_LABELS[inv.category] ?? inv.category}
            </Badge>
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
            {inv.is_ai_generated && (
              <Badge variant="outline" className="border-none bg-brand-500/10 text-brand-600 text-[10px] font-bold gap-1">
                <AlertTriangle className="h-3 w-3" /> AI-suggested — verify before applying
              </Badge>
            )}
          </div>
          <DialogTitle className="text-xl">{inv.name}</DialogTitle>
          <p className="text-sm text-muted-foreground font-medium">{inv.organization}</p>
        </DialogHeader>

        {inv.is_ai_generated && (
          <div className="flex items-start gap-2 rounded-[8px] border border-brand-500/20 bg-brand-500/5 px-3 py-2.5 text-xs text-brand-700 dark:text-brand-400">
            <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
            <span>This listing was suggested by AI, not scraped from a verified source. Confirm details on the official site before applying.</span>
          </div>
        )}

        {inv.deadline && (
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground font-semibold">Application deadline:</span>
            <CountdownBadge deadline={inv.deadline} />
          </div>
        )}

        <Tabs defaultValue="description">
          <TabsList className="h-10 w-full px-1 bg-muted/60 overflow-x-auto justify-start sm:justify-center mobile-scroll-x touch-pan-x scrollbar-none flex">
            <TabsTrigger value="description" className="text-xs px-3 sm:px-4 font-bold shrink-0 sm:flex-1">Description</TabsTrigger>
            <TabsTrigger value="fund-size" className="text-xs px-3 sm:px-4 font-bold shrink-0 sm:flex-1">Fund Size</TabsTrigger>
            <TabsTrigger value="portfolio" className="text-xs px-3 sm:px-4 font-bold shrink-0 sm:flex-1">Portfolio</TabsTrigger>
            <TabsTrigger value="eligibility" className="text-xs px-3 sm:px-4 font-bold shrink-0 sm:flex-1">Eligibility</TabsTrigger>
          </TabsList>

          {/* ── Description ──────────────────────────────────────────────── */}
          <TabsContent value="description" className="mt-4 space-y-4">
            <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              {inv.description || "No description available."}
            </p>
            {(inv.contact_name || inv.contact_email || inv.website || inv.linkedin_url) && (
              <div className="rounded-[8px] border p-4 space-y-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">Contact</p>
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

          {/* ── Portfolio ─────────────────────────────────────────────────── */}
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

          {/* ── Eligibility ───────────────────────────────────────────────── */}
          <TabsContent value="eligibility" className="mt-4 space-y-4">
            {inv.eligibility_criteria ? (
              <div className="rounded-[8px] border p-4">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-2">As stated by this program</p>
                <p className="text-sm leading-relaxed whitespace-pre-line">{inv.eligibility_criteria}</p>
              </div>
            ) : (
              <div className="flex items-start gap-2 rounded-[8px] border border-dashed p-4 text-sm text-muted-foreground">
                <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-brand-500" />
                <span>Exact eligibility criteria haven't been verified for this listing yet. The tags below are our own sector/geography/stage matching, not the program's literal requirements — use "Get Exact Details" below to try to fetch the real criteria.</span>
              </div>
            )}
            <div>
              <span className="flex items-center gap-1 text-muted-foreground text-xs uppercase tracking-wider mb-2">
                <Building2 className="h-3.5 w-3.5" /> Sectors Considered
              </span>
              <div className="flex flex-wrap gap-1.5">
                {(inv.sector_focus_json || []).length > 0 ? (
                  inv.sector_focus_json.map((s) => (
                    <span key={s} className="bg-primary/10 text-primary px-2 py-1 rounded text-xs font-medium">{s}</span>
                  ))
                ) : (
                  <span className="text-sm text-muted-foreground">Not specified</span>
                )}
              </div>
            </div>
            <div>
              <span className="flex items-center gap-1 text-muted-foreground text-xs uppercase tracking-wider mb-2">
                <MapPin className="h-3.5 w-3.5" /> Geographies
              </span>
              <div className="flex flex-wrap gap-1.5">
                {(inv.geography_focus || []).length > 0 ? (
                  inv.geography_focus.map((g) => (
                    <span key={g} className="bg-secondary text-secondary-foreground px-2 py-1 rounded text-xs font-medium">{g}</span>
                  ))
                ) : (
                  <span className="text-sm text-muted-foreground">Not specified</span>
                )}
              </div>
            </div>
            <div>
              <span className="flex items-center gap-1 text-muted-foreground text-xs uppercase tracking-wider mb-2">
                <Users className="h-3.5 w-3.5" /> Founder Type
              </span>
              <div className="flex flex-wrap gap-1.5">
                {(inv.founder_type_focus || []).length > 0 ? (
                  inv.founder_type_focus.map((f) => (
                    <span key={f} className="bg-secondary text-secondary-foreground px-2 py-1 rounded text-xs font-medium capitalize">{f.replace("_", " ")}</span>
                  ))
                ) : (
                  <span className="text-sm text-muted-foreground">Not specified</span>
                )}
              </div>
            </div>
          </TabsContent>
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
