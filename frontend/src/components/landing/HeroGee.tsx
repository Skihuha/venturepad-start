// ── MyGee in the hero (larger screens): stands, looks around, walks a little ──
// A small loop of timers moves MyGee between two spots: stand, walk, stand, turn,
// walk back. The walk itself is CSS (g.css "walk"); the travel is a CSS
// transition on transform. Click (or Enter) and MyGee stops, faces you and nods.
// Nothing runs off screen, in a hidden tab, or when reduced motion is asked for.
// Phones don't render this at all (the hero shows no giraffe there).
import { useEffect, useRef, useState } from "react";
import { GCharacter } from "@/components/g/GCharacter";
import { useReducedMotion } from "@/hooks/use-reduced-motion";

const WALK_MS = 4200;
const TURN_MS = 380;
// Each step: what MyGee does, then how long until the next step.
type Step = { at: "home" | "away"; face: 1 | -1; walking: boolean; ms: number };
const LOOP: Step[] = [
  { at: "home", face: 1, walking: false, ms: 6000 },  // stand, look around
  { at: "away", face: 1, walking: true, ms: WALK_MS }, // walk forward (left)
  { at: "away", face: 1, walking: false, ms: 4500 },
  { at: "away", face: -1, walking: false, ms: 900 },   // turn round
  { at: "home", face: -1, walking: true, ms: WALK_MS }, // walk back
  { at: "home", face: -1, walking: false, ms: 1200 },
  { at: "home", face: 1, walking: false, ms: 600 },    // turn to face the page again
];

export function HeroGee({ title }: { title: string }) {
  const reduced = useReducedMotion();
  const wrap = useRef<HTMLDivElement>(null);
  const mover = useRef<HTMLButtonElement>(null);
  const [step, setStep] = useState(0);
  const [onScreen, setOnScreen] = useState(true);
  const [visibleTab, setVisibleTab] = useState(true);
  const [greet, setGreet] = useState(0); // >0 while saying hello
  const [frozenX, setFrozenX] = useState<string | null>(null);
  const [desktop] = useState(() => typeof window !== "undefined" && !!window.matchMedia?.("(min-width: 768px)").matches);

  useEffect(() => {
    const el = wrap.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setOnScreen(e.isIntersecting));
    io.observe(el);
    const vis = () => setVisibleTab(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", vis);
    return () => { io.disconnect(); document.removeEventListener("visibilitychange", vis); };
  }, []);

  const running = desktop && !reduced && onScreen && visibleTab && !greet;
  useEffect(() => {
    if (!running) return;
    const t = window.setTimeout(() => setStep((s) => (s + 1) % LOOP.length), LOOP[step].ms);
    return () => window.clearTimeout(t);
  }, [running, step]);

  // Saying hello: stop where MyGee is, face the visitor, nod, then carry on.
  useEffect(() => {
    if (!greet) return;
    // Then carry on with the same step, so an interrupted walk finishes on foot.
    const t = window.setTimeout(() => { setGreet(0); setFrozenX(null); }, 2200);
    return () => window.clearTimeout(t);
  }, [greet]);
  const hello = () => {
    if (reduced) return;
    const el = mover.current;
    if (el) setFrozenX(new DOMMatrixReadOnly(getComputedStyle(el).transform).m41 + "px");
    setGreet(Date.now());
  };

  const cur = LOOP[step];
  const walking = cur.walking && running;
  const x = frozenX ?? (cur.at === "away" && !reduced ? "var(--g-walk)" : "0px");
  return (
    <div ref={wrap} className="hidden md:flex justify-end md:w-[19rem] lg:w-[27rem] [--g-walk:-5rem] lg:[--g-walk:-12rem]">
      <button
        ref={mover}
        type="button"
        onClick={hello}
        aria-label={`${title}. Say hello to MyGee`}
        className="rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
        style={{
          transform: `translateX(${x})`,
          transition: frozenX || reduced ? "none" : `transform ${WALK_MS}ms linear`,
        }}
      >
        <span className="block" style={{ transform: `scaleX(${cur.face})`, transition: reduced ? "none" : `transform ${TURN_MS}ms ease-in-out` }}>
          <GCharacter
            pose={greet ? "acknowledging" : "standing"}
            size="xl"
            animation={walking ? "walk" : "idle"}
            interactive={!walking && !greet}
            reaction={greet ? "nod" : null}
            reactionKey={greet}
          />
        </span>
      </button>
    </div>
  );
}
