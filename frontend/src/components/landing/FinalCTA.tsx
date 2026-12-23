// ── Final call: MyGee faces the visitor ─────────────────────────────────────────
import { Link } from "react-router-dom";
import { ArrowRight } from "@/components/icons";
import { trackEvent } from "@/lib/funnel";
import { useMatchHref } from "@/lib/match-start";
import { G_LANDING } from "@/content/g-copy";
import { GCharacter } from "@/components/g/GCharacter";
import { CTA_PRIMARY, CTA_SECONDARY } from "./landing-ui";

const C = G_LANDING.finalCta;

export function FinalCTA() {
  const matchHref = useMatchHref();
  return (
    <section className="px-4 md:px-6 py-12 md:py-20" aria-labelledby="final-title">
      <div className="max-w-5xl mx-auto rounded-3xl border border-border/60 p-5 sm:p-8 md:p-14 grid gap-6 md:grid-cols-[minmax(0,1fr)_auto] md:items-end"
        style={{ background: "radial-gradient(80% 80% at 30% 0%, hsl(var(--accent) / 0.14), transparent 70%)" }}>
        <div className="min-w-0 text-center md:text-left">
          <h2 id="final-title" className="text-3xl md:text-5xl font-extrabold tracking-tight leading-[1.1]">{C.heading}</h2>
          <p className="mt-4 text-muted-foreground md:text-lg">{C.sub}</p>
          <div className="mt-8 flex flex-col sm:flex-row justify-center md:justify-start gap-3">
            <Link to={matchHref} onClick={() => trackEvent("match_cta", { place: "final" })} className={`${CTA_PRIMARY} max-sm:px-3`}>{G_LANDING.hero.primaryCta} <ArrowRight className="h-5 w-5" /></Link>
            <Link to="/agent0" className={CTA_SECONDARY}>{G_LANDING.hero.secondaryCta}</Link>
          </div>
        </div>
        <div className="flex justify-center">
          <GCharacter pose="acknowledging" size="md" className="h-32 md:h-52" title={C.artLabel} />
        </div>
      </div>
    </section>
  );
}
