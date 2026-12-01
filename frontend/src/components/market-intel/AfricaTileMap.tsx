import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";

// ── Africa tile map ──────────────────────────────────────────────────────────
// One square per country, laid out roughly geographically (every African
// country gets an equal tile, so small markets like Rwanda stay visible).
// Magnitude = one sequential hue (the theme's --primary) in 5 steps; zero is a
// neutral tile. Each tile has a hover/focus tooltip, and the ranked table under
// the map gives the same numbers without relying on colour.
export const AFRICA_TILES: Array<[string, number, number]> = [
  // [iso2, column, row]
  ["MA", 3, 0], ["DZ", 4, 0], ["TN", 5, 0], ["LY", 6, 0], ["EG", 7, 0],
  ["CV", 0, 1], ["MR", 2, 1], ["ML", 3, 1], ["NE", 4, 1], ["TD", 5, 1], ["SD", 6, 1], ["ER", 7, 1],
  ["SN", 1, 2], ["GM", 2, 2], ["BF", 3, 2], ["NG", 4, 2], ["CF", 5, 2], ["SS", 6, 2], ["ET", 7, 2], ["DJ", 8, 2],
  ["GW", 1, 3], ["GN", 2, 3], ["CI", 3, 3], ["BJ", 4, 3], ["CM", 5, 3], ["UG", 6, 3], ["KE", 7, 3], ["SO", 8, 3],
  ["SL", 1, 4], ["LR", 2, 4], ["GH", 3, 4], ["TG", 4, 4], ["GQ", 5, 4], ["CD", 6, 4], ["RW", 7, 4],
  ["ST", 3, 5], ["GA", 4, 5], ["CG", 5, 5], ["BI", 6, 5], ["TZ", 7, 5], ["SC", 9, 5],
  ["AO", 5, 6], ["ZM", 6, 6], ["MW", 7, 6], ["KM", 8, 6],
  ["NA", 5, 7], ["BW", 6, 7], ["ZW", 7, 7], ["MZ", 8, 7], ["MG", 9, 7],
  ["ZA", 5, 8], ["LS", 6, 8], ["SZ", 7, 8], ["MU", 9, 8],
];
const COLS = 10;
const ROWS = 9;
// Opacity steps of the single sequential hue, lightest → darkest.
const STEPS = [0.18, 0.34, 0.52, 0.72, 0.95];

export interface TileDatum { value: number; label?: string; detail?: string }

interface Props {
  data: Record<string, TileDatum>;
  names: Record<string, string>;
  metricLabel: string;
  formatValue?: (v: number) => string;
  onSelect?: (iso2: string) => void;
  selected?: string | null;
  showTable?: boolean;
  className?: string;
}

function bucket(value: number, max: number) {
  if (value <= 0 || max <= 0) return -1;
  // sqrt scale keeps a 50-deal market from flattening every 1–3 deal market
  const t = Math.sqrt(value) / Math.sqrt(max);
  return Math.min(STEPS.length - 1, Math.floor(t * STEPS.length));
}

export function AfricaTileMap({ data, names, metricLabel, formatValue = (v) => String(v), onSelect, selected, showTable = true, className }: Props) {
  const [hover, setHover] = useState<string | null>(null);
  const max = useMemo(() => Math.max(0, ...AFRICA_TILES.map(([iso]) => data[iso]?.value ?? 0)), [data]);
  const ranked = useMemo(
    () => Object.entries(data).filter(([, d]) => d.value > 0).sort((a, b) => b[1].value - a[1].value),
    [data],
  );
  const outside = ranked.filter(([iso]) => !AFRICA_TILES.some(([t]) => t === iso));
  const active = hover ?? selected ?? null;
  const activeDatum = active ? data[active] : undefined;

  return (
    <div className={cn("space-y-4", className)}>
      <div className="relative">
        <div
          className="grid gap-[3px] w-full max-w-[460px] mx-auto"
          style={{ gridTemplateColumns: `repeat(${COLS}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${ROWS}, auto)` }}
          role="group"
          aria-label={`Map of Africa: ${metricLabel} by country`}
        >
          {AFRICA_TILES.map(([iso, col, row]) => {
            const d = data[iso];
            const b = bucket(d?.value ?? 0, max);
            const name = names[iso] ?? iso;
            return (
              <button
                key={iso}
                type="button"
                style={{
                  gridColumn: col + 1,
                  gridRow: row + 1,
                  backgroundColor: b >= 0 ? `hsl(var(--primary) / ${STEPS[b]})` : undefined,
                }}
                className={cn(
                  "aspect-square rounded-[4px] text-[9px] sm:text-[10px] font-semibold flex items-center justify-center transition-shadow outline-none",
                  b < 0 && "bg-muted text-muted-foreground",
                  b >= 0 && (b >= 3 ? "text-primary-foreground" : "text-foreground"),
                  (selected === iso || hover === iso) && "ring-2 ring-foreground ring-offset-1 ring-offset-background",
                  "focus-visible:ring-2 focus-visible:ring-foreground",
                  !onSelect && "cursor-default",
                )}
                onMouseEnter={() => setHover(iso)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(iso)}
                onBlur={() => setHover(null)}
                onClick={() => onSelect?.(iso)}
                aria-label={`${name}: ${d?.value ? formatValue(d.value) : "no data"}${d?.detail ? `, ${d.detail}` : ""}`}
              >
                {iso}
              </button>
            );
          })}
        </div>
        {/* Tooltip */}
        <div className="min-h-[40px] mt-2 text-center text-xs" aria-live="polite">
          {active ? (
            <span>
              <span className="font-semibold">{names[active] ?? active}</span>
              {" · "}
              {activeDatum?.value ? `${formatValue(activeDatum.value)} ${metricLabel}` : "no recorded activity"}
              {activeDatum?.detail && <span className="text-muted-foreground"> · {activeDatum.detail}</span>}
            </span>
          ) : (
            <span className="text-muted-foreground">Hover or tap a country</span>
          )}
        </div>
      </div>

      {/* Legend */}
      <div className="flex items-center justify-center gap-2 text-[10px] text-muted-foreground">
        <span className="inline-flex items-center gap-1"><span className="h-3 w-3 rounded-[3px] bg-muted inline-block" /> none</span>
        <span>fewer</span>
        {STEPS.map((o) => (
          <span key={o} className="h-3 w-5 rounded-[3px] inline-block" style={{ backgroundColor: `hsl(var(--primary) / ${o})` }} />
        ))}
        <span>more {metricLabel}</span>
      </div>

      {showTable && ranked.length > 0 && (
        <table className="w-full text-xs">
          <caption className="sr-only">{metricLabel} by country</caption>
          <thead>
            <tr className="text-muted-foreground text-left">
              <th className="font-medium py-1">Country</th>
              <th className="font-medium py-1 text-right">{metricLabel}</th>
            </tr>
          </thead>
          <tbody>
            {ranked.slice(0, 12).map(([iso, d]) => (
              <tr key={iso} className="border-t border-border/50">
                <td className="py-1.5">
                  {onSelect ? (
                    <button type="button" className="hover:underline text-left" onClick={() => onSelect(iso)}>{names[iso] ?? iso}</button>
                  ) : (names[iso] ?? iso)}
                  {d.detail && <span className="text-muted-foreground"> · {d.detail}</span>}
                </td>
                <td className="py-1.5 text-right font-semibold tabular-nums">{formatValue(d.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {outside.length > 0 && (
        <p className="text-[11px] text-muted-foreground">
          Outside Africa: {outside.map(([iso, d]) => `${names[iso] ?? iso} (${formatValue(d.value)})`).join(", ")}
        </p>
      )}
    </div>
  );
}
