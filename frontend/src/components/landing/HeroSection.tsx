// ── Homepage hero: the headline and the CTA come first; MyGee walks beside them ──
// over the original moving network background.
import { lazy, Suspense, useState } from "react";
import { Link } from "react-router-dom";
import { useTheme } from "@/lib/theme";
import { ArrowRight, ChevronDown, Gift, ShieldCheck } from "@/components/icons";
import { HeroGee } from "./HeroGee";
import { trackEvent } from "@/lib/funnel";
import { useMatchHref } from "@/lib/match-start";
import { G_LANDING } from "@/content/g-copy";
import { CTA_PRIMARY, CTA_SECONDARY } from "./landing-ui";
import { SavannaPattern } from "./SavannaPattern";

const C = G_LANDING.hero;

// The moving network from the original homepage. three.js is heavy, so it loads after
// the page is up, and only on larger screens with motion allowed and data to spare.
// Faded on the left, where the headline and buttons are, so it never sits behind text.
const HERO_MASK = {
  maskImage: "linear-gradient(to right, transparent 0%, transparent 45%, rgba(0,0,0,0.5) 65%, black 85%)",
  WebkitMaskImage: "linear-gradient(to right, transparent 0%, transparent 45%, rgba(0,0,0,0.5) 65%, black 85%)",
} as const;
const WovenCanvas = lazy(() => import("@/components/ui/woven-light-hero").then((m) => ({ default: m.WovenCanvas })));

export function HeroSection() {
  const matchHref = useMatchHref();
  const { resolved: theme } = useTheme();
  const [richHero] = useState(() => typeof window !== "undefined"
    && window.matchMedia?.("(min-width: 768px)").matches
    && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    && !(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData);
  return (
    <section className="relative pt-24 pb-10 md:pt-36 md:pb-16 px-4 md:px-6 overflow-hidden" aria-labelledby="hero-title">
      <div aria-hidden className="pointer-events-none absolute inset-0"
        style={{ background: "radial-gradient(60% 50% at 30% 0%, hsl(var(--accent) / 0.14), transparent 70%), radial-gradient(40% 40% at 90% 40%, hsl(var(--primary) / 0.08), transparent 70%)" }} />
      {/* A faint savanna (acacias, grass, hills), strongest at the bottom. */}
      <SavannaPattern className="opacity-[0.05] dark:opacity-[0.06] [mask-image:linear-gradient(to_bottom,transparent,black_60%)]" />
      {/* The moving network: drifts, and pushes away from the mouse. Behind everything. */}
      {richHero && (
        <Suspense fallback={null}>
          <div aria-hidden className="pointer-events-none absolute inset-0 z-0" style={HERO_MASK}>
            <WovenCanvas key={theme} dark={theme === "dark"} className="pointer-events-none absolute inset-0 opacity-45 md:opacity-70" />
          </div>
        </Suspense>
      )}
      <div className="relative max-w-6xl mx-auto grid md:grid-cols-[minmax(0,1fr)_auto] items-end gap-8 lg:gap-16">
        <div className="min-w-0">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-border/60 bg-card/50 px-3 py-1.5 text-xs font-semibold text-muted-foreground">
              <ShieldCheck className="h-3.5 w-3.5 text-accent shrink-0" /> {C.kicker}
            </p>
          </div>
          <p className="mt-6 text-xs sm:text-sm font-bold uppercase tracking-[0.2em] text-accent">{C.greeting}</p>
          <h1 id="hero-title" className="mt-2 text-[2.125rem] leading-[1.08] sm:text-5xl lg:text-6xl font-extrabold tracking-tight">
            {C.headline} <span className="text-accent">{C.headlineAccent}</span>
          </h1>
          <p className="mt-5 text-lg sm:text-xl md:text-2xl font-semibold leading-snug max-w-2xl">{C.sub}</p>
          <div className="mt-8 flex flex-col sm:flex-row gap-3">
            <Link to={matchHref} onClick={() => trackEvent("match_cta", { place: "hero" })} className={CTA_PRIMARY} data-testid="hero-match">{C.primaryCta} <ArrowRight className="h-5 w-5" /></Link>
            <Link to="/agent0" className={CTA_SECONDARY} data-testid="hero-dna">{C.secondaryCta}</Link>
          </div>
          <p className="mt-3 text-sm text-muted-foreground">{C.note}</p>
          <p className="mt-4 inline-flex items-center gap-2 rounded-full border border-accent/40 bg-accent/10 px-3 py-1.5 text-sm font-semibold" data-testid="hero-gift">
            <Gift className="h-4 w-4 text-accent shrink-0" /> {C.gift}
          </p>
          {/* Phones: a gentle nudge to scroll on. */}
          <a href="#trusted-title" aria-label="Scroll to see more" className="md:hidden mt-6 mx-auto flex h-11 w-11 items-center justify-center rounded-full border border-border/70 bg-card/70 text-accent animate-bounce motion-reduce:animate-none">
            <ChevronDown className="h-5 w-5" />
          </a>
        </div>
        {/* Larger screens: MyGee stands, looks around and walks a few steps. Phones: no giraffe here. */}
        <HeroGee title={C.artLabel} />
      </div>
    </section>
  );
}
