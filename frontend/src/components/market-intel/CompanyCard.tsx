import { useNavigate } from "react-router-dom";
import { Building2, Globe, MapPin, TrendingUp, ShieldCheck } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { investorHref, companyHref } from "@/lib/profile-links";

export interface MarketIntelCompany {
  id: string;
  name: string;
  description: string;
  website: string;
  sectors: string[];
  operating_countries: string[];
  business_model: string | null;
  latest_stage: string | null;
  total_funding_usd: number;
  status: string;
  overlap_pct: number;
  regulator_licensed?: boolean;
  regulator_country?: string | null;
}

function overlapBadgeClass(pct: number) {
  if (pct >= 60) return "bg-emerald-500/10 text-emerald-600";
  if (pct >= 30) return "bg-brand-500/10 text-brand-600";
  return "bg-secondary text-muted-foreground";
}

function formatFunding(amount: number): string {
  if (!amount) return "Undisclosed";
  if (amount >= 1_000_000) return `$${(amount / 1_000_000).toFixed(1)}M`;
  if (amount >= 1_000) return `$${(amount / 1_000).toFixed(0)}K`;
  return `$${amount}`;
}

export function CompanyCard({ company }: { company: MarketIntelCompany }) {
  const navigate = useNavigate();

  return (
    <Card
      className="p-6 flex flex-col h-full hover:shadow-none transition-all border-border hover:border-primary/50 cursor-pointer group"
      onClick={() => navigate(companyHref(company.id))}
    >
      <div className="flex items-center justify-between mb-4">
        <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-secondary text-secondary-foreground">
          {company.status === "operating" ? "Active" : company.status}
        </span>
        <div className="flex items-center gap-1.5">
          {company.regulator_licensed && (
            <Badge
              variant="outline"
              title={company.regulator_country ? `Confirmed on ${company.regulator_country}'s regulator registry` : "Confirmed on a regulator registry"}
              className="border-none bg-emerald-500/10 text-emerald-600 text-[10px] font-bold py-1 gap-1"
            >
              <ShieldCheck className="h-3 w-3" /> Regulator-licensed
            </Badge>
          )}
          {company.overlap_pct > 0 && (
            <Badge variant="outline" className={cn("border-none font-bold text-[10px] py-1", overlapBadgeClass(company.overlap_pct))}>
              {company.overlap_pct}% Overlap
            </Badge>
          )}
        </div>
      </div>

      <h3 className="font-sans font-bold text-xl mb-0.5 leading-tight group-hover:text-primary transition-colors">{company.name}</h3>
      {company.latest_stage && <p className="text-sm text-muted-foreground font-medium mb-3">{company.latest_stage}</p>}

      <p className="text-sm line-clamp-3 mb-5 text-zinc-600 dark:text-zinc-400 flex-1">{company.description}</p>

      <div className="grid grid-cols-2 gap-y-4 gap-x-3 text-sm mb-2 pb-5 border-b border-border/50">
        <div className="col-span-2">
          <span className="flex items-center gap-1 text-muted-foreground text-xs uppercase tracking-wider mb-1">
            <Building2 className="h-3 w-3" /> Sectors
          </span>
          <div className="flex flex-wrap gap-1">
            {(company.sectors || []).map((s) => (
              <span key={s} className="bg-primary/10 text-primary px-1.5 py-0.5 rounded text-xs">{s}</span>
            ))}
          </div>
        </div>
        <div>
          <span className="flex items-center gap-1 text-muted-foreground text-xs uppercase tracking-wider mb-1">
            <MapPin className="h-3 w-3" /> HQ
          </span>
          <span className="font-semibold text-xs leading-snug">{(company.operating_countries || [])[0] || "—"}</span>
        </div>
        <div>
          <span className="flex items-center gap-1 text-muted-foreground text-xs uppercase tracking-wider mb-1">
            <TrendingUp className="h-3 w-3" /> Total Raised
          </span>
          <span className="font-semibold text-xs leading-snug">{formatFunding(company.total_funding_usd)}</span>
        </div>
      </div>

      {company.website && (
        <a
          href={company.website}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="flex items-center gap-1 text-xs text-muted-foreground hover:text-primary transition-colors mt-3"
        >
          <Globe className="h-4 w-4" /><span>Website</span>
        </a>
      )}
    </Card>
  );
}
