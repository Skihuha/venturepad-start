/**
 * Shows what an action uses (one deck review, one investor meeting…) and what's
 * left, next to the button that spends it. Nothing left → the buying window; no price
 * and no warning colour here, because the founder may not have seen a result yet.
 */
import { useState } from "react";
import { BuySheet } from "@/components/billing/BuySheet";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Coins } from "@/components/icons";
import { cn } from "@/lib/utils";
import { FEATURE_UNIT, GET_ACCESS, loadBilling, plural, UNIT_LABEL } from "@/lib/billing";

export default function CreditCostBadge({ feature, className }: { feature: string; className?: string }) {
  const { data } = useQuery({ queryKey: ["billing"], queryFn: loadBilling, staleTime: 30 * 1000, retry: false });
  const [buyOpen, setBuyOpen] = useState(false);
  const unit = FEATURE_UNIT[feature];
  const left = (unit && data?.left[unit]) ?? 0;
  const short = !!data && !!unit && left <= 0;
  if (!data || !unit) return null;

  return (
    <div className={cn("flex flex-wrap items-center justify-between gap-x-3 text-xs", className)}>
      <span className="flex items-center gap-1.5 text-muted-foreground">
        <Coins className="h-3.5 w-3.5 text-primary" />
        Uses <span className="font-semibold text-foreground">1 {UNIT_LABEL[unit].one}</span>
        <span className="text-muted-foreground">· {left > 0 ? `${plural(unit, left)} left` : "none left"}</span>
      </span>
      {short && (
        <span className="flex items-center gap-3">
          <button type="button" onClick={() => setBuyOpen(true)} data-testid="paywall-try-day"
            className="flex items-center gap-1 min-h-[40px] font-semibold text-brand-500 hover:text-brand-400">
            {GET_ACCESS} <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </span>
      )}
      <BuySheet open={buyOpen} onClose={() => setBuyOpen(false)} need={unit} />
    </div>
  );
}
