// ── A faint savanna pattern: acacia trees, grass and low hills ──────────────
// Background texture for the hero and the welcome screen. Drawn in the text
// colour at very low opacity, so it suits light and dark themes. Decorative.
import { useId } from "react";
import { cn } from "@/lib/utils";

export function SavannaPattern({ className }: { className?: string }) {
  const id = `sv${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  return (
    <svg aria-hidden focusable="false" className={cn("pointer-events-none absolute inset-0 h-full w-full text-foreground", className)}>
      <defs>
        <pattern id={id} width="260" height="170" patternUnits="userSpaceOnUse">
          <g fill="currentColor">
            {/* Acacia: flat crown on a forked trunk. */}
            <path d="M44 120 C45 108 46 100 50 92 L53 92 C50 100 49 108 49 120 Z" />
            <path d="M50 94 C44 90 38 88 32 87 L33 85 C40 86 46 88 51 92 Z" />
            <path d="M51 93 C56 88 62 85 70 84 L70 86 C63 87 57 90 53 94 Z" />
            <path d="M18 84 C24 74 44 70 58 71 C72 72 86 76 90 84 C78 88 60 89 50 89 C38 89 24 88 18 84 Z" />
            {/* Grass. */}
            <path d="M10 122 C12 116 13 112 12 108 C14 112 15 116 14 122 Z M16 122 C19 117 22 114 25 112 C22 116 20 119 19 122 Z M6 122 C6 118 4 114 1 112 C5 114 8 118 9 122 Z" />
            <path d="M140 150 C142 144 143 140 142 136 C144 140 145 144 144 150 Z M146 150 C149 145 152 142 155 140 C152 144 150 147 149 150 Z M136 150 C136 146 134 142 131 140 C135 142 138 146 139 150 Z" />
            {/* A small acacia far away. */}
            <path d="M190 60 L191 52 L193 52 L193 60 Z M180 52 C184 47 196 46 204 49 C200 53 186 54 180 52 Z" />
            {/* Low hills. */}
            <path d="M150 128 C170 118 196 116 220 122 C236 126 250 126 260 124 L260 126 C248 129 234 129 218 125 C196 119 172 121 152 130 Z" />
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}
