// ── Founder DNA v4: the six traits and the investor lens ─────────────────────
// Investors back the founder before the product: the founder is the business.
// Founder DNA places every founder on six traits; each trait has two respectable
// ends and neither is "good". For each end, the lens below says what an investor
// reads into it, the question it brings, how to counter it, the strength to lead
// with, and the tool that helps. These lines are authored, never written by the
// model: the AI may only add the founder's own words around them.
// Shared by the founder-dna Edge Function and the web app (through lib/founder-dna.ts).

export type TraitKey = "energy" | "risk" | "decide" | "control" | "conviction" | "story";
export const TRAIT_KEYS: TraitKey[] = ["energy", "risk", "decide", "control", "conviction", "story"];

export type TraitEnd =
  | "maker" | "persuader"
  | "guardian" | "leaper"
  | "instinct" | "evidence"
  | "driver" | "multiplier"
  | "anchor" | "adapter"
  | "visionary" | "detailer";

/** Scores run −100 … +100: negative is the `low` end, positive the `high` end. */
export interface Trait {
  key: TraitKey;
  name: string;
  /** What it really measures, in plain words. */
  about: string;
  low: { end: TraitEnd; label: string; line: string };
  high: { end: TraitEnd; label: string; line: string };
  /** Shown during the quiz as "How you work" etc. */
  chapter: 1 | 2 | 3;
}

export const TRAITS: Record<TraitKey, Trait> = {
  energy: {
    key: "energy", name: "Energy", chapter: 1, about: "Where your time and pride naturally go",
    low: { end: "maker", label: "Maker", line: "Happiest building the thing" },
    high: { end: "persuader", label: "Persuader", line: "Happiest getting people to say yes" },
  },
  control: {
    key: "control", name: "Control", chapter: 1, about: "How much you hold the wheel, and how you'll treat a board",
    low: { end: "driver", label: "Driver", line: "Does it yourself, holds the wheel" },
    high: { end: "multiplier", label: "Multiplier", line: "Hands off, builds a team around you" },
  },
  risk: {
    key: "risk", name: "Risk", chapter: 2, about: "Your appetite for uncertainty and for spending ahead of proof",
    low: { end: "guardian", label: "Guardian", line: "Protects the downside" },
    high: { end: "leaper", label: "Leaper", line: "Jumps, then builds the parachute" },
  },
  decide: {
    key: "decide", name: "Decisions", chapter: 2, about: "What it takes for you to be sure",
    low: { end: "instinct", label: "Instinct", line: "Reads people and patterns" },
    high: { end: "evidence", label: "Evidence", line: "Wants numbers and a test" },
  },
  conviction: {
    key: "conviction", name: "Conviction", chapter: 3, about: "Backbone versus coachability when someone pushes back",
    low: { end: "anchor", label: "Anchor", line: "Holds the line under pushback" },
    high: { end: "adapter", label: "Adapter", line: "Updates fast when challenged" },
  },
  story: {
    key: "story", name: "Storytelling", chapter: 3, about: "How you explain, which decides how a pitch lands",
    low: { end: "visionary", label: "Visionary", line: "Starts with the big picture" },
    high: { end: "detailer", label: "Detailer", line: "Starts with how it works" },
  },
};

export const CHAPTERS: Array<{ n: 1 | 2 | 3; title: string; traits: TraitKey[] }> = [
  { n: 1, title: "How you work", traits: ["energy", "control"] },
  { n: 2, title: "How you move", traits: ["risk", "decide"] },
  { n: 3, title: "How you stand your ground", traits: ["conviction", "story"] },
];

/** Within ±15 of the middle a trait is "balanced": no lens rows, nothing invented. */
export const BALANCED_BAND = 15;

/** The tools a counter can send the founder to (a subset of dna-core's PLAN_TOOLS). */
export type LensTool = "simulation" | "deck" | "vault" | "deal" | "investor_agent";

export interface LensRow {
  end: TraitEnd;
  /** What an investor reads into it. */
  reads: string;
  /** The question you will get. */
  question: string;
  /** How to counter it. */
  counter: string;
  /** The strength to lead with. */
  strength: string;
  /** Next move, tied to one tool. */
  move: string;
  tool: LensTool;
}

// First draft for product and an experienced investor to edit before launch.
export const LENS: Record<TraitEnd, LensRow> = {
  maker: {
    end: "maker", reads: "Great product. Who sells it?",
    question: "Walk me through how you got your last 10 users.",
    counter: "Name one channel that brought users more than once, with a number, and who owns selling.",
    strength: "Speed and depth of building: show the product early in the meeting.",
    move: "Practise answering \"how did you get your last 10 users?\" out loud.", tool: "simulation",
  },
  persuader: {
    end: "persuader", reads: "The story is ahead of the product.",
    question: "Show me it working. What breaks when you have ten times the customers?",
    counter: "Bring a live demo or a short screen recording, and name who owns the technology.",
    strength: "Proof you can sell: signed pilots, letters of intent, pre-orders.",
    move: "Add a product slide that shows it working, then get the deck checked.", tool: "deck",
  },
  guardian: {
    end: "guardian", reads: "Will this founder ever think big enough for venture money?",
    question: "What does this look like at a hundred times the size?",
    counter: "Show a five-year picture and the one bet that unlocks it.",
    strength: "Discipline with money: low burn, long runway, no surprises.",
    move: "Write your five-year picture on one slide, then get the deck checked.", tool: "deck",
  },
  leaper: {
    end: "leaper", reads: "Will they burn my cheque on bets?",
    question: "What happens if this fails in month six?",
    counter: "Tie the money to milestones and say when you would stop or change course.",
    strength: "Ambition and speed of learning.",
    move: "Map what each part of the raise buys, month by month, in the Deal Room.", tool: "deal",
  },
  instinct: {
    end: "instinct", reads: "Can they back up what they claim?",
    question: "Where does that number come from?",
    counter: "Know three numbers cold and the source of each one.",
    strength: "Customer insight: stories only someone close to the problem knows.",
    move: "Write your three key numbers and where each comes from in your Founder Vault.", tool: "vault",
  },
  evidence: {
    end: "evidence", reads: "Will they move fast enough in a messy market?",
    question: "What would you do if you had no data?",
    counter: "Tell one decision you made fast, and what you learnt from it.",
    strength: "Numbers investors can trust, and a clean due diligence.",
    move: "Practise telling a fast-decision story to a tough investor.", tool: "simulation",
  },
  driver: {
    end: "driver", reads: "Key-person risk. Can they build a team?",
    question: "Who are your next three hires, and what will you stop doing?",
    counter: "Show a hiring plan and one job you have already handed off.",
    strength: "Personal ownership: things get done.",
    move: "Write your next three hires and what each takes off your plate in your Founder Vault.", tool: "vault",
  },
  multiplier: {
    end: "multiplier", reads: "Who is actually accountable?",
    question: "What do you personally own?",
    counter: "Name the decisions that stay with you, whatever happens.",
    strength: "A team that runs without you in the room.",
    move: "Practise answering \"what do you personally own?\" in one breath.", tool: "simulation",
  },
  anchor: {
    end: "anchor", reads: "Uncoachable. Will fight the board.",
    question: "They push back hard on a core belief, to see how you react.",
    counter: "Agree on the fact, keep the belief, and give your evidence calmly.",
    strength: "Conviction that survives hard markets.",
    move: "Practise taking pushback from a tough investor without arguing.", tool: "simulation",
  },
  adapter: {
    end: "adapter", reads: "Will they fold on terms? Do they really believe in this?",
    question: "They push on valuation or strategy, then wait for you to give way.",
    counter: "Decide your walk-away terms before the meeting, and say them plainly.",
    strength: "Coachability and fast learning.",
    move: "Set your walk-away terms in the Deal Room before you pitch.", tool: "deal",
  },
  visionary: {
    end: "visionary", reads: "Big picture, light on how.",
    question: "How exactly does a customer find you and pay you?",
    counter: "One slide on the mechanics, step by step.",
    strength: "A story that makes people care.",
    move: "Add a \"how it works\" slide, then get the deck checked.", tool: "deck",
  },
  detailer: {
    end: "detailer", reads: "Why should I care? What is the big outcome?",
    question: "Why is this a big company?",
    counter: "Open with the outcome and the size of the prize, then the how.",
    strength: "Clear, credible mechanics.",
    move: "Rewrite your opening slide around the outcome, then get the deck checked.", tool: "deck",
  },
};

/** The end a score sits at, or null when it's balanced. */
export function endOf(key: TraitKey, score: number): TraitEnd | null {
  if (Math.abs(score) < BALANCED_BAND) return null;
  return score < 0 ? TRAITS[key].low.end : TRAITS[key].high.end;
}

export function endLabel(end: TraitEnd): string {
  for (const t of Object.values(TRAITS)) {
    if (t.low.end === end) return t.low.label;
    if (t.high.end === end) return t.high.label;
  }
  return end;
}

export function traitOfEnd(end: TraitEnd): TraitKey {
  return (Object.values(TRAITS).find((t) => t.low.end === end || t.high.end === end) ?? TRAITS.energy).key;
}
