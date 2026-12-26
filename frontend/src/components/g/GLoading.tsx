// ── GLoading: waiting, scaled to how long it takes ───────────────────────────
//   under 400 ms   nothing visible (a screen-reader status only)
//   400 ms – 2 s   a compact line with MyGee's head
//   2 s and up     MyGee running in place, with what's happening
//   5 s and up     real progress if the task reports it (never a made-up number)
// Reduced motion: a still MyGee and the same text.
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { G_LOADING } from "@/config/g-motion";
import { G_LOADING_COPY } from "@/content/g-copy";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { GCharacter } from "./GCharacter";
import { GAvatar } from "./GAvatar";

export type GLoadingPhase = "quiet" | "compact" | "animated" | "long";

/** Which phase applies after `elapsed` ms. Exported for tests. */
export function loadingPhase(elapsed: number): GLoadingPhase {
  if (elapsed < G_LOADING.quietMs) return "quiet";
  if (elapsed < G_LOADING.compactMs) return "compact";
  if (elapsed < G_LOADING.longMs) return "animated";
  return "long";
}

export interface GLoadingProps {
  /** What is happening, in a few words ("Reviewing your deck."). */
  message?: string;
  /** While true the loader runs; false renders nothing. */
  loading?: boolean;
  /** Real progress only, e.g. slides read so far. */
  progress?: { done: number; total: number } | null;
  /** Second line, e.g. "Usually under a minute." */
  detail?: string;
  reducedMotion?: boolean;
  /** Skip the quiet/compact phases (the wait is known to be long). */
  immediate?: boolean;
  className?: string;
  testId?: string;
}

export function GLoading({ message = G_LOADING_COPY.generic, loading = true, progress, detail, reducedMotion, immediate = false, className, testId = "g-loading" }: GLoadingProps) {
  const systemReduced = useReducedMotion();
  const still = reducedMotion ?? systemReduced;
  const [phase, setPhase] = useState<GLoadingPhase>(immediate ? "animated" : "quiet");

  useEffect(() => {
    if (!loading) return;
    const start = Date.now() - (immediate ? G_LOADING.compactMs : 0);
    setPhase(loadingPhase(Date.now() - start));
    const timers = [G_LOADING.quietMs, G_LOADING.compactMs, G_LOADING.longMs]
      .map((t) => t - (Date.now() - start))
      .filter((t) => t > 0)
      .map((t) => setTimeout(() => setPhase(loadingPhase(Date.now() - start)), t + 5));
    return () => timers.forEach(clearTimeout);
  }, [loading, immediate]);

  if (!loading) return null;
  const hasProgress = !!progress && progress.total > 0;
  const progressText = hasProgress ? `${Math.min(progress!.done, progress!.total)} of ${progress!.total}` : "";

  if (phase === "quiet") {
    return <span className="sr-only" role="status" aria-live="polite" data-testid={testId}>{message}</span>;
  }
  if (phase === "compact") {
    return (
      <div className={cn("flex items-center justify-center gap-2.5 py-3 text-sm text-muted-foreground", className)} role="status" aria-live="polite" aria-busy="true" data-testid={testId} data-phase="compact">
        <GAvatar size="sm" />
        <span>{message}{hasProgress ? ` (${progressText})` : ""}</span>
      </div>
    );
  }
  return (
    <div className={cn("flex flex-col items-center gap-3 py-4 text-center", className)} role="status" aria-live="polite" aria-busy="true" data-testid={testId} data-phase={phase}>
      <GCharacter pose="running" size="sm" ground reducedMotion={still} className="h-24" />
      <p className="font-semibold">{message}</p>
      {detail && <p className="text-sm text-muted-foreground">{detail}</p>}
      {phase === "long" && (hasProgress ? (
        <div className="w-full max-w-xs space-y-1">
          <div className="h-1.5 rounded-full bg-border overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={progress!.total} aria-valuenow={Math.min(progress!.done, progress!.total)} aria-label={message}>
            <div className="h-full rounded-full bg-accent transition-[width] duration-300" style={{ width: `${(Math.min(progress!.done, progress!.total) / progress!.total) * 100}%` }} />
          </div>
          <p className="text-xs text-muted-foreground tabular-nums">{progressText}</p>
        </div>
      ) : <p className="text-xs text-muted-foreground">{G_LOADING_COPY.stillWorking}</p>)}
    </div>
  );
}
