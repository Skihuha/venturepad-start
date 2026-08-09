import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

function daysUntil(deadline: string): number {
  const ms = new Date(deadline).getTime() - Date.now();
  return Math.ceil(ms / (1000 * 60 * 60 * 24));
}

function formatCountdown(days: number): string {
  if (days < 0) return "Closed";
  if (days === 0) return "Closes today";
  if (days < 30) return `${days} day${days === 1 ? "" : "s"} left`;
  if (days < 365) return `~${Math.round(days / 30)} month${Math.round(days / 30) === 1 ? "" : "s"} left`;
  return `~${Math.round(days / 365)} year${Math.round(days / 365) === 1 ? "" : "s"} left`;
}

export function CountdownBadge({ deadline }: { deadline: string }) {
  const days = daysUntil(deadline);
  const urgent = days >= 0 && days <= 14;

  return (
    <Badge
      variant="outline"
      className={cn(
        "border-none font-bold text-[10px] py-1",
        days < 0 ? "bg-secondary text-muted-foreground" : urgent ? "bg-red-500/10 text-red-600" : "bg-emerald-500/10 text-emerald-600"
      )}
    >
      {formatCountdown(days)}
    </Badge>
  );
}
