import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

function daysUntil(deadline: string): number {
  const ms = new Date(deadline).getTime() - Date.now();
  return Math.ceil(ms / (1000 * 60 * 60 * 24));
}

function formatCountdown(days: number, mode: "deadline" | "event"): string {
  if (days < 0) return mode === "event" ? "Past" : "Closed";
  if (days === 0) return mode === "event" ? "Today" : "Closes today";
  if (days < 30) return `${days} day${days === 1 ? "" : "s"} ${mode === "event" ? "away" : "left"}`;
  if (days < 365) return `~${Math.round(days / 30)} month${Math.round(days / 30) === 1 ? "" : "s"} ${mode === "event" ? "away" : "left"}`;
  return `~${Math.round(days / 365)} year${Math.round(days / 365) === 1 ? "" : "s"} ${mode === "event" ? "away" : "left"}`;
}

export function CountdownBadge({ deadline, mode = "deadline" }: { deadline: string; mode?: "deadline" | "event" }) {
  const days = daysUntil(deadline);
  const urgent = days >= 0 && days <= 14;

  return (
    <Badge
      variant="outline"
      className={cn(
        "shrink-0 whitespace-nowrap",
        "border-none font-semibold text-xs py-1",
        days < 0 ? "bg-secondary text-muted-foreground" : urgent ? "bg-red-500/10 text-red-600" : "bg-emerald-500/10 text-emerald-600"
      )}
    >
      {formatCountdown(days, mode)}
    </Badge>
  );
}
