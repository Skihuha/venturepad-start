// ═══════════════════════════════════════════════════════════════════
// FILE: simulation/SimulationHelpers.tsx
// PURPOSE: Small, stateless UI sub-components used in the debrief screen
// KEY SECTIONS:
//   • ScoreGauge — circular score display with colour-coded label badge
//   • DimensionBar — labelled progress bar for a single scored dimension
// EXTERNAL DEPS: cn (@/lib/utils), Badge (@/components/ui/badge)
// ═══════════════════════════════════════════════════════════════════

import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";

// ── SECTION: ScoreGauge ───────────────────────────────────────────────────────
export function ScoreGauge({ score }: { score: number }) {
  const getColor = () => {
    if (score >= 80) return "text-green-500";
    if (score >= 60) return "text-amber-500";
    return "text-red-500";
  };
  const getLabel = () => {
    if (score >= 85) return "Investor Ready";
    if (score >= 70) return "Strong Foundation";
    if (score >= 55) return "Needs Work";
    return "Early Stage";
  };
  return (
    <div className="flex flex-col items-center">
      <div className={cn("text-7xl font-black tabular-nums", getColor())}>
        {Math.round(score)}
      </div>
      <div className="text-2xl font-bold text-muted-foreground mt-1">/100</div>
      <Badge
        className={cn(
          "mt-3 text-sm px-4 py-1",
          score >= 80
            ? "bg-green-500/10 text-green-700 dark:text-green-400 border-green-500/30"
            : score >= 60
            ? "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30"
            : "bg-red-500/10 text-red-700 dark:text-red-400 border-red-500/30"
        )}
      >
        {getLabel()}
      </Badge>
    </div>
  );
}

// ── SECTION: DimensionBar ─────────────────────────────────────────────────────
export function DimensionBar({
  name,
  score,
  feedback,
}: {
  name: string;
  score: number;
  feedback: string;
}) {
  const getColor = () => {
    if (score >= 80) return "bg-green-500";
    if (score >= 60) return "bg-amber-500";
    return "bg-red-500";
  };
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold">{name}</span>
        <span
          className={cn(
            "text-sm font-bold",
            score >= 80
              ? "text-green-600 dark:text-green-400"
              : score >= 60
              ? "text-amber-600 dark:text-amber-400"
              : "text-red-600 dark:text-red-400"
          )}
        >
          {score}/100
        </span>
      </div>
      <div className="h-2 bg-muted rounded-full overflow-hidden">
        <div
          className={cn("h-full rounded-full transition-all duration-700", getColor())}
          style={{ width: `${score}%` }}
        />
      </div>
      <p className="text-xs text-muted-foreground leading-relaxed">{feedback}</p>
    </div>
  );
}
