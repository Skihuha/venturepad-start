// ── Pitch Simulator examples: one question per stage ─────────────────────────
// Shown on the homepage and on the Simulator's start page, always marked "Example".
// The startups, answers and numbers are made up. The questions are ones the practice
// investor really asks at that stage (STAGE_ARCS; test/sim-examples.test.ts checks), and
// the ratings use the Simulator's own scale (0 to 5, the same words as the debrief).
import type { SimStage } from "@/lib/sim-room";

export const SIM_QUALITY = ["No answer", "Weak", "Thin", "OK", "Good", "Excellent"] as const;

export interface SimExample {
  stage: SimStage; label: string; area: string;
  question: string; answer: string; quality: number; heard: string; better: string;
}

export const SIM_EXAMPLES: SimExample[] = [
  { stage: "pre_seed", label: "Pre-seed", area: "Early signals",
    question: "What's the strongest sign so far that people actually want this?",
    answer: "People love it. We've had a lot of interest from farmers.",
    quality: 2, heard: "Interest, but no number and nobody paying yet.",
    better: "38 farmers joined our four-week pilot in Nakuru. 21 still use it every week, and 6 have paid for next season." },
  { stage: "seed", label: "Seed", area: "Traction",
    question: "Where are you on revenue today, and how fast is it growing?",
    answer: "We're at $9,000 a month and growing really fast.",
    quality: 3, heard: "A real number, then “really fast”. Say the rate and what drove it.",
    better: "$9,000 a month, up from $5,000 in June. Most of the growth is pharmacies referring other pharmacies." },
  { stage: "series_a", label: "Series A", area: "Unit economics",
    question: "What's your payback period, and is it getting better or worse?",
    answer: "Eleven months. It was fifteen in January, before we moved from ads to partners.",
    quality: 4, heard: "Clear, with the reason. Put your gross margin behind it.",
    better: "Eleven months at a 62% gross margin, down from fifteen in January, because partners now bring in most new customers." },
];

/** How the score is made: plain words for stageGuide, dimScore, overallScore and debrief in _shared/sim-engine.ts. */
export const SIM_SCORING = {
  scale: [
    { n: 5, word: SIM_QUALITY[5], what: "Answers the question directly, with proof" },
    { n: 4, word: SIM_QUALITY[4], what: "Specific, with one small gap" },
    { n: 3, word: SIM_QUALITY[3], what: "A real number or example, but not quite what was asked" },
    { n: 2, word: SIM_QUALITY[2], what: "On topic, but anyone could have said it" },
    { n: 1, word: SIM_QUALITY[1], what: "Buzzwords, or avoids the question" },
  ],
  rules: [
    "Each area counts as much as investors weigh it at your stage.",
    "Areas you never got to pull the score down, so finish the meeting.",
    "Saying two things that don't match costs 5 points each, 15 at most.",
    "Under 52, the investor passes. From 52, a second meeting is possible. From 73, they're interested.",
  ],
} as const;

/** A made-up seed debrief, scored the way the Simulator scores (no gaps, no contradictions). */
export const SIM_SAMPLE_RESULT = {
  score: 62, outcome: "Second meeting", stage: "Seed",
  areas: [
    { label: "Traction", weight: 30, score: 60 }, { label: "Customers & go-to-market", weight: 15, score: 80 },
    { label: "Unit economics", weight: 10, score: 40 }, { label: "Team", weight: 20, score: 70 },
    { label: "Market", weight: 15, score: 50 }, { label: "The round", weight: 10, score: 60 },
  ],
  memo: "Clear on who buys and why. Couldn't say what a customer costs to win. I'd meet again once they can.",
  practise: "What it costs you to win a customer, and how long it takes to earn it back.",
} as const;
