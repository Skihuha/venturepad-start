/**
 * VenturePrepLogo
 *
 * Antigravity Design System:
 *   "Venture"  — Inter bold, Navy (#0F1419) / Off-white dark mode
 *   "prep"     — Inter bold, Institutional Yellow (#F5B942)
 *
 * Usage:
 *   <VenturePrepLogo />              — default size
 *   <VenturePrepLogo size="lg" />    — larger (nav headings, auth)
 *   <VenturePrepLogo size="sm" />    — smaller (compact bars)
 */

interface Props {
  /** "sm" | "md" (default) | "lg" */
  size?: "sm" | "md" | "lg";
  className?: string;
}

const SIZE_MAP = {
  sm: { venture: "1.1rem",  prep: "1.0rem",  gap: "0px"  },
  md: { venture: "1.35rem", prep: "1.25rem", gap: "0px"  },
  lg: { venture: "1.75rem", prep: "1.6rem",  gap: "0px"  },
};

export function VenturePrepLogo({ size = "md", className = "" }: Props) {
  const s = SIZE_MAP[size];

  return (
    <span
      className={`inline-flex items-baseline select-none ${className}`}
      style={{ gap: s.gap }}
      aria-label="VenturePrep"
    >
      <span
        className="text-[#0F1419] dark:text-[#F9FAFB] font-bold tracking-tight"
        style={{
          fontFamily: '"Inter", "Inter var", system-ui, sans-serif',
          fontSize:   s.venture,
          lineHeight: 1,
        }}
      >
        Venture
      </span>
      <span
        className="font-bold tracking-tight"
        style={{
          fontFamily: '"Inter", "Inter var", system-ui, sans-serif',
          fontSize:   s.prep,
          lineHeight: 1,
          color:      "#F5B942",
        }}
      >
        prep
      </span>
    </span>
  );
}
