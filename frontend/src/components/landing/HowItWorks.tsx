// ── How it works: three tools, each shown working on a made-up example ───────
import type { CSSProperties, ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Check } from "@/components/icons";
import { G_LANDING } from "@/content/g-copy";
import { cn } from "@/lib/utils";
import { useGVisibility } from "@/hooks/use-g-visibility";
import { ExampleTag, PitchExample } from "@/components/simulation/PitchExample";
import { SECTION, SectionHead, TINTED } from "./landing-ui";
import "@/styles/demos.css";

const C = G_LANDING.howItWorks;
const at = (s: number) => ({ "--d": `${s}s` }) as CSSProperties;

function DemoCard({ label, children }: { label: string; children: ReactNode }) {
  const { ref, visible } = useGVisibility<HTMLDivElement>({ threshold: 0.3, once: true });
  return (
    <div ref={ref} className={cn("rounded-2xl border border-border/60 bg-card p-4 sm:p-5", visible && "demo-run")}>
      <div className="flex items-center justify-between gap-3"><p className="text-sm font-semibold">{label}</p><ExampleTag /></div>
      <div className="mt-4 space-y-3">{children}</div>
    </div>
  );
}

function DeckDemo() {
  const d = C.deckDemo;
  return (
    <DemoCard label={d.label}>
      <div className="demo-step rounded-xl border border-border/60 bg-background p-4" style={at(0.1)}>
        <p className="text-xs font-semibold text-muted-foreground">{d.slide}</p>
        <p className="mt-2 text-lg font-semibold leading-snug text-muted-foreground line-through decoration-red-500 decoration-2 demo-strike" style={at(2)}><span className="sr-only">{d.wasLabel}: </span>{d.was}</p>
      </div>
      <div className="demo-step rounded-xl bg-foreground/10 p-3" style={at(1)}>
        <p className="text-xs font-semibold text-muted-foreground">{d.askLabel}</p>
        <p className="mt-1 text-sm sm:text-base font-semibold leading-snug">{d.ask}</p>
      </div>
      <div className="demo-step border-l-4 border-emerald-500 pl-3" style={at(2.4)}>
        <p className="text-xs font-semibold text-emerald-600">{d.nowLabel}</p>
        <p className="mt-0.5 text-sm sm:text-base leading-snug">{d.now}</p>
      </div>
    </DemoCard>
  );
}

const FIT: Record<string, string> = { "Strong fit": "bg-emerald-500/15 text-emerald-600", "Good fit": "bg-accent/15 text-accent", "Worth a try": "bg-muted text-muted-foreground" };
function MatchDemo() {
  const d = C.matchDemo;
  return (
    <DemoCard label={d.label}>
      <p className="demo-step inline-flex rounded-full border border-border px-3 py-1.5 text-sm font-semibold" style={at(0.1)}>{d.query}</p>
      <ul className="space-y-2">
        {d.funds.map((f, i) => (
          <li key={f.name} className="demo-step rounded-xl border border-border/60 bg-background p-3" style={at(0.7 + i * 0.6)}>
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm sm:text-base font-semibold">{f.name}</p>
              <span className={cn("shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold", FIT[f.fit])}>{f.fit}</span>
            </div>
            <p className="mt-1 text-sm text-muted-foreground leading-snug">{f.why}</p>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">{d.foot}</p>
    </DemoCard>
  );
}

const DEMOS: Record<string, ReactNode> = { pitch: <PitchExample />, deck: <DeckDemo />, match: <MatchDemo /> };

export function HowItWorks() {
  return (
    <section id="how-it-works" className={`${SECTION} ${TINTED}`} aria-labelledby="how-title" data-testid="how-it-works">
      <div className="max-w-6xl mx-auto">
        <SectionHead id="how-title" kicker={C.kicker} title={C.heading} sub={C.sub} />
        <ol className="space-y-12 md:space-y-24">
          {C.rows.map((r, i) => (
            <li key={r.key} className="grid gap-6 md:grid-cols-2 md:items-center md:gap-14" data-testid={`how-${r.key}`}>
              <div className={cn("min-w-0", i % 2 === 1 && "md:order-2")}>
                <h3 className="text-2xl md:text-3xl font-semibold tracking-tight leading-tight"><span aria-hidden className="text-accent">{r.n}. </span>{r.title}</h3>
                <p className="mt-3 text-muted-foreground md:text-lg leading-relaxed">{r.body}</p>
                <ul className="mt-4 space-y-2 hidden sm:block">
                  {r.points.map((p) => <li key={p} className="flex gap-2 text-sm md:text-base"><Check className="mt-1 h-4 w-4 shrink-0 text-accent" />{p}</li>)}
                </ul>
                <Link to={r.href} className="mt-3 inline-flex min-h-[44px] items-center gap-1.5 font-semibold text-accent">{r.cta} <ArrowRight className="h-4 w-4" /></Link>
              </div>
              <div className="min-w-0">{DEMOS[r.key]}</div>
            </li>
          ))}
        </ol>
        <p className="mt-10 text-sm md:text-base text-muted-foreground">{C.more} <Link to="/tools" className="inline-flex min-h-[40px] items-center font-semibold text-accent underline">{C.moreCta}</Link></p>
      </div>
    </section>
  );
}
