// ── How it works: three steps, each naming the tools it uses ────────────────
import { Link } from "react-router-dom";
import { G_LANDING } from "@/content/g-copy";
import { SECTION, SectionHead, TINTED } from "./landing-ui";

const C = G_LANDING.howItWorks;

export function HowItWorks() {
  return (
    <section id="how-it-works" className={`${SECTION} ${TINTED}`} aria-labelledby="how-title" data-testid="how-it-works">
      <div className="max-w-6xl mx-auto">
        <SectionHead id="how-title" kicker={C.kicker} title={C.heading} sub={C.sub} />
        <ol className="grid gap-3 md:gap-4 md:grid-cols-3">
          {C.steps.map((s) => (
            <li key={s.n} className="relative rounded-2xl border border-border/60 bg-card/40 p-4 md:p-6">
              <div className="flex items-center gap-3 md:block">
                <span aria-hidden className="font-display text-4xl md:text-5xl font-extrabold text-accent leading-none">{s.n}</span>
                <h3 className="md:mt-3 text-lg md:text-xl font-bold leading-snug">{s.title}</h3>
              </div>
              <p className="mt-2 text-sm text-muted-foreground leading-relaxed">{s.body}</p>
              <ul className="mt-3 flex flex-wrap gap-2">
                {s.tools.map((t) => (
                  <li key={t.href}>
                    <Link to={t.href} className="inline-flex items-center min-h-[40px] rounded-full border border-accent/40 bg-accent/10 px-3 text-sm font-semibold hover:bg-accent/20 transition-colors">
                      {t.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
        <p className="mt-6 text-sm text-muted-foreground">{C.more} <Link to="/tools" className="inline-flex min-h-[40px] items-center font-bold text-accent underline">{C.moreCta}</Link></p>
      </div>
    </section>
  );
}
