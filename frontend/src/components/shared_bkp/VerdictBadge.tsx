import { CheckCircle, AlertCircle, XCircle, Clock } from "lucide-react";
import { cn } from "@/lib/utils";
import type { SlideVerdict } from "@/types/api";

const verdictConfig: Record<SlideVerdict, { label: string; className: string; icon: React.ElementType }> = {
  pass: { label: "Pass", className: "bg-status-pass-bg text-status-pass", icon: CheckCircle },
  concern: { label: "Concern", className: "bg-status-concern-bg text-status-concern", icon: AlertCircle },
  fail: { label: "Fail", className: "bg-status-fail-bg text-status-fail", icon: XCircle },
  pending: { label: "Pending", className: "bg-muted text-muted-foreground", icon: Clock },
};

export function VerdictBadge({ verdict }: { verdict: SlideVerdict }) {
  const config = verdictConfig[verdict];
  const Icon = config.icon;

  return (
    <span className={cn("inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium", config.className)}>
      <Icon className="h-3.5 w-3.5" />
      {config.label}
    </span>
  );
}
