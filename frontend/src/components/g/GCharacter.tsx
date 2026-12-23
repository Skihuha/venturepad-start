// ── GCharacter: MyGee, drawn in any pose ─────────────────────────────────────────
// One inline SVG built from the logo giraffe's outline (g-art.ts) wearing a real
// giraffe coat (g-coat.ts: patches, mane, horn tips, muzzle, hooves). Poses only
// turn the head and neck; the walk and run loops swing the legs. All motion
// is CSS (styles/g.css) on transform/opacity: no animation library, no React
// state per frame. Decorative by default (aria-hidden); pass `title` when the
// picture itself carries meaning.
import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { gMotionVars } from "@/config/g-motion";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { G_EYES, G_GROUND_Y, G_PATHS as P, G_VIEWBOX } from "./g-art";
import { G_COAT as C } from "./g-coat";
import "@/styles/g.css";

export type GPose = "standing" | "thinking" | "reviewing" | "acknowledging" | "running";
export type GSize = "xs" | "sm" | "md" | "lg" | "xl";
export type GAnimation = "none" | "enter" | "idle" | "run" | "walk";
export type GReactionMove = "nod" | "tilt" | "look";

export interface GCharacterProps {
  pose?: GPose;
  size?: GSize;
  /** "enter": fade up once. "idle": blink, neck sway, tail swish (landing hero only).
   *  "run": running loop (loading). "walk": walking loop (landing hero, while it walks). */
  animation?: GAnimation;
  /** Head follows the cursor a little. Desktop pointer only; off for touch and reduced motion. */
  interactive?: boolean;
  /** Force still artwork (also automatic when the system asks for reduced motion). */
  reducedMotion?: boolean;
  /** Draw the ground line (loading). */
  ground?: boolean;
  /** One short movement for a real event; change `reactionKey` to replay. */
  reaction?: GReactionMove | null;
  reactionKey?: string | number;
  /** Accessible name. Omit for decorative use. */
  title?: string;
  className?: string;
}

const SIZE: Record<GSize, string> = {
  xs: "h-12",
  sm: "h-24",
  md: "h-40",
  lg: "h-56 md:h-72",
  xl: "h-60 md:h-[26rem]",
};

const finePointer = () => typeof window !== "undefined" && !!window.matchMedia?.("(hover: hover) and (pointer: fine)").matches;

export function GCharacter({
  pose = "standing", size = "md", animation = "none", interactive = false, reducedMotion,
  ground = false, reaction = null, reactionKey, title, className,
}: GCharacterProps) {
  const ref = useRef<SVGSVGElement>(null);
  const systemReduced = useReducedMotion();
  const still = reducedMotion ?? systemReduced;
  const running = (pose === "running" || animation === "run") && !still;
  const walking = animation === "walk" && !still && !running;
  const loops = running || walking || (animation === "idle" && !still);
  const [offscreen, setOffscreen] = useState(false);

  // Pause looping animations when off screen.
  useEffect(() => {
    const el = ref.current;
    if (!loops || !el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setOffscreen(!e.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, [loops]);

  // Cursor-aware head: writes two CSS variables, throttled to one update per frame.
  useEffect(() => {
    const el = ref.current;
    if (!interactive || still || !el || !finePointer()) return;
    let frame = 0;
    let last: PointerEvent | null = null;
    const apply = () => {
      frame = 0;
      if (!last) return;
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width * 0.25, cy = r.top + r.height * 0.15;
      const x = Math.max(-1, Math.min(1, (last.clientX - cx) / (window.innerWidth / 2)));
      const y = Math.max(-1, Math.min(1, (last.clientY - cy) / (window.innerHeight / 2)));
      el.style.setProperty("--g-look-x", x.toFixed(3));
      el.style.setProperty("--g-look-y", y.toFixed(3));
    };
    const on = (e: PointerEvent) => { if (e.pointerType !== "mouse") return; last = e; if (!frame) frame = requestAnimationFrame(apply); };
    window.addEventListener("pointermove", on, { passive: true });
    return () => {
      window.removeEventListener("pointermove", on);
      if (frame) cancelAnimationFrame(frame);
      el.style.removeProperty("--g-look-x");
      el.style.removeProperty("--g-look-y");
    };
  }, [interactive, still]);

  const uid = `g${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const shownPose: GPose = pose === "running" && still ? "standing" : pose;
  const facing = shownPose === "acknowledging";

  return (
    <svg
      ref={ref}
      key={reaction ? `${reaction}-${reactionKey ?? ""}` : undefined}
      viewBox={G_VIEWBOX}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
      className={cn(
        "g-char w-auto shrink-0 select-none",
        SIZE[size],
        `g-pose-${shownPose}`,
        running && "g-anim-run",
        walking && "g-anim-walk g-anim-idle",
        animation === "idle" && "g-anim-idle",
        animation === "enter" && "g-enter",
        reaction && !still && `g-react-${reaction}`,
        offscreen && "g-paused",
        still && "g-still",
        className,
      )}
      style={{ ...gMotionVars, aspectRatio: "112 / 210" } as CSSProperties}
      data-testid="g-character"
      data-pose={shownPose}
    >
      {(ground || running) && (
        <g aria-hidden>
          <line className="g-ground-line" x1={-4} x2={108} y1={G_GROUND_Y} y2={G_GROUND_Y} strokeWidth={0.8} strokeLinecap="round" />
          {running && (
            <g className="g-ground-dash">
              {[0, 24, 48, 72, 96, 120].map((x) => (
                <line key={x} className="g-ground-line" x1={x} x2={x + 8} y1={G_GROUND_Y + 2.4} y2={G_GROUND_Y + 2.4} strokeWidth={0.8} strokeLinecap="round" />
              ))}
            </g>
          )}
        </g>
      )}
      <GDefs id={uid} />
      <g className="g-body">
        <g className="g-part g-tail">
          <path d={P.tail} fill="none" className="g-tail-line" strokeWidth={1.3} strokeLinecap="round" />
          <path d={P.tuft} className="g-dark" />
        </g>
        <GLeg k="legRF" cls="g-leg-rf g-far" uid={uid} />
        <GLeg k="legFF" cls="g-leg-ff g-far" uid={uid} />
        <path d={P.torso} className="g-coat" />
        <Patches d={C.torso} />
        <g className="g-part g-neck">
          <GNeck />
          <g className="g-part g-head">
            <GHead facing={facing} />
          </g>
        </g>
        <GLeg k="legRN" cls="g-leg-rn" uid={uid} />
        <GLeg k="legFN" cls="g-leg-fn" uid={uid} />
      </g>
      {/* Props: shown by pose (CSS), kept minimal. */}
      <g className="g-part g-prop g-prop-think" aria-hidden>
        <circle className="g-accent" cx={36} cy={27} r={1.1} />
        <circle className="g-accent" cx={39.6} cy={23.2} r={1.5} />
        <circle className="g-accent" cx={44} cy={18.8} r={2} />
      </g>
      <g className="g-part g-prop g-prop-doc" aria-hidden>
        <rect x={3} y={44} width={15} height={19} rx={1.6} style={{ fill: "hsl(var(--background))" }} stroke="currentColor" strokeWidth={0.9} />
        <line className="g-accent-stroke" x1={6} x2={15} y1={49} y2={49} strokeWidth={1.2} strokeLinecap="round" />
        <line x1={6} x2={14} y1={53} y2={53} stroke="currentColor" strokeWidth={0.8} strokeLinecap="round" />
        <line x1={6} x2={12} y1={56.5} y2={56.5} stroke="currentColor" strokeWidth={0.8} strokeLinecap="round" />
      </g>
    </svg>
  );
}

// ── The parts, shared with GAvatar ──────────────────────────────────────────

function Patches({ d }: { d: readonly [string, string] }) {
  return (
    <>
      <path d={d[0]} className="g-patch-a" />
      <path d={d[1]} className="g-patch-b" />
    </>
  );
}

/** Gradients need ids unique to each drawing on the page. */
function GDefs({ id }: { id: string }) {
  return (
    <defs>
      {/* Legs fade from the coat to cream towards the hooves, like a real giraffe's. */}
      <linearGradient id={`${id}-leg`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0.45" style={{ stopColor: "hsl(var(--g-coat))" }} />
        <stop offset="0.86" style={{ stopColor: "hsl(var(--g-cream))" }} />
      </linearGradient>
    </defs>
  );
}

function GLeg({ k, cls, uid }: { k: "legFN" | "legFF" | "legRN" | "legRF"; cls: string; uid: string }) {
  return (
    <g className={`g-part g-leg ${cls}`}>
      {/* The full outline sets the pivot (fill-box); only the trimmed base is painted. */}
      <path d={P[k]} fill="none" />
      <path d={C[`${k}Base`]} style={{ fill: `url(#${uid}-leg)` }} />
      <Patches d={C[k]} />
      <path d={C[`${k}Hoof`]} className="g-dark" />
    </g>
  );
}

export function GNeck() {
  return (
    <>
      <path d={P.neck} fill="none" />
      <path d={C.neckBase} className="g-coat" />
      <Patches d={C.neck} />
      <path d={C.mane} className="g-mane" />
    </>
  );
}

/** Head with its face details. Inner group gives the idle head movement its own pivot. */
export function GHead({ facing }: { facing: boolean }) {
  const eye = (cx: number, cy: number) => (
    <g key={cx}>
      <circle className="g-eye" cx={cx} cy={cy} r={G_EYES.r} />
      <circle className="g-eye-glint" cx={cx + 0.36} cy={cy - 0.36} r={0.34} />
    </g>
  );
  return (
    <g className="g-head-idle">
      <path d={P.head} className="g-face" />
      <path d={C.ears} className="g-ear" />
      <path d={C.headSpots} className="g-patch-a" />
      <path d={C.muzzle} className="g-muzzle" />
      <path d={C.nostrils} className="g-dark" />
      <path d={C.horns} className="g-dark" />
      <g className="g-eyes">
        {facing
          ? <>{eye(G_EYES.left.cx, G_EYES.left.cy)}{eye(G_EYES.right.cx, G_EYES.right.cy)}</>
          : eye(G_EYES.side.cx, G_EYES.side.cy)}
      </g>
    </g>
  );
}
