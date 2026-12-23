// ── Empty, error and success states, in MyGee's voice ────────────────────────────
// Presentational only: pages keep their own error handling and recovery, and
// pass the retry/next action in. Text always carries the state (role=alert for
// errors, role=status for the rest); MyGee's head is decoration.
import type { ReactNode } from "react";
import { CheckCircle2 } from "@/components/icons";
import { cn } from "@/lib/utils";
import { G_ERRORS } from "@/content/g-copy";
import { GAvatar } from "./GAvatar";

export function GEmptyState({ message, children, className, testId = "g-empty" }: { message: string; children?: ReactNode; className?: string; testId?: string }) {
  return (
    <div className={cn("flex flex-col items-center gap-3 rounded-xl border-2 border-dashed border-border/60 px-4 py-8 text-center", className)} role="status" data-testid={testId}>
      <GAvatar size="lg" />
      <p className="max-w-sm text-sm">{message}</p>
      {children && <div className="flex flex-wrap justify-center gap-2">{children}</div>}
    </div>
  );
}

export function GErrorState({ message = G_ERRORS.generic, onRetry, retryLabel = "Try again", children, className }: {
  message?: string; onRetry?: () => void; retryLabel?: string; children?: ReactNode; className?: string;
}) {
  return (
    <div className={cn("flex items-start gap-3 rounded-xl border border-destructive/40 bg-destructive/5 p-4", className)} role="alert" data-testid="g-error">
      <GAvatar size="md" reaction="tilt" />
      <div className="min-w-0 flex-1 space-y-2">
        <p className="text-sm">{message}</p>
        {(onRetry || children) && (
          <div className="flex flex-wrap gap-2">
            {onRetry && (
              <button type="button" onClick={onRetry} className="min-h-[40px] rounded-lg border border-border px-3 text-sm font-semibold hover:border-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{retryLabel}</button>
            )}
            {children}
          </div>
        )}
      </div>
    </div>
  );
}

/** Short and quiet: a tick and a few words. Not for every click. */
export function GSuccessState({ message, className }: { message: string; className?: string }) {
  return (
    <p className={cn("inline-flex items-center gap-1.5 text-sm font-semibold text-foreground", className)} role="status" data-testid="g-success">
      <CheckCircle2 className="h-4 w-4 text-accent" /> {message}
    </p>
  );
}
