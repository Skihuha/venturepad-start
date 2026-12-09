/**
 * Shows what an action uses (one deck review, one investor meeting…) and what's
 * left, next to the button that spends it. No package → a link to get one.
 */
import { useEffect, useState } from "react";
import { BuySheet } from "@/components/billing/BuySheet";
import { useQuery } from "@tanstack/react-query";
import { trackEvent } from "@/lib/funnel";
import { Link } from "react-router-dom";
import { AlertTriangle, Coins } from "@/components/icons";
import { cn } from "@/lib/utils";
import { FEATURE_UNIT, GET_ACCESS, loadBilling, plural, UNIT_LABEL } from "@/lib/billing";

export default function CreditCostBadge({ feature, className }: { feature: string; className?: string }) {
  const { data } = useQuery({ queryKey: ["billing"], queryFn: loadBilling, staleTime: 30 * 1000, retry: false });
  const [buyOpen, setBuyOpen] = useState(false);
  const unit = FEATURE_UNIT[feature];
  const left = (unit && data?.left[unit]) ?? 0;
  const short = !!data && !!unit && left <= 0 && data.credits <= 0;
  useEffect(() => { if (short) trackEvent("paywall_seen", { feature }); }, [short, feature]);
  if (!data || !unit) return null;

  return (
    <div className={cn("flex items-center justify-between text-xs", className)}>
      <span className="flex items-center gap-1.5 text-muted-foreground">
        <Coins className="h-3.5 w-3.5 text-primary" />
        Uses <span className="font-bold text-foreground">1 {UNIT_LABEL[unit].one}</span>
        <span className="text-muted-foreground/70">· {left > 0 ? `${plural(unit, left)} left` : data.credits > 0 ? `${data.credits} old credits left` : "none left"}</span>
      </span>
      {short && (
        <span className="flex items-center gap-3">
          <button type="button" onClick={() => setBuyOpen(true)} data-testid="paywall-try-day"
            className="flex items-center gap-1 min-h-[40px] font-semibold text-brand-500 hover:text-brand-400">
            <AlertTriangle className="h-3.5 w-3.5" /> {GET_ACCESS}
          </button>
          <Link to="/credits" className="hidden sm:inline min-h-[40px] leading-[40px] text-muted-foreground hover:text-foreground">All packages</Link>
        </span>
      )}
      <BuySheet open={buyOpen} onClose={() => setBuyOpen(false)} preferProduct="day" />
    </div>
  );
}
