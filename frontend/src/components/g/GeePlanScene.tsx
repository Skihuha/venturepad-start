// ── MyGee draws your plan ─────────────────────────────────────────────────────
// The moment after the last onboarding answer: a road is drawn stroke by stroke
// across a small landscape, a flag rises at each of the user's three steps, the
// goal waits at the end, and MyGee walks the road. Computers get a wide scene with
// depth (the road narrows into the distance, hills layered behind); phones get
// an upright scene that reads top to bottom. SVG and CSS only (SMIL for MyGee's
// walk), about 2.5 seconds, and a still picture under reduced motion.
import { useId } from "react";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { cn } from "@/lib/utils";

interface Props { steps: string[]; goal: string; className?: string }

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

// Wide: road from bottom left into the distance on the right.
const WIDE = {
  view: "0 0 640 300",
  road: "M 40 268 C 170 262, 210 200, 300 196 S 430 160, 470 128 S 560 86, 600 70",
  flags: [{ x: 150, y: 248 }, { x: 330, y: 190 }, { x: 488, y: 116 }],
  end: { x: 600, y: 70 },
  labelDx: -6, labelDy: -46, anchor: "middle" as const,
};
// Upright: road from the top down the screen, flags alternating sides.
const TALL = {
  view: "0 0 340 490",
  road: "M 170 30 C 70 70, 70 120, 170 150 S 280 220, 170 260 S 60 330, 170 370 S 210 420, 170 440",
  flags: [{ x: 96, y: 112 }, { x: 244, y: 214 }, { x: 98, y: 322 }],
  end: { x: 170, y: 440 },
  labelDx: 0, labelDy: -42, anchor: "middle" as const,
};

function Scene({ layout, steps, goal, still, id }: { layout: typeof WIDE; steps: string[]; goal: string; still: boolean; id: string }) {
  const wide = layout === WIDE;
  return (
    <svg viewBox={layout.view} className="w-full h-auto" role="img" aria-labelledby={`${id}-t`}>
      <title id={`${id}-t`}>{`Your plan: ${steps.map((s, i) => `${i + 1}. ${s}`).join(", ")}. Then: ${goal}.`}</title>
      <defs>
        <linearGradient id={`${id}-sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="hsl(var(--primary))" stopOpacity="0.10" />
          <stop offset="1" stopColor="hsl(var(--primary))" stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <rect width="100%" height="100%" rx="16" fill={`url(#${id}-sky)`} />
      {/* Hills behind, layered for depth. */}
      {wide ? (
        <g className={cn(!still && "g-plan-hills")}>
          <path d="M0 150 Q 120 90 240 140 T 480 110 T 640 96 V 300 H 0 Z" fill="hsl(var(--primary))" opacity="0.06" />
          <path d="M0 200 Q 160 140 320 190 T 640 150 V 300 H 0 Z" fill="hsl(var(--primary))" opacity="0.08" />
        </g>
      ) : (
        <g className={cn(!still && "g-plan-hills")}>
          <path d="M0 120 Q 90 80 170 110 T 340 90 V 460 H 0 Z" fill="hsl(var(--primary))" opacity="0.05" />
          <path d="M0 260 Q 110 210 200 250 T 340 230 V 460 H 0 Z" fill="hsl(var(--primary))" opacity="0.07" />
        </g>
      )}
      {/* The road: a wide soft band, then the drawn line. */}
      <path d={layout.road} transform="translate(3 7)" fill="none" stroke="hsl(var(--muted-foreground))" strokeOpacity="0.16" strokeWidth={wide ? 18 : 16} strokeLinecap="round" />
      <path d={layout.road} fill="none" stroke="hsl(var(--background))" strokeOpacity="0.7" strokeWidth={wide ? 12 : 10} strokeLinecap="round" />
      <path d={layout.road} fill="none" stroke="hsl(var(--primary))" strokeWidth="3" strokeLinecap="round"
        pathLength={1000} className={cn(!still && "g-plan-road")} />
      {/* Milestones */}
      {layout.flags.map((f, i) => (
        <g key={i} className={cn(!still && "g-plan-flag")} style={{ animationDelay: `${0.6 + i * 0.45}s`, transformOrigin: `${f.x}px ${f.y}px` }}>
          <line x1={f.x} y1={f.y} x2={f.x} y2={f.y - 30} stroke="hsl(var(--foreground))" strokeWidth="2" />
          <path d={`M ${f.x} ${f.y - 30} l 20 6 l -20 6 z`} fill="hsl(var(--primary))" />
          <circle cx={f.x} cy={f.y} r="5" fill="hsl(var(--background))" stroke="hsl(var(--primary))" strokeWidth="2" />
          <text x={f.x + layout.labelDx} y={f.y + layout.labelDy} textAnchor={layout.anchor} fontSize="13" fontWeight="700" fill="hsl(var(--foreground))">
            {`${i + 1}. ${clip(steps[i] ?? "", wide ? 24 : 22)}`}
          </text>
        </g>
      ))}
      {/* The goal at the end of the road */}
      <g className={cn(!still && "g-plan-flag")} style={{ animationDelay: "2s", transformOrigin: `${layout.end.x}px ${layout.end.y}px` }}>
        <circle cx={layout.end.x} cy={layout.end.y} r="12" fill="hsl(var(--primary))" opacity="0.2" />
        <circle cx={layout.end.x} cy={layout.end.y} r="6" fill="hsl(var(--primary))" />
        <text x={wide ? 624 : layout.end.x} y={wide ? 26 : layout.end.y + 36}
          textAnchor={wide ? "end" : "middle"} fontSize="12" fontWeight="700" fill="hsl(var(--primary))">
          {`${wide ? "Goal: " : ""}${clip(goal, wide ? 40 : 40)}`}
        </text>
      </g>
      {/* MyGee walks the road (SMIL); stands at the start when motion is reduced. */}
      <g>
        <image href="/brand/g/g-avatar.svg" width="40" height="40" x="-20" y="-34" />
        {still
          ? <animateMotion dur="0.01s" fill="freeze" path={layout.road} keyPoints="0;0" keyTimes="0;1" calcMode="linear" />
          : <animateMotion dur="2.4s" begin="0.3s" fill="freeze" path={layout.road} keyPoints="0;0.95" keyTimes="0;1" calcMode="spline" keySplines="0.4 0 0.2 1" />}
      </g>
    </svg>
  );
}

export function GeePlanScene({ steps, goal, className }: Props) {
  const still = useReducedMotion();
  const id = useId().replace(/:/g, "");
  return (
    <div className={cn("rounded-2xl border border-border bg-card overflow-hidden", className)} data-testid="gee-plan-scene">
      <div className="hidden sm:block"><Scene layout={WIDE} steps={steps} goal={goal} still={still} id={`${id}w`} /></div>
      <div className="sm:hidden mx-auto max-w-[340px]"><Scene layout={TALL} steps={steps} goal={goal} still={still} id={`${id}t`} /></div>
    </div>
  );
}
