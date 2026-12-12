// ── GSpeechBubble: one short line from Gee ─────────────────────────────────────
// Never opens by itself on a timer: the page decides when it's shown (once at the
// start of a task, or after a real result). Dismissable when `dismissible`.
import { X } from "@/components/icons";
import { cn } from "@/lib/utils";
import { G_PERSONA } from "@/config/g-persona";
import { G_UI } from "@/content/g-copy";
import { GAvatar } from "./GAvatar";
import type { GReactionMove } from "./GCharacter";
import type { ReactNode } from "react";

export interface GSpeechBubbleProps {
  message: ReactNode;
  /** Where the bubble's tail points: towards Gee on the left, right or below. "none" = no Gee avatar. */
  placement?: "left" | "right" | "bottom" | "none";
  dismissible?: boolean;
  visible?: boolean;
  onDismiss?: () => void;
  /** Show Gee's head next to the bubble. */
  avatar?: boolean;
  reaction?: GReactionMove | null;
  /** Read out to screen readers when it appears (results, errors). */
  announce?: boolean;
  children?: ReactNode;
  className?: string;
  testId?: string;
}

export function GSpeechBubble({
  message, placement = "left", dismissible = false, visible = true, onDismiss, avatar = true,
  reaction, announce = false, children, className, testId = "g-speech",
}: GSpeechBubbleProps) {
  if (!visible) return null;
  const showAvatar = avatar && placement !== "none";
  return (
    <div
      className={cn("flex gap-2.5 min-w-0", placement === "right" && "flex-row-reverse", placement === "bottom" && "flex-col-reverse items-start", className)}
      data-testid={testId}
      role={announce ? "status" : undefined}
    >
      {showAvatar && <GAvatar size="md" reaction={reaction} className="mt-0.5" />}
      <div className="g-bubble relative min-w-0 flex-1 rounded-xl border border-accent/40 bg-accent/[0.07] px-3.5 py-2.5 pr-10">
        <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
          <span className="sr-only">{G_UI.gSays}: </span><span aria-hidden>{G_PERSONA.name}</span>
        </p>
        <div className="text-sm leading-relaxed text-foreground">{message}</div>
        {children}
        {dismissible && onDismiss && (
          <button type="button" onClick={onDismiss} aria-label={`${G_UI.dismiss}: Gee's note`}
            className="absolute top-1 right-1 h-10 w-10 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}
