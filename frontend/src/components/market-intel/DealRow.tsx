import { useNavigate } from "react-router-dom";
import { Calendar, ExternalLink, ShieldCheck, BadgeCheck } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { investorHref, companyHref } from "@/lib/profile-links";

export interface MarketIntelDeal {
  id: string;
  company_id: string;
  company_name?: string;
  company_sectors?: string[];
  amount_usd: number | null;
  amount_display: string;
  stage: string | null;
  instrument: string;
  date_announced: string | null;
  investor_names: string[];
  source_url?: string;
  source_count?: number;
  is_self_reported?: boolean;
  submission_status?: string;
}

const INSTRUMENT_COLORS: Record<string, string> = {
  SAFE: "bg-violet-500/10 text-violet-600",
  "Convertible Note": "bg-blue-500/10 text-blue-600",
  "Priced Equity": "bg-emerald-500/10 text-emerald-600",
  "Venture Debt": "bg-brand-500/10 text-brand-600",
  Grant: "bg-teal-500/10 text-teal-600",
  Undisclosed: "bg-secondary text-muted-foreground",
};

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function DealRow({ deal }: { deal: MarketIntelDeal }) {
  const navigate = useNavigate();

  return (
    <Card
      className="p-4 flex flex-col md:flex-row md:items-center gap-3 md:gap-6 hover:border-primary/50 transition-all cursor-pointer"
      onClick={() => navigate(companyHref(deal.company_id))}
    >
      <div className="flex-1 min-w-0">
        <p className="font-bold text-sm truncate">{deal.company_name || "Unknown Company"}</p>
        <div className="flex flex-wrap gap-1 mt-1">
          {(deal.company_sectors || []).slice(0, 3).map((s) => (
            <span key={s} className="bg-primary/10 text-primary px-1.5 py-0.5 rounded text-[10px]">{s}</span>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <span className="font-bold text-sm">{deal.amount_display}</span>
        {deal.stage && <Badge variant="outline" className="border-none bg-secondary text-secondary-foreground text-[10px] font-semibold">{deal.stage}</Badge>}
        <Badge variant="outline" className={`border-none text-[10px] font-semibold ${INSTRUMENT_COLORS[deal.instrument] || INSTRUMENT_COLORS.Undisclosed}`}>
          {deal.instrument}
        </Badge>
        {(deal.source_count || 1) > 1 && (
          <Badge variant="outline" title={`Reported by ${deal.source_count} independent sources`} className="border-none bg-emerald-500/10 text-emerald-600 text-[10px] font-semibold gap-1">
            <ShieldCheck className="h-3 w-3" /> {deal.source_count} sources
          </Badge>
        )}
        {deal.is_self_reported && (
          <Badge variant="outline" className="border-none bg-blue-500/10 text-blue-600 text-[10px] font-semibold">
            Self-reported
          </Badge>
        )}
        {deal.submission_status === "approved" && (
          <Badge variant="outline" title="An admin independently verified this round" className="border-none bg-violet-500/10 text-violet-600 text-[10px] font-semibold gap-1">
            <BadgeCheck className="h-3 w-3" /> Admin-verified
          </Badge>
        )}
      </div>

      <div className="flex items-center gap-1.5 text-xs text-muted-foreground shrink-0">
        <Calendar className="h-3.5 w-3.5" /> {formatDate(deal.date_announced)}
      </div>

      <div className="text-xs text-muted-foreground min-w-0 md:max-w-[220px] truncate">
        {(deal.investor_names || []).length > 0 ? deal.investor_names.join(", ") : "Undisclosed investors"}
      </div>

      {deal.source_url && (
        <a
          href={deal.source_url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="text-muted-foreground hover:text-primary transition-colors shrink-0"
        >
          <ExternalLink className="h-4 w-4" />
        </a>
      )}
    </Card>
  );
}
