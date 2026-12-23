// ── The gap between finding investors and being ready for them ──────────────
// Words only: MyGee appears in the hero, Meet MyGee and the closing call, not here.
import { G_LANDING } from "@/content/g-copy";
import { SECTION } from "./landing-ui";

const C = G_LANDING.problem;

export function ProblemSection() {
  return (
    <section className={SECTION} aria-labelledby="problem-title" data-testid="problem">
      <div className="max-w-4xl mx-auto">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-accent">{C.kicker}</p>
        <h2 id="problem-title" className="mt-3 text-3xl md:text-5xl font-extrabold tracking-tight leading-[1.1]">{C.heading}</h2>
        <p className="mt-5 text-muted-foreground md:text-lg max-w-2xl leading-relaxed">{C.body}</p>
        <p className="mt-5 text-lg md:text-xl font-bold text-accent max-w-2xl">{C.lead}</p>
      </div>
    </section>
  );
}
