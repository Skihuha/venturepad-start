// ── The gap between finding investors and being ready for them ──────────────
import { G_LANDING } from "@/content/g-copy";
import { GCharacter } from "@/components/g/GCharacter";
import { GSpeechBubble } from "@/components/g/GSpeechBubble";
import { useGVisibility } from "@/hooks/use-g-visibility";

const C = G_LANDING.problem;

export function ProblemSection() {
  const { ref, visible } = useGVisibility<HTMLElement>({ threshold: 0.4, once: true });
  return (
    <section ref={ref} className="px-4 md:px-6 py-16 md:py-24" aria-labelledby="problem-title" data-testid="problem">
      <div className="max-w-6xl mx-auto grid gap-10 md:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)] md:items-center">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-accent">{C.kicker}</p>
          <h2 id="problem-title" className="mt-3 text-3xl md:text-5xl font-extrabold tracking-tight leading-[1.1]">{C.heading}</h2>
          <p className="mt-5 text-muted-foreground md:text-lg max-w-2xl leading-relaxed">{C.body}</p>
          <ul className="mt-6 grid gap-2 sm:grid-cols-3">
            {C.checks.map((q) => (
              <li key={q} className="rounded-xl border border-border/60 bg-card/50 p-4 text-sm font-semibold">{q}</li>
            ))}
          </ul>
        </div>
        <div className="flex items-end gap-3 min-w-0">
          <GCharacter pose={visible ? "reviewing" : "standing"} size="md" className="h-36 md:h-56" />
          <GSpeechBubble message={C.speech} avatar={false} placement="none" className="flex-1 mb-6" />
        </div>
      </div>
    </section>
  );
}
