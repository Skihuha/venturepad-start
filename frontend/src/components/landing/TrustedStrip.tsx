// ── "Trusted by": a small band of logos that drifts sideways ─────────────────
// Logos are businesses the team confirmed (TRUSTED_BY in content/g-copy.ts).
// The set is drawn twice so the loop is seamless; the copy is hidden from screen
// readers. It pauses on hover, focus or touch, and stands still with reduced motion.
// The band uses the page's own background, and each logo is shown as a one-colour
// silhouette in the text colour (light on dark, charcoal on light) so it blends in.
import { G_LANDING, TRUSTED_BY, TRUSTED_QUOTES } from "@/content/g-copy";

function Logos({ hidden }: { hidden?: boolean }) {
  return (
    <ul className="flex shrink-0 items-center gap-12 md:gap-20 pr-12 md:pr-20" aria-hidden={hidden || undefined}>
      {TRUSTED_BY.map((b) => (
        <li key={b.name} className="flex h-14 md:h-16 items-center">
          <img src={b.logo} alt={hidden ? "" : b.name} width={b.w} height={b.h} loading="lazy" decoding="async"
            className="h-full w-auto max-w-[8.5rem] md:max-w-[10rem] object-contain opacity-60 brightness-0 dark:invert dark:opacity-70 transition-opacity group-hover/marquee:opacity-90" />
        </li>
      ))}
    </ul>
  );
}

export function TrustedStrip() {
  return (
    <section className="py-6 md:py-8 border-y border-border/40" aria-labelledby="trusted-title" data-testid="trusted-by">
      <div className="max-w-6xl mx-auto px-4 md:px-6 flex flex-col md:flex-row md:items-center gap-4 md:gap-10">
        <h2 id="trusted-title" className="shrink-0 text-xs font-bold uppercase tracking-[0.18em] text-muted-foreground">{G_LANDING.trustedBy.label}</h2>
        <div className="vp-marquee group/marquee min-w-0 flex-1 overflow-hidden" tabIndex={0} aria-label={`${G_LANDING.trustedBy.label}: ${TRUSTED_BY.map((b) => b.name).join(", ")}`}>
          <div className="vp-marquee-track flex w-max">
            <Logos />
            <Logos hidden />
          </div>
        </div>
      </div>
      {TRUSTED_QUOTES.length > 0 && (
        <div className="max-w-6xl mx-auto px-4 md:px-6 mt-6 grid gap-4 md:grid-cols-2">
          {TRUSTED_QUOTES.map((q) => (
            <figure key={q.name} className="rounded-xl border border-border/60 bg-card/50 p-5">
              <blockquote className="font-semibold leading-snug">“{q.quote}”</blockquote>
              <figcaption className="mt-3 text-sm text-muted-foreground">{q.name}, {q.role}, {q.business}</figcaption>
            </figure>
          ))}
        </div>
      )}
    </section>
  );
}
