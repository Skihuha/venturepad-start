// ── MyGee: motion timings ─────────────────────────────────────────────────────────
// One place for every duration so CSS (styles/g.css reads the custom properties
// set from these) and code agree. Ease-out and ease-in-out only: no bounce.

export const G_MOTION = {
  headTiltMs: 300,
  eyeMs: 180,
  poseMs: 420,
  bubbleMs: 220,
  reactionMs: 560,
  runLoopMs: 900,
  entranceMs: 500,
  ease: "cubic-bezier(0.2, 0, 0, 1)",
  easeInOut: "cubic-bezier(0.4, 0, 0.2, 1)",
} as const;

/** Loading thresholds (GLoading). Nothing under `quietMs`; a small indicator to `compactMs`; then MyGee runs. */
export const G_LOADING = {
  quietMs: 400,
  compactMs: 2000,
  /** After this, show real progress if the task reports any. Never a made-up percentage. */
  longMs: 5000,
} as const;

/** CSS custom properties for the root of every MyGee drawing. */
export const gMotionVars = {
  "--g-tilt-ms": `${G_MOTION.headTiltMs}ms`,
  "--g-eye-ms": `${G_MOTION.eyeMs}ms`,
  "--g-pose-ms": `${G_MOTION.poseMs}ms`,
  "--g-bubble-ms": `${G_MOTION.bubbleMs}ms`,
  "--g-react-ms": `${G_MOTION.reactionMs}ms`,
  "--g-run-ms": `${G_MOTION.runLoopMs}ms`,
  "--g-enter-ms": `${G_MOTION.entranceMs}ms`,
  "--g-ease": G_MOTION.ease,
  "--g-ease-io": G_MOTION.easeInOut,
} as Record<string, string>;
