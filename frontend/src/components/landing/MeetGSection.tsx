// ── Meet G: who G is and what G won't do ─────────────────────────────────────
import { G_LANDING } from "@/content/g-copy";
import { G_PERSONA } from "@/config/g-persona";
import { GCharacter } from "@/components/g/GCharacter";
import { GSpeechBubble } from "@/components/g/GSpeechBubble";
import { useGVisibility } from "@/hooks/use-g-visibility";

const C = G_LANDING.meetG;

export function MeetGSection() {
  // G looks out while the section scrolls in, then turns thoughtful once it's in view.
  const { ref, visible } = useGVisibility<HTMLElement>({ threshold: 0.4, once: true });
  return (
    <section ref={ref} id="meet-g" className="scroll-mt-20 px-4 md:px-6 py-16 md:py-24 border-t border-border/40 bg-secondary/10" aria-labelledby="meet-g-title" data-testid="meet-g">
      <div className="max-w-6xl mx-auto grid gap-8 md:grid-cols-[auto_minmax(0,1fr)] md:items-center md:gap-14">
        <div className="flex justify-center md:justify-start">
          <GCharacter pose={visible ? "thinking" : "standing"} size="lg" className="h-48 md:h-80" title={C.artLabel} />
        </div>
        <div className="min-w-0 space-y-5">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-accent">{C.kicker} · “{G_PERSONA.name}” is said “{G_PERSONA.pronunciation}”</p>
          <h2 id="meet-g-title" className="text-3xl md:text-5xl font-extrabold tracking-tight leading-[1.1]">{C.heading}</h2>
          <GSpeechBubble message={C.speech} avatar={false} placement="none" />
          <p className="text-lg font-semibold">{C.statement}</p>
          <ul className="grid gap-2">
            {C.howItWorks.map((t) => (
              <li key={t} className="flex gap-2.5 text-muted-foreground"><span aria-hidden className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />{t}</li>
            ))}
          </ul>
          <p className="text-sm font-bold tracking-wide">{G_PERSONA.tagline}</p>
        </div>
      </div>
    </section>
  );
}
