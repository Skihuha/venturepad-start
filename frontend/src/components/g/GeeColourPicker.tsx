// ── Pick MyGee's colour ──────────────────────────────────────────────────────────
// Six swatches (lib/gee-colour.ts). Shown on onboarding's hello screen and in the
// Ask MyGee panel. Each swatch is a 40px radio; the choice applies at once.
import { useEffect, useState } from "react";
import { Check } from "@/components/icons";
import { GEE_COLOURS, GEE_COLOUR_EVENT, geeColour, setGeeColour } from "@/lib/gee-colour";
import { G_COLOUR } from "@/content/g-copy";
import { trackEvent } from "@/lib/funnel";
import { cn } from "@/lib/utils";

export function GeeColourPicker({ className, showHelp = true, where }: { className?: string; showHelp?: boolean; where: "onboarding" | "panel" }) {
  const [current, setCurrent] = useState(() => geeColour().key);
  useEffect(() => {
    const on = (e: Event) => setCurrent(String((e as CustomEvent).detail));
    window.addEventListener(GEE_COLOUR_EVENT, on);
    return () => window.removeEventListener(GEE_COLOUR_EVENT, on);
  }, []);
  const pick = (key: string) => {
    if (key === current) return;
    setGeeColour(key);
    trackEvent("gee_colour", { colour: key, where });
  };
  return (
    <div className={className} data-testid="gee-colour">
      <p className="text-sm font-semibold" id={`gee-colour-${where}`}>{G_COLOUR.title}</p>
      {showHelp && <p className="text-xs text-muted-foreground">{G_COLOUR.help}</p>}
      <div role="radiogroup" aria-labelledby={`gee-colour-${where}`} className="mt-2 flex flex-wrap gap-1.5">
        {GEE_COLOURS.map((c) => {
          const on = c.key === current;
          return (
            <button key={c.key} type="button" role="radio" aria-checked={on} aria-label={G_COLOUR.choose(c.name)} title={c.name}
              onClick={() => pick(c.key)} data-testid={`gee-colour-${c.key}`}
              className="h-10 w-10 rounded-full inline-flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <span className={cn("h-7 w-7 rounded-full inline-flex items-center justify-center transition-transform motion-reduce:transition-none",
                on ? "scale-110 ring-2 ring-foreground ring-offset-2 ring-offset-background" : "hover:scale-105")}
                style={{ backgroundColor: `hsl(${c.hsl})` }}>
                {on && <Check className="h-4 w-4 text-[#111]" />}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
