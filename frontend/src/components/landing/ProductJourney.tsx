// ── Five things to get right before you raise ───────────────────────────────
// One card per real module. The preview is the start of the tool's labelled
// sample (lib/tools.ts), never a mocked screenshot presented as live data.
import { Link } from "react-router-dom";
import { ChevronRight } from "@/components/icons";
import { G_JOURNEY, G_LANDING } from "@/content/g-copy";
import { GCharacter } from "@/components/g/GCharacter";
import { toolBySlug } from "@/lib/tools";
import { SectionHead } from "./landing-ui";

const C = G_LANDING.journey;

export function ProductJourney({ investorsTracked }: { investorsTracked?: string }) {
  return (
    <section id="tools" className="scroll-mt-20 px-4 md:px-6 py-16 md:py-24 border-t border-border/40 bg-secondary/10" aria-labelledby="journey-title">
      <div className="max-w-6xl mx-auto">
        <SectionHead id="journey-title" kicker={C.kicker} title={C.heading} sub={C.sub} />
        <ol className="grid gap-3 md:grid-cols-2 lg:grid-cols-3" data-testid="journey">
          {G_JOURNEY.map((m) => {
            const sample = toolBySlug(m.slug)?.sample?.blocks[0];
            const detail = m.slug === "investor-agent" && investorsTracked ? `${m.detail} ${investorsTracked} investors tracked.` : m.detail;
            return (
              <li key={m.slug} className="flex flex-col rounded-2xl border border-border/60 bg-background p-5 md:p-6" data-testid="journey-module">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent text-black font-black text-sm" aria-hidden>{m.step}</span>
                  <div className="min-w-0">
                    <h3 className="text-lg font-bold leading-tight">{m.name}</h3>
                    {m.also && <p className="text-xs text-muted-foreground">{m.also}</p>}
                  </div>
                </div>
                <p className="mt-4 font-semibold leading-snug">{m.benefit}</p>
                <p className="mt-2 text-sm text-muted-foreground leading-relaxed flex-1">{detail}</p>
                {sample && (
                  <figure className="mt-4 rounded-xl border border-dashed border-accent/40 bg-accent/[0.04] p-3 text-xs">
                    <figcaption className="font-bold uppercase tracking-wide text-muted-foreground">{G_LANDING.demo.sampleLabel}</figcaption>
                    <p className="mt-1.5 font-bold text-sm">{sample.heading}</p>
                    <p className="mt-1 text-muted-foreground line-clamp-2">{sample.lines[0]}</p>
                  </figure>
                )}
                <Link to={m.href} className="mt-4 inline-flex items-center gap-1 min-h-[40px] text-sm font-bold text-accent hover:underline">
                  {m.cta} <ChevronRight className="h-4 w-4" />
                </Link>
              </li>
            );
          })}
          <li className="flex items-end gap-4 rounded-2xl border border-dashed border-accent/50 bg-accent/[0.05] p-5 md:p-6">
            <GCharacter pose="acknowledging" size="sm" className="h-28 shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Gee</p>
              <p className="mt-1 font-semibold leading-snug">{C.gStart}</p>
              <Link to="/agent0" className="mt-2 inline-flex items-center gap-1 min-h-[40px] text-sm font-bold text-accent hover:underline">
                {G_JOURNEY[0].cta} <ChevronRight className="h-4 w-4" />
              </Link>
            </div>
          </li>
        </ol>
      </div>
    </section>
  );
}
