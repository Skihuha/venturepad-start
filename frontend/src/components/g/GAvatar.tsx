// ── GAvatar: Gee's head in a circle ────────────────────────────────────────────
// For speech bubbles, the Ask Gee button and compact loaders. Same artwork as
// GCharacter (head and top of the neck), so Gee looks the same everywhere.
import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { gMotionVars } from "@/config/g-motion";
import { G_AVATAR_VIEWBOX, G_EYES, G_PATHS as P } from "./g-art";
import type { GReactionMove } from "./GCharacter";
import "@/styles/g.css";

const SIZE = { xs: "h-6 w-6", sm: "h-8 w-8", md: "h-10 w-10", lg: "h-14 w-14" } as const;

/** Colours for Gee on a dark surface (the logo's giraffe grey), whatever the theme. */
const ON_DARK = { "--g-body": "0 0% 82%", "--g-eye": "210 25% 8%" } as CSSProperties;

export function GAvatar({ size = "md", facing = false, onDark = false, reaction, reactionKey, title, className }: {
  size?: keyof typeof SIZE; facing?: boolean; onDark?: boolean; reaction?: GReactionMove | null; reactionKey?: string | number; title?: string; className?: string;
}) {
  return (
    <span className={cn("inline-flex items-center justify-center shrink-0 rounded-full overflow-hidden", !onDark && "bg-accent/15 ring-1 ring-accent/40", SIZE[size], className)}
      style={onDark ? ON_DARK : undefined}>
      <svg
        key={reaction ? `${reaction}-${reactionKey ?? ""}` : undefined}
        viewBox={G_AVATAR_VIEWBOX}
        className={cn("g-char h-[115%] w-[115%] translate-y-[6%]", reaction && `g-react-${reaction}`)}
        style={gMotionVars as CSSProperties}
        role={title ? "img" : undefined}
        aria-label={title}
        aria-hidden={title ? undefined : true}
        focusable="false"
        data-testid="g-avatar"
      >
        <path d={P.neck} className="g-fill" />
        <g className="g-part g-head">
          <path d={P.head} className="g-fill" />
          <g className="g-eyes">
            {facing ? (
              <>
                <circle className="g-eye" cx={G_EYES.left.cx} cy={G_EYES.left.cy} r={G_EYES.r} />
                <circle className="g-eye" cx={G_EYES.right.cx} cy={G_EYES.right.cy} r={G_EYES.r} />
              </>
            ) : <circle className="g-eye" cx={G_EYES.side.cx} cy={G_EYES.side.cy} r={G_EYES.r} />}
          </g>
        </g>
      </svg>
    </span>
  );
}
