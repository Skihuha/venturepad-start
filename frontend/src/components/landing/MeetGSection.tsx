// ── Meet MyGee: who MyGee is, in MyGee's own words ────────────────────────────────
import { G_LANDING } from "@/content/g-copy";
import { G_PERSONA } from "@/config/g-persona";
import { GCharacter } from "@/components/g/GCharacter";
import { useGVisibility } from "@/hooks/use-g-visibility";
import { SECTION, TINTED } from "./landing-ui";

const C = G_LANDING.meetG;

export function MeetGSection() {
  // MyGee looks out while the section scrolls in, then turns thoughtful once it's in view.
  const { ref, visible } = useGVisibility<HTMLElement>({ threshold: 0.4, once: true });
  return (
    <section ref={ref} id="meet-g" className={`${SECTION} ${TINTED}`} aria-labelledby="meet-g-title" data-testid="meet-g">
      <div className="max-w-6xl mx-auto grid gap-8 md:grid-cols-[auto_minmax(0,1fr)] md:items-center md:gap-16">
        <div className="flex justify-center md:justify-start">
          <GCharacter pose={visible ? "thinking" : "standing"} size="xl" className="h-56 md:h-[26rem]" title={C.artLabel} />
        </div>
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-accent">{C.kicker}</p>
          <h2 id="meet-g-title" className="mt-3 text-3xl md:text-5xl font-extrabold tracking-tight leading-[1.1]">{C.heading.split(/(?<=\.) /).map((s, i) => <span key={s}>{i > 0 && " "}<span className="inline-block">{s}</span></span>)}</h2>
          <blockquote className="mt-6 border-l-4 border-accent pl-5 text-xl md:text-3xl font-semibold leading-snug">
            “{C.speech}”
          </blockquote>
          <p className="mt-6 text-lg text-muted-foreground max-w-2xl">{C.statement}</p>
          <p className="mt-5 text-sm font-bold tracking-wide">{G_PERSONA.tagline}</p>
        </div>
      </div>
    </section>
  );
}
