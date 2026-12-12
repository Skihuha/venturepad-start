// ── GReaction: a brief acknowledgement of a real event ───────────────────────
// Render it only where the event has happened (a result screen, the welcome sheet). The head
// moves once; the text says the same thing for anyone not watching the motion.
import { cn } from "@/lib/utils";
import { G_REACTION_TEXT, type GEvent } from "@/content/g-copy";
import { GAvatar } from "./GAvatar";
import type { GReactionMove } from "./GCharacter";

const MOVE: Record<GEvent, GReactionMove> = {
  signup_success: "nod",
  assessment_complete: "nod",
  deck_analysis_complete: "look",
  simulation_complete: "nod",
  investor_results_ready: "look",
  validation_error: "tilt",
};

export function gMoveFor(event: GEvent): GReactionMove { return MOVE[event]; }

export function GReaction({ event, message, intensity = "subtle", className }: {
  event: GEvent | null;
  /** Override the default line for the event. */
  message?: string;
  /** "subtle": head only, small text. "plain": text only (no movement). */
  intensity?: "subtle" | "plain";
  className?: string;
}) {
  if (!event) return null;
  return (
    <p className={cn("inline-flex items-center gap-2 text-sm font-semibold", className)} role="status" aria-live="polite" data-testid="g-reaction" data-event={event}>
      {intensity === "subtle" && <GAvatar size="sm" facing={event !== "validation_error"} reaction={MOVE[event]} reactionKey={event} />}
      <span>{message ?? G_REACTION_TEXT[event]}</span>
    </p>
  );
}
