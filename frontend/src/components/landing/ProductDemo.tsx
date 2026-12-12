// ── See what better preparation looks like ──────────────────────────────────
// Gee introduces; the output is the main visual. Every output shown is a labelled
// sample from lib/tools.ts in the same shape as the real result.
import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "@/components/icons";
import { cn } from "@/lib/utils";
import { G_JOURNEY, G_LANDING } from "@/content/g-copy";
import { toolBySlug } from "@/lib/tools";
import { GSpeechBubble } from "@/components/g/GSpeechBubble";
import { SectionHead } from "./landing-ui";

const C = G_LANDING.demo;
const OUTPUT_NAME: Record<string, string> = {
  "founder-dna": "Readiness report",
  "deck-doctor": "Deck feedback",
  simulator: "Simulation feedback",
  "investor-agent": "Investor matches",
  vault: "Data room",
};

export function ProductDemo() {
  const tabs = G_JOURNEY.map((m) => ({ m, tool: toolBySlug(m.slug) })).filter((t) => t.tool?.sample);
  const [active, setActive] = useState(0);
  const cur = tabs[active];
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const move = (d: number) => {
    const n = (active + d + tabs.length) % tabs.length;
    setActive(n);
    tabRefs.current[n]?.focus();
  };
  if (!cur) return null;
  return (
    <section className="px-4 md:px-6 py-16 md:py-24" aria-labelledby="demo-title" data-testid="demo">
      <div className="max-w-5xl mx-auto">
        <SectionHead id="demo-title" kicker={C.kicker} title={C.heading} />
        <GSpeechBubble message={C.speech} className="mb-6 max-w-2xl" />
        <div role="tablist" aria-label="Sample outputs" className="flex gap-2 overflow-x-auto pb-2 -mx-4 px-4 md:mx-0 md:px-0"
          onKeyDown={(e) => { if (e.key === "ArrowRight") { e.preventDefault(); move(1); } if (e.key === "ArrowLeft") { e.preventDefault(); move(-1); } }}>
          {tabs.map((t, i) => (
            <button key={t.m.slug} type="button" role="tab" id={`demo-tab-${t.m.slug}`} aria-selected={i === active} aria-controls="demo-panel"
              tabIndex={i === active ? 0 : -1} onClick={() => setActive(i)}
              ref={(el) => { tabRefs.current[i] = el; }}
              className={cn("shrink-0 min-h-[44px] rounded-full border px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                i === active ? "border-accent bg-accent/15 text-foreground" : "border-border/60 text-muted-foreground hover:text-foreground")}>
              {OUTPUT_NAME[t.m.slug] ?? t.m.name}
            </button>
          ))}
        </div>
        <div id="demo-panel" role="tabpanel" aria-labelledby={`demo-tab-${cur.m.slug}`} className="mt-4 rounded-2xl border-2 border-dashed border-accent/40 bg-card/40 p-5 md:p-8">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{C.sampleLabel} · {cur.m.name}</p>
            <p className="text-xs text-muted-foreground">{cur.tool!.sample!.title}</p>
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {cur.tool!.sample!.blocks.map((b) => (
              <div key={b.heading} className="rounded-xl border border-border/60 bg-background p-4">
                <p className="font-bold">{b.heading}</p>
                <ul className="mt-2 space-y-1.5 text-sm text-muted-foreground">{b.lines.map((l) => <li key={l}>{l}</li>)}</ul>
              </div>
            ))}
          </div>
          <Link to={`/tools/${cur.m.slug}#sample`} className="mt-5 inline-flex items-center gap-1.5 min-h-[44px] text-sm font-bold text-accent hover:underline">
            {C.seeFull} <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </section>
  );
}
