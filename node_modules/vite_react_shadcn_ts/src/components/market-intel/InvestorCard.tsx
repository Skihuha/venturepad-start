import { useState } from "react";
import {
  Building2, ExternalLink, CheckCircle, Globe, Linkedin,
  Star, MapPin, DollarSign, Target, Gem, ChevronDown, ChevronUp, Plus,
  AlertTriangle, RefreshCw, FileText, HeartHandshake,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { CountdownBadge } from "@/components/market-intel/CountdownBadge";

// Shared between the Market Intelligence page's Investor Finder tab and the
// Opportunities page's Accelerators/Open Investor Calls tabs — both browse the
// same InvestorListing data, just through different lenses (research vs. what's
// open to apply to right now).

export const CATEGORIES = [
  { value: "all", label: "All" },
  { value: "vcs", label: "VCs" },
  { value: "accelerators", label: "Accelerators" },
  { value: "angels", label: "Angels" },
  { value: "grants", label: "Grants & Impact" },
];

export const CATEGORY_COLORS: Record<string, string> = {
  vcs: "bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300",
  accelerators: "bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300",
  angels: "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300",
  grants: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
};

export const CATEGORY_LABELS: Record<string, string> = {
  vcs: "VC", accelerators: "Accelerator", angels: "Angel", grants: "Grant / Impact",
};

export interface PortfolioCompany { name: string; sector?: string; exit?: boolean; }
export interface Investor {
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
  is_rolling?: boolean;
  is_impact?: boolean;
}

export function isBestMatch(inv: Investor, founderSector: string): boolean {
  if (!founderSector) return false;
  return inv.sector_focus_json.some(
    (s) => s.toLowerCase().includes(founderSector) || founderSector.includes(s.toLowerCase()) || s.toLowerCase() === "all sectors"
  );
}

export function overlapBadgeClass(pct: number) {
  if (pct >= 60) return "bg-emerald-500/10 text-emerald-600";
  if (pct >= 30) return "bg-amber-500/10 text-amber-600";
  return "bg-secondary text-muted-foreground";
}

export function InvestorCard({ inv, founderSector, addInvestorToCRM, onViewDetails }: { inv: Investor; founderSector: string; addInvestorToCRM: (inv: Investor) => void; onViewDetails: (inv: Investor) => void }) {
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
          {inv.is_impact && (
            <span className="flex items-center gap-1 text-xs font-semibold text-rose-600 bg-rose-50 px-2 py-1 rounded-full dark:bg-rose-500/10 dark:text-rose-400">
              <HeartHandshake className="h-3 w-3" /> Impact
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
          {inv.application_url && (
            <a href={inv.application_url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="flex items-center gap-1 text-xs font-semibold text-primary hover:underline transition-colors">
              <FileText className="h-4 w-4" /><span>Apply</span>
            </a>
          )}
        </div>
      </div>

      {inv.deadline ? (
        <div className="mb-4">
          <CountdownBadge deadline={inv.deadline} />
        </div>
      ) : inv.is_rolling ? (
        <div className="mb-4">
          <span className="inline-flex items-center gap-1 text-[10px] font-bold py-1 px-2.5 rounded-full bg-blue-500/10 text-blue-600">
            <RefreshCw className="h-3 w-3" /> Rolling Basis — Always Open
          </span>
        </div>
      ) : null}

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
