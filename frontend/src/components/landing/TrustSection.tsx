// ── Trust: how it works underneath, and live numbers only ───────────────────
// Logos are businesses the team confirmed (TRUSTED_BY in content/g-copy.ts).
// Numbers come from public_stats() / live queries; "—" while unknown.
import { Database, Lock, Search, Target } from "@/components/icons";
import { G_LANDING, TRUSTED_BY } from "@/content/g-copy";
import { SectionHead } from "./landing-ui";

const C = G_LANDING.trust;
const ICONS = [Lock, Target, Search, Database];

export function TrustSection({ counts }: { counts: { v: string; l: string }[] }) {
  return (
    <section id="trust" className="scroll-mt-20 px-4 md:px-6 py-16 md:py-24 border-t border-border/40 bg-secondary/10" aria-labelledby="trust-title" data-testid="trust">
      <div className="max-w-6xl mx-auto">
        <SectionHead id="trust-title" kicker={C.kicker} title={C.heading} />
        <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">{C.trustedHeading}</h3>
        {/* White tiles so dark and colour logos read the same in both themes. */}
        <ul className="mt-3 mb-10 grid grid-cols-2 sm:grid-cols-4 gap-3" data-testid="trusted-by">
          {TRUSTED_BY.map((b) => (
            <li key={b.name} className="flex items-center justify-center rounded-xl border border-border/60 bg-white px-4 py-3 h-24 md:h-28">
              <img src={b.logo} alt={b.name} width={b.w} height={b.h} loading="lazy" decoding="async"
                className="max-h-full max-w-full w-auto h-auto object-contain" />
            </li>
          ))}
        </ul>
        <div className="grid gap-3 sm:grid-cols-2">
          {C.blocks.map((b, i) => {
            const Icon = ICONS[i % ICONS.length];
            return (
              <div key={b.title} className="rounded-2xl border border-border/60 bg-background p-5 md:p-6">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent/10 text-accent"><Icon className="h-5 w-5" /></span>
                <h3 className="mt-3 text-lg font-bold">{b.title}</h3>
                <p className="mt-1.5 text-sm text-muted-foreground leading-relaxed">{b.body}</p>
              </div>
            );
          })}
        </div>
        <h3 className="mt-10 text-sm font-bold uppercase tracking-wide text-muted-foreground">{C.liveHeading}</h3>
        <dl className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-4" data-testid="live-counts">
          {counts.map((s) => (
            <div key={s.l} className="rounded-xl border border-border/60 bg-background px-3 py-4">
              <dt className="sr-only">{s.l}</dt>
              <dd className="text-2xl sm:text-3xl font-black tabular-nums">{s.v}</dd>
              <dd className="mt-1 text-xs leading-tight text-muted-foreground">{s.l}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-6 text-xs text-muted-foreground max-w-3xl">{C.disclaimer}</p>
      </div>
    </section>
  );
}
