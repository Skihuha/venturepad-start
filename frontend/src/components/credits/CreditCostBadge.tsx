/**
 * Shows what an action uses (one deck review, one investor meeting…) and what's
 * left, next to the button that spends it. No package → a link to get one.
 */
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { AlertTriangle, Coins } from "@/components/icons";
import { cn } from "@/lib/utils";
import { FEATURE_UNIT, GET_ACCESS, loadBilling, plural, UNIT_LABEL } from "@/lib/billing";

export default function CreditCostBadge({ feature, className }: { feature: string; className?: string }) {
  const { data } = useQuery({ queryKey: ["billing"], queryFn: loadBilling, staleTime: 30 * 1000, retry: false });
  const unit = FEATURE_UNIT[feature];
  if (!data || !unit) return null;
  const left = data.left[unit] ?? 0;
  const short = left <= 0 && data.credits <= 0;

  return (
    <div className={cn("flex items-center justify-between text-xs", className)}>
      <span className="flex items-center gap-1.5 text-muted-foreground">
        <Coins className="h-3.5 w-3.5 text-primary" />
        Uses <span className="font-bold text-foreground">1 {UNIT_LABEL[unit].one}</span>
        <span className="text-muted-foreground/70">· {left > 0 ? `${plural(unit, left)} left` : data.credits > 0 ? `${data.credits} old credits left` : "none left"}</span>
      </span>
      {short && (
        <Link to="/credits" className="flex items-center gap-1 min-h-[40px] sm:min-h-0 font-semibold text-brand-500 hover:text-brand-400">
          <AlertTriangle className="h-3.5 w-3.5" /> {GET_ACCESS}
        </Link>
      )}
    </div>
  );
}
