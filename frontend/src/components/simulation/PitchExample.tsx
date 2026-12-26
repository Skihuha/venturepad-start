// ── A Pitch Simulator moment: question, answer, rating, a stronger answer ────
// Homepage and the Simulator's start page. Made-up startups, always marked "Example";
// tap a stage to see a question that stage really gets (content/sim-examples.ts).
import { useState, type CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { useGVisibility } from "@/hooks/use-g-visibility";
import { SIM_EXAMPLES, SIM_QUALITY } from "@/content/sim-examples";
import type { SimStage } from "@/lib/sim-room";
import "@/styles/demos.css";

const at = (s: number) => ({ "--d": `${s}s` }) as CSSProperties;

export function ExampleTag() {
  return <span className="shrink-0 rounded-full border border-border px-2 py-0.5 text-xs font-semibold text-muted-foreground">Example</span>;
}

/** Five dots, as many filled as the rating. */
function Rating({ q, delay }: { q: number; delay: number }) {
  const tone = q >= 4 ? "bg-emerald-500" : q === 3 ? "bg-brand-500" : "bg-red-500";
  return (
    <span className="inline-flex items-center gap-2">
      <span aria-hidden className="inline-flex gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <span key={n} className={cn("h-2.5 w-2.5 rounded-full", n <= q ? `${tone} demo-dot` : "border border-muted-foreground/50")} style={at(delay + n * 0.08)} />
        ))}
      </span>
      <span className="text-sm font-semibold">{SIM_QUALITY[q]}<span className="sr-only">, {q} out of 5</span></span>
    </span>
  );
}

export function PitchExample({ initial = "seed", className }: { initial?: SimStage; className?: string }) {
  const start = SIM_EXAMPLES.some((e) => e.stage === initial) ? initial : "series_a";
  const [stage, setStage] = useState<SimStage>(start);
  const { ref, visible } = useGVisibility<HTMLDivElement>({ threshold: 0.3, once: true });
  const e = SIM_EXAMPLES.find((x) => x.stage === stage)!;
  return (
    <div ref={ref} className={cn("rounded-lg border border-border/60 bg-card p-4 sm:p-5", className)} data-testid="pitch-example">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-semibold">Pitch Simulator</p><ExampleTag />
      </div>
      <div className="mt-3 grid grid-cols-3 gap-1 rounded-lg bg-secondary/50 p-1" role="group" aria-label="See an example for your stage">
        {SIM_EXAMPLES.map((x) => (
          <button key={x.stage} type="button" onClick={() => setStage(x.stage)} aria-pressed={x.stage === stage}
            className={cn("min-h-[40px] rounded-lg text-sm font-semibold transition-colors", x.stage === stage ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground")}>{x.label}</button>
        ))}
      </div>
      {/* All three sit in one grid cell, so the card keeps its height when the stage changes. */}
      <div className="mt-4 grid" aria-live="polite">
        {SIM_EXAMPLES.map((x) => x !== e ? (
          <div key={x.stage} aria-hidden className="invisible [grid-area:1/1]"><Body e={x} /></div>
        ) : (
          <div key={x.stage} className={cn("[grid-area:1/1]", visible && "demo-run")}><Body e={x} /></div>
        ))}
      </div>
    </div>
  );
}

function Body({ e }: { e: (typeof SIM_EXAMPLES)[number] }) {
  return (
    <div className="space-y-3">
      <div className="demo-step mr-6 rounded-lg rounded-tl-sm bg-foreground/10 p-3" style={at(0.1)}>
        <p className="text-xs font-semibold text-muted-foreground">Investor · {e.area}</p>
        <p className="mt-1 text-sm sm:text-base font-semibold leading-snug">{e.question}</p>
      </div>
      <div className="demo-step ml-6 rounded-lg rounded-tr-sm border border-accent/40 bg-accent/10 p-3" style={at(1)}>
        <p className="text-xs font-semibold text-muted-foreground">You</p>
        <p className="mt-1 text-sm sm:text-base leading-snug">{e.answer}</p>
      </div>
      <div className="demo-step rounded-lg border border-border/60 p-3" style={at(2)}>
        <Rating q={e.quality} delay={2.1} />
        <p className="mt-1.5 text-sm text-muted-foreground leading-snug">{e.heard}</p>
      </div>
      <div className="demo-step border-l-4 border-emerald-500 pl-3" style={at(3)}>
        <p className="text-xs font-semibold text-emerald-600">A stronger answer</p>
        <p className="mt-0.5 text-sm leading-snug">{e.better}</p>
      </div>
    </div>
  );
}
