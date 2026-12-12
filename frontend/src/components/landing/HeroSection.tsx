// ── Homepage hero: the headline and the CTA come first; Gee stands beside them ─
// over the original moving network background.
import { lazy, Suspense, useState } from "react";
import { Link } from "react-router-dom";
import { useTheme } from "@/lib/theme";
import { ArrowRight, Gift, ShieldCheck } from "@/components/icons";
import { GCharacter } from "@/components/g/GCharacter";
import { G_LANDING } from "@/content/g-copy";
import { CTA_PRIMARY, CTA_SECONDARY } from "./landing-ui";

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
  const { resolved: theme } = useTheme();
  const [richHero] = useState(() => typeof window !== "undefined"
    && window.matchMedia?.("(min-width: 768px)").matches
    && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    && !(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData);
  return (
    <section className="relative pt-24 pb-10 md:pt-36 md:pb-16 px-4 md:px-6 overflow-hidden" aria-labelledby="hero-title">
      <div aria-hidden className="pointer-events-none absolute inset-0"
        style={{ background: "radial-gradient(60% 50% at 30% 0%, hsl(var(--accent) / 0.14), transparent 70%), radial-gradient(40% 40% at 90% 40%, hsl(var(--primary) / 0.08), transparent 70%)" }} />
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
          <div className="flex items-end justify-between gap-3">
            <p className="inline-flex items-center gap-2 rounded-full border border-border/60 bg-card/50 px-3 py-1.5 text-xs font-semibold text-muted-foreground">
              <ShieldCheck className="h-3.5 w-3.5 text-accent shrink-0" /> {C.kicker}
            </p>
            {/* Phones: a small, still Gee. */}
            <GCharacter pose="standing" size="sm" className="md:hidden h-28 -mb-2" title={C.artLabel} />
          </div>
          <h1 id="hero-title" className="mt-5 text-[2.5rem] leading-[1.05] sm:text-6xl lg:text-7xl font-extrabold tracking-tight">
            {C.headline.replace(" the pitch.", "")} <span className="text-accent">the pitch.</span>
          </h1>
          <p className="mt-5 text-lg sm:text-xl md:text-2xl font-semibold leading-snug max-w-2xl">{C.sub}</p>
          <div className="mt-8 flex flex-col sm:flex-row gap-3">
            <Link to="/agent0" className={CTA_PRIMARY} data-testid="hero-dna">{C.primaryCta} <ArrowRight className="h-5 w-5" /></Link>
            <a href="#tools" className={CTA_SECONDARY}>{C.secondaryCta}</a>
          </div>
          <p className="mt-3 text-sm text-muted-foreground">{C.note}</p>
          <p className="mt-4 inline-flex items-center gap-2 rounded-full border border-accent/40 bg-accent/10 px-3 py-1.5 text-sm font-semibold" data-testid="hero-gift">
            <Gift className="h-4 w-4 text-accent shrink-0" /> {C.gift}
          </p>
        </div>
        {/* Larger screens: full-body Gee looking out to the horizon. Enters once; head follows the mouse a little. */}
        <div className="hidden md:flex justify-center pr-2 lg:pr-8">
          <GCharacter pose="standing" size="xl" animation="enter" interactive title={C.artLabel} className="g-anim-idle" />
        </div>
      </div>
    </section>
  );
}
