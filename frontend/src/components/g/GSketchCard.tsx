// ── GSketchCard: one step of the founder's plan, drawn by hand ───────────────
// A card on grid paper with the tool's name on a tab, the question it answers
// in quotes, and a small drawing (fork, steps, search box or funnel). Strokes
// draw in once (CSS, off with reduced motion). Copy: content/g-copy.ts
// G_SKETCH. The funnel shows the founder's own tracker counts, or no numbers.
import { G_SKETCH, G_SKETCH_UI, type SketchDiagram } from "@/content/g-copy";
import { roughCircle, roughLine, roughPoly, roughRect, funnelWidths, type Funnel } from "@/lib/sketch";
import { CheckCircle2 } from "@/components/icons";
import { cn } from "@/lib/utils";

const W = 320, H = 172;
const STROKE = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
const TXT = { fontSize: 13, fill: "currentColor", textAnchor: "middle" as const, dominantBaseline: "middle" as const };

function Rough({ d, hot, late }: { d: string; hot?: boolean; late?: boolean }) {
  return <path d={d} pathLength={1} {...STROKE} className={cn("g-draw", late && "g-draw-late", hot ? "text-accent" : "text-muted-foreground")} />;
}

function Fork({ left, right, outcome, seed }: Extract<SketchDiagram, { kind: "fork" }> & { seed: number }) {
  return (
    <>
      <Rough d={roughCircle(160, 22, 15, seed)} hot />
      <text x={160} y={23} {...TXT} className="text-accent font-semibold" fontSize={16}>?</text>
      <Rough d={`${roughLine(160, 38, 160, 50, seed + 5)} ${roughLine(80, 50, 240, 50, seed + 6)} ${roughLine(80, 50, 80, 60, seed + 7)} ${roughLine(240, 50, 240, 60, seed + 8)}`} />
      <Rough d={roughRect(12, 60, 136, 34, seed + 10)} late />
      <Rough d={roughRect(172, 60, 136, 34, seed + 20)} late />
      <text x={80} y={78} {...TXT} className="text-foreground">{left}</text>
      <text x={240} y={78} {...TXT} className="text-foreground">{right}</text>
      <Rough d={`${roughLine(80, 96, 160, 128, seed + 30)} ${roughLine(240, 96, 160, 128, seed + 31)}`} hot late />
      <Rough d={roughRect(80, 130, 160, 32, seed + 40)} hot late />
      <text x={160} y={147} {...TXT} className="text-foreground font-semibold">{outcome}</text>
    </>
  );
}

function Steps({ items, seed }: Extract<SketchDiagram, { kind: "steps" }> & { seed: number }) {
  const xs = [8, 114, 220]; // boxes sit at y 10–50 (viewBox height 60 for this kind)
  return (
    <>
      {items.map((t, i) => (
        <g key={t}>
          <Rough d={roughRect(xs[i], 10, 92, 40, seed + i * 10)} hot={i === items.length - 1} late={i > 0} />
          <text x={xs[i] + 46} y={31} {...TXT} className={i === items.length - 1 ? "text-foreground font-semibold" : "text-foreground"}>{t}</text>
          {i < items.length - 1 && <Rough d={`${roughLine(xs[i] + 95, 30, xs[i] + 111, 30, seed + i * 10 + 5)} ${roughLine(xs[i] + 105, 24, xs[i] + 111, 30, seed + i * 10 + 6)} ${roughLine(xs[i] + 105, 36, xs[i] + 111, 30, seed + i * 10 + 7)}`} hot late />}
        </g>
      ))}
    </>
  );
}

function Search({ query, seed }: Extract<SketchDiagram, { kind: "search" }> & { seed: number }) {
  return (
    <>
      <Rough d={roughRect(10, 18, 300, 140, seed)} />
      <Rough d={roughRect(26, 34, 268, 38, seed + 10)} hot />
      <Rough d={`${roughCircle(46, 52, 7, seed + 20)} ${roughLine(51, 57, 57, 63, seed + 21)}`} />
      <text x={66} y={54} {...TXT} textAnchor="start" className="text-foreground">{query}</text>
      {[96, 116, 136].map((y, i) => <Rough key={y} d={roughLine(34, y, [250, 200, 230][i], y, seed + 30 + i)} late />)}
      <text x={282} y={118} {...TXT} className="text-accent font-semibold" fontSize={20}>?</text>
    </>
  );
}

function FunnelDrawing({ labels, funnel, seed }: Extract<SketchDiagram, { kind: "funnel" }> & { funnel: Funnel | null; seed: number }) {
  const widths = funnelWidths(funnel, 170, 24);
  const nums = funnel ? [funnel.listed, funnel.contacted, funnel.meetings] : null;
  const cx = 100, ys = [16, 66, 116], h = 36;
  return (
    <>
      {widths.map((w, i) => {
        const next = i < 2 ? widths[i + 1] : w * 0.75;
        const pts: [number, number][] = [[cx - w / 2, ys[i]], [cx + w / 2, ys[i]], [cx + next / 2, ys[i] + h], [cx - next / 2, ys[i] + h]];
        return (
          <g key={i}>
            <Rough d={roughPoly(pts, seed + i * 10)} hot={i === 2} late={i > 0} />
            <text x={196} y={ys[i] + h / 2} {...TXT} textAnchor="start" className={i === 2 ? "text-foreground font-semibold" : "text-foreground"}>
              {nums ? `${labels[i]}: ${nums[i]}` : labels[i]}
            </text>
          </g>
        );
      })}
    </>
  );
}

export function GSketchCard({ step, funnel = null, done = false, seed = 7, className }: {
  step: string; funnel?: Funnel | null; done?: boolean; seed?: number; className?: string;
}) {
  const card = G_SKETCH[step];
  if (!card) return null;
  const d = card.diagram;
  return (
    <figure className={cn("rounded-[12px] border border-border overflow-hidden shadow-sm bg-card", className)} data-testid={`sketch-${step}`}>
      <div className="flex items-center justify-center gap-1.5 bg-muted/60 border-b border-border py-1 text-xs font-semibold text-muted-foreground">
        {card.label}
        {done && <span className="inline-flex items-center gap-0.5 text-foreground"><CheckCircle2 className="h-3.5 w-3.5 text-accent" /> {G_SKETCH_UI.done}</span>}
      </div>
      <div className="g-sketch-paper px-3 pt-3 pb-2">
        <figcaption className="text-lg font-semibold leading-tight">“{card.title}”</figcaption>
        <svg viewBox={`0 0 ${W} ${d.kind === "steps" ? 60 : H}`} className="w-full h-auto mt-2" role="img" aria-label={`${card.title} ${diagramText(d)}`}>
          {d.kind === "fork" && <Fork {...d} seed={seed} />}
          {d.kind === "steps" && <Steps {...d} seed={seed} />}
          {d.kind === "search" && <Search {...d} seed={seed} />}
          {d.kind === "funnel" && <FunnelDrawing {...d} funnel={funnel} seed={seed} />}
        </svg>
        {d.kind === "funnel" && !funnel && <p className="text-xs text-muted-foreground pb-1">{G_SKETCH_UI.funnelEmpty}</p>}
      </div>
    </figure>
  );
}

function diagramText(d: SketchDiagram): string {
  if (d.kind === "fork") return `${d.left} or ${d.right}, then ${d.outcome}`;
  if (d.kind === "steps") return d.items.join(", then ");
  if (d.kind === "search") return d.query;
  return d.labels.join(", ");
}
