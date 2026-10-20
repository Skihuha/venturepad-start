/**
 * Shows the credit cost of an action before the user commits to it, plus
 * their current balance. Previously this cost only existed on the separate
 * /credits page and in chatbot copy -- nowhere near the button that spends it.
 */
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Zap, AlertTriangle } from "lucide-react";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/lib/utils";

interface BalanceResponse {
  balance: number;
  feature_costs: Record<string, number>;
}

export default function CreditCostBadge({ feature, className }: { feature: string; className?: string }) {
  const { data } = useQuery({
    queryKey: ["creditsBalance"],
    queryFn: () => apiClient.get<BalanceResponse>("/credits/balance"),
    staleTime: 30 * 1000,
    retry: false,
  });

  if (!data) return null;

  const cost = data.feature_costs?.[feature];
  if (cost === undefined) return null;

  const short = data.balance < cost;

  return (
    <div className={cn("flex items-center justify-between text-xs", className)}>
      <span className="flex items-center gap-1.5 text-muted-foreground">
        <Zap className="h-3.5 w-3.5 text-primary" />
        This costs <span className="font-bold text-foreground">{cost} credits</span>
        <span className="text-muted-foreground/70">· you have {data.balance}</span>
      </span>
      {short && (
        <Link to="/credits" className="flex items-center gap-1 font-semibold text-brand-500 hover:text-brand-400">
          <AlertTriangle className="h-3.5 w-3.5" /> Top up
        </Link>
      )}
    </div>
  );
}
