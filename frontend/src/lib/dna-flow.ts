// ── Founder DNA v4: the quiz as a list of steps ──────────────────────────────
// intro → where the business is (stage, its one proof question, raise status) →
// chapter 1 (3 taps) → early read → chapter 2 (3 taps + a story) → early read →
// chapter 3 (3 taps + a story) → early read → done (gate for guests, else the report).
// Pure functions, so the page stays a thin view and the order is tested.
import { CHAPTERS, V4_QUESTIONS, type DnaV4Draft, type V4Question } from "@/lib/founder-dna";

export type FlowStep =
  | { kind: "intro" }
  | { kind: "context"; which: "stage" | "proof" | "raise" }
  | { kind: "tap"; key: string }
  | { kind: "story"; key: string }
  | { kind: "reveal"; chapter: 1 | 2 | 3 }
  | { kind: "done" };

export function flowSteps(): FlowStep[] {
  const out: FlowStep[] = [{ kind: "intro" }, { kind: "context", which: "stage" }, { kind: "context", which: "proof" }, { kind: "context", which: "raise" }];
  for (const c of CHAPTERS) {
    const qs = V4_QUESTIONS.filter((q: V4Question) => q.chapter === c.n);
    for (const q of qs.filter((x) => x.kind === "tap")) out.push({ kind: "tap", key: q.key });
    for (const q of qs.filter((x) => x.kind === "story")) out.push({ kind: "story", key: q.key });
    out.push({ kind: "reveal", chapter: c.n });
  }
  out.push({ kind: "done" });
  return out;
}

export const FLOW = flowSteps();
/** Questions the founder answers (context + taps + stories), for "question 4 of 14". */
export const QUESTION_STEPS = FLOW.filter((s) => s.kind === "context" || s.kind === "tap" || s.kind === "story");

/** Has the founder answered this step? Intro and reveals need nothing. */
export function answered(d: DnaV4Draft, s: FlowStep): boolean {
  switch (s.kind) {
    case "context":
      if (s.which === "stage") return !!d.context.stage && !d.prefilled.stage;
      if (s.which === "proof") return !!d.context.proof;
      return !!d.context.raise && !d.prefilled.raise;
    case "tap": return !!d.taps[s.key];
    case "story": return !!(d.stories[s.key] ?? "").trim();
    default: return true;
  }
}

/** Where to resume: the saved step, but never past the first question still open. */
export function resumeAt(d: DnaV4Draft): number {
  const gap = FLOW.findIndex((s) => !answered(d, s));
  const at = Math.max(0, Math.min(d.step, FLOW.length - 1));
  return gap >= 0 && gap < at ? gap : at;
}

/** 0–100 by questions answered. */
export function progressOf(d: DnaV4Draft): number {
  const n = QUESTION_STEPS.filter((s) => answered(d, s)).length;
  return Math.round((n / QUESTION_STEPS.length) * 100);
}

/** The chapter a step belongs to (context = 0). */
export function chapterOf(s: FlowStep): 0 | 1 | 2 | 3 {
  if (s.kind === "reveal") return s.chapter;
  if (s.kind === "tap" || s.kind === "story") return (V4_QUESTIONS.find((q) => q.key === s.key)?.chapter ?? 0) as 1 | 2 | 3;
  return 0;
}

/** The answers in the shape the founder-dna function takes. */
export function payloadOf(d: DnaV4Draft) {
  return {
    bank_version: d.bank_version, tone: d.tone, seed: d.seed, context: d.context,
    answers: [
      ...Object.entries(d.taps).map(([key, choice]) => ({ key, choice })),
      ...Object.entries(d.stories).filter(([, t]) => t.trim()).map(([key, text]) => ({ key, text: text.trim() })),
    ],
  };
}

/** Fill a template line from g-copy ("{label}" etc.). */
export function fill(line: string, vars: Record<string, string | number>): string {
  return line.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));
}
