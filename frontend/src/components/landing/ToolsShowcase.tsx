// ── The five tools and what each gives back ─────────────────────────────────
// Desktop: a list of tools on the left, the chosen tool's sample on the right.
// Phones: the same tools as an accordion. Every output shown is a labelled sample
// from lib/tools.ts in the same shape as the real result, never live data.
import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ChevronDown, ChevronRight } from "@/components/icons";
import { cn } from "@/lib/utils";
import { ALSO_IN, G_JOURNEY, G_LANDING, type JourneyModule } from "@/content/g-copy";
import { toolBySlug } from "@/lib/tools";
import { SECTION, SectionHead, TINTED } from "./landing-ui";

const C = G_LANDING.tools;

function FreeTag() {
  return <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-black text-black">Free</span>;
}

/** What the tool does, its sample output and the link in. */
function ToolDetail({ m, investorsTracked }: { m: JourneyModule; investorsTracked?: string }) {
  const sample = toolBySlug(m.slug)?.sample;
  const detail = m.slug === "investor-agent" && investorsTracked ? `${m.detail} ${investorsTracked} investors tracked.` : m.detail;
  return (
    <div>
      <p className="text-lg md:text-xl font-bold leading-snug">{m.benefit}</p>
      <p className="mt-2 text-sm md:text-base text-muted-foreground leading-relaxed">{detail}</p>
      {sample && (
        <figure className="mt-5 rounded-xl border-2 border-dashed border-accent/40 bg-background/70 p-4 md:p-5">
          <figcaption className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{C.sampleLabel}</figcaption>
          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            {sample.blocks.slice(0, 2).map((b) => (
              <div key={b.heading} className="rounded-lg border border-border/60 bg-card p-3.5">
                <p className="font-bold text-sm">{b.heading}</p>
                <ul className="mt-1.5 space-y-1 text-sm text-muted-foreground">{b.lines.map((l) => <li key={l}>{l}</li>)}</ul>
              </div>
            ))}
          </div>
          <Link to={`/tools/${m.slug}#sample`} className="mt-3 inline-flex items-center gap-1 min-h-[40px] text-sm font-semibold text-muted-foreground hover:text-foreground hover:underline">
            {C.seeFull} <ChevronRight className="h-4 w-4" />
          </Link>
        </figure>
      )}
      <Link to={m.href} className="mt-4 inline-flex items-center gap-1.5 min-h-[44px] font-bold text-accent hover:underline">
        {m.cta} <ArrowRight className="h-4 w-4" />
      </Link>
    </div>
  );
}

export function ToolsShowcase({ investorsTracked }: { investorsTracked?: string }) {
  const [active, setActive] = useState(0);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const cur = G_JOURNEY[active];
  const move = (d: number) => {
    const n = (active + d + G_JOURNEY.length) % G_JOURNEY.length;
    setActive(n);
    tabRefs.current[n]?.focus();
  };
  const also = ALSO_IN.map(toolBySlug).filter((t): t is NonNullable<typeof t> => !!t);
  return (
    <section id="tools" className={`${SECTION} ${TINTED}`} aria-labelledby="tools-title" data-testid="journey">
      <div className="max-w-6xl mx-auto">
        <SectionHead id="tools-title" kicker={C.kicker} title={C.heading} sub={C.sub} />

        {/* Larger screens: tabs. */}
        <div className="hidden md:grid grid-cols-[minmax(0,18rem)_minmax(0,1fr)] gap-6">
          <div role="tablist" aria-orientation="vertical" aria-label="Tools" className="flex flex-col gap-2"
            onKeyDown={(e) => {
              if (e.key === "ArrowDown" || e.key === "ArrowRight") { e.preventDefault(); move(1); }
              if (e.key === "ArrowUp" || e.key === "ArrowLeft") { e.preventDefault(); move(-1); }
            }}>
            {G_JOURNEY.map((m, i) => (
              <button key={m.slug} type="button" role="tab" id={`tool-tab-${m.slug}`} aria-selected={i === active} aria-controls="tool-panel"
                tabIndex={i === active ? 0 : -1} onClick={() => setActive(i)} ref={(el) => { tabRefs.current[i] = el; }}
                data-testid="journey-module"
                className={cn("flex items-center gap-3 min-h-[56px] rounded-xl border px-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  i === active ? "border-accent bg-card shadow-sm" : "border-border/50 bg-background/50 text-muted-foreground hover:text-foreground hover:bg-card/70")}>
                <span aria-hidden className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-display font-extrabold text-sm",
                  i === active ? "bg-accent text-black" : "bg-secondary text-foreground")}>{m.step}</span>
                <span className="flex-1 font-bold text-foreground">{m.name}</span>
                {m.slug === "founder-dna" && <FreeTag />}
              </button>
            ))}
          </div>
          <div id="tool-panel" role="tabpanel" aria-labelledby={`tool-tab-${cur.slug}`} className="rounded-2xl border border-border/60 bg-card p-6 lg:p-8 shadow-sm">
            <ToolDetail m={cur} investorsTracked={investorsTracked} />
          </div>
        </div>

        {/* Phones: accordion, first one open. */}
        <div className="md:hidden space-y-2">
          {G_JOURNEY.map((m, i) => (
            <details key={m.slug} open={i === 0} className="group rounded-xl border border-border/60 bg-card">
              <summary className="flex items-center gap-3 min-h-[56px] px-4 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent text-black font-display font-extrabold text-sm">{m.step}</span>
                <span className="flex-1 font-bold">{m.name}</span>
                {m.slug === "founder-dna" && <FreeTag />}
                <ChevronDown className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180" />
              </summary>
              <div className="px-4 pb-4"><ToolDetail m={m} investorsTracked={investorsTracked} /></div>
            </details>
          ))}
        </div>

        {/* Everything else in the product, one line each. */}
        <h3 className="mt-10 text-sm font-bold uppercase tracking-wide text-muted-foreground">{C.alsoHeading}</h3>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5" data-testid="also-in">
          {also.map((t) => (
            <li key={t.slug}>
              <Link to={`/tools/${t.slug}`} className="flex h-full flex-col rounded-xl border border-border/60 bg-background/60 p-4 hover:border-accent/60 transition-colors">
                <span className="font-bold">{t.name}</span>
                <span className="mt-1 text-xs text-muted-foreground line-clamp-2">{t.oneLine}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
