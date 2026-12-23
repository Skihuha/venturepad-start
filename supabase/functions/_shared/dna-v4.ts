// ── Founder DNA v4: questions, adaptive path, scoring and the report ─────────
// Investors back the founder before the product. v4 reads the founder, not the
// business: up to 3 context questions picked by stage, 9 everyday story taps with no
// right answer, and 2 short stories in the founder's own words. Scoring is code; the
// AI only adds quotes and personal lines, and everything it says is checked here.
// Shared by the founder-dna Edge Function and the web app (lib/founder-dna.ts).
import {
  findQuote, FOUNDER_TYPES, junkReason, MONEY_FOR, PLAN_TOOLS, typeById, typeFor,
  type CheckResult, type FounderType, type MoneyKind, type PlanTool, type RaiseVerdict, type Stage, type Tone,
} from "./dna-core.ts";
import {
  BALANCED_BAND, CHAPTERS, endLabel, endOf, LENS, TRAIT_KEYS, TRAITS,
  type LensTool, type TraitEnd, type TraitKey,
} from "./dna-traits.ts";

export const BANK_VERSION = 4;

// ── Context: where the business is, asked only as far as it matters ─────────
export type V4Stage = "idea" | "building" | "mvp" | "traction" | "seed";
export type RaiseStatus = "not_yet" | "soon" | "now" | "term_sheet";

export const V4_STAGES: Array<{ id: V4Stage; label: string }> = [
  { id: "idea", label: "Still in my head and my notes" },
  { id: "building", label: "Building the first version" },
  { id: "mvp", label: "First version is out and people use it" },
  { id: "traction", label: "People are paying" },
  { id: "seed", label: "Growing and raising a round" },
];
/** Same keys as founder_goals.raising_status, so onboarding answers carry over. */
export const RAISE_STATUSES: Array<{ id: RaiseStatus; label: string }> = [
  { id: "not_yet", label: "Not raising yet" },
  { id: "soon", label: "In the next 6 months" },
  { id: "now", label: "Talking to investors now" },
  { id: "term_sheet", label: "Closing a round" },
];

type Status = "yes" | "partly" | "no";
export interface ContextChoice { id: string; label: string }
export interface ProofQuestion { key: string; text: string; label: string; choices: Array<ContextChoice & { status: Status }> }

/** One proof question per stage; only the one for the founder's stage is ever shown.
 *  Nothing here asks about users before people use it, or revenue before anyone pays. */
export const PROOF: Record<V4Stage, ProofQuestion> = {
  idea: {
    key: "proof_idea", text: "Who have you spoken to about the problem?", label: "You've spoken to people who have the problem",
    choices: [
      { id: "nobody", label: "Nobody yet", status: "no" },
      { id: "friends", label: "Friends and family", status: "partly" },
      { id: "few", label: "1 to 10 people who have it", status: "partly" },
      { id: "many", label: "More than 10 people who have it", status: "yes" },
    ],
  },
  building: {
    key: "proof_building", text: "Who has seen what you're building?", label: "People with the problem have seen what you're building",
    choices: [
      { id: "team", label: "Just the team", status: "no" },
      { id: "friends", label: "A few friends", status: "partly" },
      { id: "feedback", label: "People with the problem gave feedback", status: "yes" },
      { id: "waiting", label: "Some are waiting to try it", status: "yes" },
    ],
  },
  mvp: {
    key: "proof_mvp", text: "How many people use it in a normal week?", label: "Real people use it every week",
    choices: [
      { id: "u10", label: "Under 10", status: "partly" },
      { id: "u100", label: "10 to 100", status: "partly" },
      { id: "u1000", label: "100 to 1,000", status: "yes" },
      { id: "o1000", label: "Over 1,000", status: "yes" },
    ],
  },
  traction: {
    key: "proof_traction", text: "Roughly how much comes in each month, in US dollars?", label: "Customers pay you every month",
    choices: [
      { id: "r1k", label: "Under $1,000", status: "partly" },
      { id: "r10k", label: "$1,000 to $10,000", status: "yes" },
      { id: "r50k", label: "$10,000 to $50,000", status: "yes" },
      { id: "o50k", label: "Over $50,000", status: "yes" },
    ],
  },
  seed: {
    key: "proof_seed", text: "How has revenue moved over the last three months?", label: "Revenue is growing",
    choices: [
      { id: "down", label: "It went down", status: "no" },
      { id: "flat", label: "About the same", status: "partly" },
      { id: "some", label: "Up, but less than 20%", status: "partly" },
      { id: "lots", label: "Up 20% or more", status: "yes" },
    ],
  },
};

export interface V4Context { stage: V4Stage | null; proof: string | null; raise: RaiseStatus | null }
export const EMPTY_CONTEXT: V4Context = { stage: null, proof: null, raise: null };

export const isStage = (v: unknown): v is V4Stage => V4_STAGES.some((s) => s.id === v);
export const isRaise = (v: unknown): v is RaiseStatus => RAISE_STATUSES.some((s) => s.id === v);

/** A context from untrusted input: unknown values become null. */
export function cleanContext(v: unknown): V4Context {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const stage = isStage(o.stage) ? o.stage : null;
  const proof = stage && PROOF[stage].choices.some((c) => c.id === o.proof) ? String(o.proof) : null;
  return { stage, proof, raise: isRaise(o.raise) ? o.raise : null };
}

/** The v3 stage with the same proof rules (money kinds, stage proof text). */
export function v3Stage(s: V4Stage): Stage {
  return s === "building" ? "idea" : s;
}

/** What onboarding or the profile already knows, as a prefill to confirm with one tap. */
export function prefillFrom(profileStage: string | null | undefined, raising: string | null | undefined): Partial<V4Context> {
  const out: Partial<V4Context> = {};
  const s = (profileStage ?? "").toLowerCase();
  // Only an unambiguous profile stage; "pre-seed" could be an idea or a live product.
  if (/^idea|concept/.test(s)) out.stage = "idea";
  else if (/prototype|building/.test(s)) out.stage = "building";
  else if (/^mvp/.test(s)) out.stage = "mvp";
  else if (/revenue|traction/.test(s)) out.stage = "traction";
  if (isRaise(raising)) out.raise = raising;
  return out;
}

// ── The everyday questions: about life, scored for traits ───────────────────
export interface V4Choice { id: string; label: string; t: Partial<Record<TraitKey, number>> }
export interface V4Question {
  key: string;
  chapter: 1 | 2 | 3;
  kind: "tap" | "story";
  text: string;
  hint?: string;
  placeholder?: string;
  choices?: V4Choice[];
  /** Wording for another stage. Only words change, never the weights. */
  byStage?: Partial<Record<V4Stage, { text?: string; labels?: Record<string, string> }>>;
}

// Rules (tested): every option is something a good founder might do; no fundraising
// words; question ≤ 20 words, option ≤ 12; each trait has 3+ signals; an option moves
// at most 2 traits.
export const V4_QUESTIONS: V4Question[] = [
  // ── Chapter 1 · How you work (Energy, Control) ─────────────────────────────
  { key: "wedding", chapter: 1, kind: "tap", text: "A friend's wedding is in three weeks and the planning is chaos. Which job do you grab?", choices: [
    { id: "a", label: "Build the budget and the timeline", t: { decide: 2, story: 1 } },
    { id: "b", label: "Call the vendors and get better prices", t: { energy: 2, control: -1 } },
    { id: "c", label: "Split the jobs among the cousins and check in daily", t: { control: 2 } },
    { id: "d", label: "Design the day itself: the look, the music, the moments", t: { energy: -2, story: -1 } },
  ] },
  { key: "phone_dies", chapter: 1, kind: "tap", text: "Your phone dies for a whole working day. What worries you most?", choices: [
    { id: "a", label: "Decisions that are waiting on me", t: { control: -2 } },
    { id: "b", label: "People I promised to call back", t: { energy: 2 } },
    { id: "c", label: "Not much. The team knows what to do", t: { control: 2 } },
    { id: "d", label: "The thing I was halfway through building", t: { energy: -2 } },
  ] },
  { key: "group_project", chapter: 1, kind: "tap", text: "In group projects at school or work, you were usually the one who:", choices: [
    { id: "a", label: "Did the hard part, so it was done right", t: { control: -2, energy: -1 } },
    { id: "b", label: "Presented it and won the room", t: { energy: 2, story: -1 } },
    { id: "c", label: "Made the plan and kept everyone on it", t: { control: 1, story: 2 } },
    { id: "d", label: "Had the idea everyone ran with", t: { story: -2, decide: -1 } },
  ] },
  // ── Chapter 2 · How you move (Risk, Decisions) ─────────────────────────────
  { key: "matatu", chapter: 2, kind: "tap", text: "Matatu A leaves now but may take a long detour. Matatu B is direct but waits to fill up. You:", choices: [
    { id: "a", label: "Jump on A and figure it out", t: { risk: 2 } },
    { id: "b", label: "Wait for B, the sure thing", t: { risk: -2 } },
    { id: "c", label: "Ask the conductor how long the detour usually takes", t: { decide: 2 } },
    { id: "d", label: "Go with whatever feels right today", t: { decide: -2 } },
  ] },
  { key: "windfall", chapter: 2, kind: "tap", text: "KSh 50,000 you didn't expect lands on your M-Pesa. You:", choices: [
    { id: "a", label: "Put it on the one bet that could double it", t: { risk: 2 } },
    { id: "b", label: "Keep it. A cushion is a plan", t: { risk: -2 } },
    { id: "c", label: "Keep most, and test something with a slice", t: { risk: -1, decide: 1 } },
    { id: "d", label: "Spend it on something you've wanted to try", t: { risk: 1, energy: -1 } },
  ] },
  { key: "new_phone", chapter: 2, kind: "tap", text: "You're buying a new phone. How do you choose?", choices: [
    { id: "a", label: "A week of specs and reviews", t: { decide: 2, story: 1 } },
    { id: "b", label: "Hold three in the shop and go with the feel", t: { decide: -2 } },
    { id: "c", label: "Buy what the friend who knows phones says", t: { conviction: 1, control: 1 } },
    { id: "d", label: "The newest one, today", t: { risk: 1, decide: -1 } },
  ] },
  { key: "hard_week", chapter: 2, kind: "story",
    text: "Think of the hardest week since you started on this. What did you do first on the Monday?",
    hint: "One or two sentences is enough. What you did, not what you should have done.",
    placeholder: "I called… / I sat down and… / I went to see…" },
  // ── Chapter 3 · How you stand your ground (Conviction, Storytelling) ───────
  { key: "elder", chapter: 3, kind: "tap", text: "An elder you respect says your idea won't work in this town. You:", choices: [
    { id: "a", label: "Thank them, and carry on as planned", t: { conviction: -2 } },
    { id: "b", label: "Ask what they've seen fail, and change one thing", t: { conviction: 2, decide: 1 } },
    { id: "c", label: "Go and ask five people in town yourself", t: { decide: 1, energy: 1 } },
    { id: "d", label: "Ask what would make it work, and invite them in", t: { conviction: 1, control: 1 } },
  ] },
  { key: "voice_note", chapter: 3, kind: "tap", text: "A stranger sends a voice note: \"What you do is confusing.\" You:", byStage: {
    idea: { text: "Someone in a WhatsApp group says your idea is confusing. You:" },
    building: { text: "Someone in a WhatsApp group says your idea is confusing. You:" },
  }, choices: [
    { id: "a", label: "Ask which part, and fix it today", t: { conviction: 2 } },
    { id: "b", label: "Check if anyone else said it before changing anything", t: { decide: 1, conviction: -1 } },
    { id: "c", label: "Thank them. One person isn't a pattern", t: { conviction: -2 } },
    { id: "d", label: "Call them back. A chance to win a fan", t: { energy: 2 } },
  ] },
  { key: "cousin", chapter: 3, kind: "tap", text: "A curious 12-year-old cousin asks what you do. You start with:", byStage: {
    idea: { labels: { c: "\"First you'd open it, then…\"", d: "You grab a notebook and sketch it for them" } },
    building: { labels: { d: "You show them what you've built so far" } },
  }, choices: [
    { id: "a", label: "\"Imagine a world where…\"", t: { story: -2 } },
    { id: "b", label: "\"You know how people struggle to…? We fix that.\"", t: { energy: 1, story: -1 } },
    { id: "c", label: "\"First you open it, then…\"", t: { story: 2 } },
    { id: "d", label: "You hand them your phone and show them", t: { energy: -1, story: 1 } },
  ] },
  { key: "changed_mind", chapter: 3, kind: "story",
    text: "Tell us about a time you changed your mind about something important. What changed it?",
    hint: "One or two sentences. Anything in life counts, not only work.",
    placeholder: "I used to think… until…" },
];

export const V4_TAPS = V4_QUESTIONS.filter((q) => q.kind === "tap");
export const V4_STORIES = V4_QUESTIONS.filter((q) => q.kind === "story");

/** The questions as a founder at this stage sees them: same keys and weights, stage words. */
export function questionsForV4(stage: V4Stage | null | undefined): V4Question[] {
  return V4_QUESTIONS.map((q) => {
    const w = stage ? q.byStage?.[stage] : undefined;
    if (!w) return q;
    return {
      ...q, text: w.text ?? q.text,
      choices: q.choices?.map((c) => ({ ...c, label: w.labels?.[c.id] ?? c.label })),
    };
  });
}

/** Context questions still to ask: the stage, its proof question, the raise status. */
export function contextSteps(c: V4Context): Array<"stage" | "proof" | "raise"> {
  const out: Array<"stage" | "proof" | "raise"> = [];
  if (!c.stage) out.push("stage");
  if (!c.proof) out.push("proof");
  if (!c.raise) out.push("raise");
  return out;
}

// ── Option order is shuffled per session, so position never decides ─────────
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Same seed and key → same order. Choice ids never change. */
export function shuffled<T>(items: T[], seed: number, key: string): T[] {
  const r = rng(seed ^ hash(key));
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// ── Scoring ──────────────────────────────────────────────────────────────────
export type Confidence = "low" | "medium" | "high";
export interface TraitScore { key: TraitKey; raw: number; score: number; signals: number; confidence: Confidence }
export interface V4Answer { key: string; choice?: string | null; text?: string | null }

/** The most each trait can move in each direction, so every trait uses the full −100 … 100. */
const RANGE: Record<TraitKey, { pos: number; neg: number }> = (() => {
  const r = Object.fromEntries(TRAIT_KEYS.map((k) => [k, { pos: 0, neg: 0 }])) as Record<TraitKey, { pos: number; neg: number }>;
  for (const q of V4_TAPS) {
    for (const k of TRAIT_KEYS) {
      const vals = q.choices!.map((c) => c.t[k] ?? 0);
      r[k].pos += Math.max(0, ...vals);
      r[k].neg += Math.max(0, ...vals.map((v) => -v));
    }
  }
  return r;
})();

export const STORY_NUDGE = 25;

const confidenceOf = (n: number): Confidence => (n >= 3 ? "high" : n === 2 ? "medium" : "low");

/** Scores from the taps (and at most one story nudge of ±25 per trait). */
export function traitsFrom(answers: V4Answer[], nudges: Array<{ trait: TraitKey; dir: 1 | -1 }> = []): Record<TraitKey, TraitScore> {
  const raw = Object.fromEntries(TRAIT_KEYS.map((k) => [k, 0])) as Record<TraitKey, number>;
  const signals = Object.fromEntries(TRAIT_KEYS.map((k) => [k, 0])) as Record<TraitKey, number>;
  for (const a of answers) {
    const q = V4_TAPS.find((x) => x.key === a.key);
    const c = q?.choices?.find((x) => x.id === a.choice);
    if (!c) continue;
    for (const k of Object.keys(c.t) as TraitKey[]) {
      const v = c.t[k] ?? 0;
      if (!v) continue;
      raw[k] += v;
      signals[k] += 1;
    }
  }
  const seen = new Set<TraitKey>();
  const nudge = Object.fromEntries(TRAIT_KEYS.map((k) => [k, 0])) as Record<TraitKey, number>;
  for (const n of nudges) {
    if (seen.has(n.trait) || !TRAIT_KEYS.includes(n.trait)) continue;
    seen.add(n.trait);
    nudge[n.trait] = n.dir * STORY_NUDGE;
    signals[n.trait] += 1;
  }
  const out = {} as Record<TraitKey, TraitScore>;
  for (const k of TRAIT_KEYS) {
    const base = raw[k] >= 0 ? (RANGE[k].pos ? raw[k] / RANGE[k].pos : 0) : (RANGE[k].neg ? raw[k] / RANGE[k].neg : 0);
    const score = Math.max(-100, Math.min(100, Math.round(base * 100) + nudge[k]));
    out[k] = { key: k, raw: raw[k], score, signals: signals[k], confidence: confidenceOf(signals[k]) };
  }
  return out;
}

/** The archetype (one of the 8 Founder Types) from Energy, Risk and Decisions. */
export function archetypeFor(t: Record<TraitKey, TraitScore>): FounderType {
  return typeFor({ build: t.energy.score, risk: t.risk.score, decide: t.decide.score });
}

/** Early read after a chapter, from the taps so far: the chapter's strongest trait end. */
export function chapterRead(chapter: 1 | 2 | 3, answers: V4Answer[]): TraitEnd | null {
  const t = traitsFrom(answers);
  const keys = CHAPTERS.find((c) => c.n === chapter)!.traits;
  const best = keys.map((k) => t[k]).sort((a, b) => Math.abs(b.score) - Math.abs(a.score))[0];
  return best ? endOf(best.key, best.score) : null;
}

/** The tapped option that pushed a trait furthest toward its end: "because you said…". */
export function becauseOf(key: TraitKey, score: number, answers: V4Answer[], stage: V4Stage | null): string | null {
  if (Math.abs(score) < BALANCED_BAND) return null;
  const dir = score < 0 ? -1 : 1;
  const qs = questionsForV4(stage);
  let best: { w: number; label: string } | null = null;
  for (const a of answers) {
    const q = qs.find((x) => x.key === a.key && x.kind === "tap");
    const c = q?.choices?.find((x) => x.id === a.choice);
    const w = (c?.t[key] ?? 0) * dir;
    if (c && w > 0 && (!best || w > best.w)) best = { w, label: c.label };
  }
  return best ? best.label : null;
}

// ── What investors at this stage check, from the context answers (no AI) ────
const TIMING_LABEL = "Your raise timing fits your stage";
const STORY_LABEL = "You can tell your story in your own words";

export function contextCheck(c: V4Context, realStories: number): { items: CheckResult[]; score: number } {
  const items: CheckResult[] = [];
  if (c.stage) {
    const p = PROOF[c.stage];
    const ch = p.choices.find((x) => x.id === c.proof);
    items.push({ id: "proof", label: p.label, status: ch?.status ?? "no" });
    const early = c.stage === "idea" || c.stage === "building";
    const pushing = c.raise === "now" || c.raise === "term_sheet";
    items.push({ id: "timing", label: TIMING_LABEL, status: !c.raise ? "partly" : early && pushing ? "partly" : "yes" });
  }
  items.push({ id: "story", label: STORY_LABEL, status: realStories >= 2 ? "yes" : realStories === 1 ? "partly" : "no" });
  const pts = items.reduce((a, i) => a + (i.status === "yes" ? 2 : i.status === "partly" ? 1 : 0), 0);
  return { items, score: items.length ? Math.round((pts / (items.length * 2)) * 100) : 0 };
}

/** Should you raise now, and from whom: from the stage and the proof answer (no AI). */
export function raiseVerdict(c: V4Context): RaiseVerdict | null {
  if (!c.stage) return null;
  const proof = PROOF[c.stage].choices.find((x) => x.id === c.proof)?.status ?? "no";
  const money: MoneyKind[] = MONEY_FOR[v3Stage(c.stage)];
  const ready = c.stage === "seed" || c.stage === "traction" || (c.stage === "mvp" && proof === "yes");
  const pick: MoneyKind = c.stage === "mvp" && ready ? "angels" : money[0];
  const why: Record<V4Stage, string> = {
    idea: "Before a product, investors back the founder and the problem. Grants, accelerators and first customers fit better than equity now.",
    building: "While the first version is being built, grants and accelerators back founders like you; most investors wait to see people use it.",
    mvp: ready ? "People use it every week. Angels who back founders early will take a meeting." : "People are trying it. A few more weeks of steady use makes the first conversations with investors much easier.",
    traction: "Customers pay you. Angels and early funds will want to meet the founder behind that.",
    seed: "You're growing and raising. Funds will judge the founder as much as the numbers.",
  };
  const before: Record<V4Stage, string> = {
    idea: "Speak to 10 people who have the problem and write down what they said.",
    building: "Put what you've built in front of 5 people who have the problem.",
    mvp: "Know how many people use it each week, and how many come back.",
    traction: "Know what a customer costs you to win and how many stay.",
    seed: "Know your round size, what it buys and how long it lasts.",
  };
  return { ready, money: pick, why: why[c.stage], before: before[c.stage] };
}

// ── What the AI may say ──────────────────────────────────────────────────────
export interface V4Ai {
  headline: string;
  /** One or two lines per room trait, tying the lens to the founder's own answers. */
  personal: Partial<Record<TraitKey, string>>;
  receipts: Array<{ quote: string; trait: TraitKey; means: string; question_key: string }>;
  nudges: Array<{ trait: TraitKey; dir: 1 | -1; quote: string }>;
  moves: Array<{ text: string; trait: TraitKey; tool: PlanTool }>;
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const LINK = /https?:\/\/|www\.|\b[\w.-]+\.(com|org|io|co|africa|ke|ng|za)\b|@/i;
const PROMISE = /\b(you will|you'll|guarantee[ds]?)\b.{0,30}\b(raise|funded|fund|win|investment|investor)/i;
const numbersIn = (s: string) => (s.match(/\d[\d,.]*/g) ?? []).map((n) => n.replace(/[,.]+$/, "").replace(/,/g, ""));

/** A line the AI wrote is kept only with no numbers the founder didn't write, no links, no promises. */
export function honestLine(line: string, sources: string[]): boolean {
  if (!line || LINK.test(line) || PROMISE.test(line)) return false;
  const given = new Set(sources.flatMap(numbersIn));
  return numbersIn(line).every((n) => given.has(n));
}

export function cleanAiV4(raw: unknown, stories: Record<string, string>, room: TraitKey[], tapLabels: string[] = []): V4Ai {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const arr = (v: unknown) => (Array.isArray(v) ? v : []) as Array<Record<string, unknown>>;
  const sources = [...Object.values(stories), ...tapLabels];
  const isTrait = (v: unknown): v is TraitKey => TRAIT_KEYS.includes(v as TraitKey);

  const headline = str(r.headline, 200);
  const personal: V4Ai["personal"] = {};
  const p = (r.personal && typeof r.personal === "object" ? r.personal : {}) as Record<string, unknown>;
  for (const k of room) {
    const line = str(p[k], 320);
    if (line && honestLine(line, sources)) personal[k] = line;
  }
  const receipts: V4Ai["receipts"] = [];
  for (const x of arr(r.receipts).slice(0, 6)) {
    const quote = str(x.quote, 240);
    const qk = findQuote(quote, stories);
    const means = str(x.means, 300);
    if (!qk || !isTrait(x.trait) || !means || !honestLine(means, sources)) continue;
    receipts.push({ quote, trait: x.trait, means, question_key: qk });
  }
  const nudges = arr(r.nudges).slice(0, 4)
    .map((x) => ({ trait: x.trait, dir: (Number(x.dir) >= 0 ? 1 : -1) as 1 | -1, quote: str(x.quote, 240) }))
    .filter((n): n is { trait: TraitKey; dir: 1 | -1; quote: string } => isTrait(n.trait) && !!findQuote(n.quote, stories));
  const tools = Object.keys(PLAN_TOOLS);
  const moves = arr(r.moves).slice(0, 3)
    .map((x) => ({ text: str(x.text, 240), trait: x.trait, tool: (tools.includes(String(x.tool)) ? x.tool : "none") as PlanTool }))
    .filter((m): m is { text: string; trait: TraitKey; tool: PlanTool } => !!m.text && isTrait(m.trait) && room.includes(m.trait) && honestLine(m.text, sources));
  return { headline: headline && honestLine(headline, sources) ? headline : "", personal, receipts, nudges, moves };
}

// ── Prompts ──────────────────────────────────────────────────────────────────
const TONE_V4: Record<Tone, string> = {
  gentle: "Kind and encouraging.",
  honest: "Direct and warm, like a good mentor.",
  roast: "A loving roast: funny, a little cheeky about habits. Never about culture, country, background, gender, religion, family or money troubles.",
};

export const DNA_V4_SYSTEM = `You are MyGee, the founder's co-founder on VenturePrep, for African startup founders. Investors back the founder before the product, so you help founders see what kind of founder an investor is meeting.
You get a founder's trait scores (worked out by code from everyday scenario taps) and two short stories they wrote. You add personal lines; you never change the scores or the investor lens.
Rules:
- The taps are made-up everyday scenarios. They are never facts about the founder's business.
- Quote stories exactly, character for character. Never invent facts, numbers, names, customers or results. No links. Never promise a raise, a win or funding.
- Never comment on spelling, grammar or English.
Answer with JSON only.`;

export interface RoomInput { trait: TraitKey; end: TraitEnd; reads: string; question: string }

export function reportPromptV4(o: {
  tone: Tone; stage: V4Stage | null; archetype: FounderType; room: RoomInput[];
  traits: Array<{ key: TraitKey; end: TraitEnd | null; score: number }>; taps: string[]; stories: Array<{ key: string; question: string; answer: string }>;
}): string {
  return `Tone: ${TONE_V4[o.tone]}
Stage: ${o.stage ?? "unknown"} (never ask for or mention users, revenue or numbers this stage can't have).
Archetype: ${o.archetype.name}.
Traits (−100 … 100): ${o.traits.map((t) => `${t.key} ${t.score}${t.end ? ` (${endLabel(t.end)})` : " (balanced)"}`).join("; ")}
In the investor room, these traits matter most:
${o.room.map((r) => `- ${r.trait} = ${endLabel(r.end)}: an investor reads "${r.reads}" and asks "${r.question}"`).join("\n")}
Their taps (scenarios, not facts):
${o.taps.map((t) => `- ${t}`).join("\n")}
Their stories:
${o.stories.map((s) => `[${s.key}] Q: ${s.question}\nA: """${s.answer}"""`).join("\n")}

Return:
{"headline": "one line about this founder as an investor would meet them, in the tone above",
 "personal": {${o.room.map((r) => `"${r.trait}": "1-2 sentences linking their own answers to how an investor will read them on ${r.trait}"`).join(", ")}},
 "receipts": [{"quote": "exact words from a story", "trait": ${TRAIT_KEYS.map((k) => `"${k}"`).join("|")}, "means": "what it shows about them as a founder, 1 sentence"}],   // 0-3 items
 "nudges": [{"trait": ${TRAIT_KEYS.map((k) => `"${k}"`).join("|")}, "dir": 1|-1, "quote": "exact words"}],   // only when a story clearly shows a trait. dir +1 = toward ${TRAIT_KEYS.map((k) => `${k}: ${TRAITS[k].high.label}`).join(", ")}; −1 = the other end
 "moves": [{"text": "a concrete thing to do in the next 2 weeks", "trait": ${o.room.map((r) => `"${r.trait}"`).join("|")}, "tool": ${Object.keys(PLAN_TOOLS).map((t) => `"${t}"`).join("|")}}]}   // 3 items, one per room trait. Tools: ${Object.entries(PLAN_TOOLS).map(([k, v]) => `${k} = ${v}`).join("; ")}`;
}

export function playbackMessages(question: string, answer: string, tone: Tone) {
  return [
    { role: "system" as const, content: `You are MyGee, the founder's co-founder on VenturePrep, for African founders. Play back what a founder just told you in ONE short sentence, in your own words, second person ("So when…, you…"). ${TONE_V4[tone]}
Rules: use only what they wrote. No numbers, names, amounts or dates they didn't write. No links. No questions. No promises: never say they will raise, win or get funded. Max 25 words.
Answer with JSON {"line": "..."}.` },
    { role: "user" as const, content: `Question: ${question}\nTheir answer: """${answer.slice(0, 600)}"""` },
  ];
}

// ── The report, assembled from code, authored copy and the checked AI ───────
export interface V4Room {
  trait: TraitKey; end: TraitEnd; label: string;
  reads: string; question: string; counter: string; strength: string; tool: LensTool; personal: string | null;
}
export interface V4Trait { key: TraitKey; name: string; score: number; end: TraitEnd | null; label: string; confidence: Confidence; because: string | null }

/** The 3 strongest traits that aren't balanced, strongest first. */
export function roomTraits(t: Record<TraitKey, TraitScore>): Array<{ key: TraitKey; end: TraitEnd }> {
  return TRAIT_KEYS.map((k) => ({ key: k, score: t[k].score, end: endOf(k, t[k].score) }))
    .filter((x): x is { key: TraitKey; score: number; end: TraitEnd } => x.end !== null)
    .sort((a, b) => Math.abs(b.score) - Math.abs(a.score) || TRAIT_KEYS.indexOf(a.key) - TRAIT_KEYS.indexOf(b.key))
    .slice(0, 3).map(({ key, end }) => ({ key, end }));
}

export function buildReportV4(o: {
  context: V4Context; tone: Tone; answers: V4Answer[]; stories: Record<string, string>;
  ai: V4Ai | null; prevTraits?: Partial<Record<TraitKey, number>> | null; prevAt?: string | null;
}) {
  const traits = traitsFrom(o.answers, o.ai?.nudges ?? []);
  const type = archetypeFor(traits);
  const mate = typeById(type.cofounder);
  const room = roomTraits(traits);
  const rows: V4Trait[] = TRAIT_KEYS.map((k) => {
    const s = traits[k];
    const end = endOf(k, s.score);
    return {
      key: k, name: TRAITS[k].name, score: s.score, end, label: end ? endLabel(end) : "Balanced", confidence: s.confidence,
      because: becauseOf(k, s.score, o.answers, o.context.stage),
    };
  });
  const roomRows: V4Room[] = room.map(({ key, end }) => {
    const l = LENS[end];
    return { trait: key, end, label: endLabel(end), reads: l.reads, question: l.question, counter: l.counter, strength: l.strength, tool: l.tool, personal: o.ai?.personal[key] ?? null };
  });
  const realStories = Object.values(o.stories).filter((s) => s && !junkReason(s)).length;
  const check = contextCheck(o.context, realStories);
  const raise = raiseVerdict(o.context);
  // Moves: the AI's, one per room trait, else the authored move for that trait.
  const moves = roomRows.map((r) => {
    const m = o.ai?.moves.find((x) => x.trait === r.trait);
    return m ? { text: m.text, trait: r.trait, tool: m.tool } : { text: LENS[r.end].move, trait: r.trait, tool: r.tool as PlanTool };
  });
  const since = o.prevTraits
    ? TRAIT_KEYS.filter((k) => typeof o.prevTraits![k] === "number" && Math.abs((o.prevTraits![k] as number) - traits[k].score) >= 10)
      .map((k) => ({ trait: k, from: o.prevTraits![k] as number, to: traits[k].score }))
    : null;
  return {
    version: 4, bank_version: BANK_VERSION, stage: o.context.stage, tone: o.tone, ai: !!o.ai,
    context: o.context,
    traits: rows,
    archetype: type.name, archetype_tag: type.hype,
    type: { ...type, cofounder: { id: mate.id, name: mate.name, emoji: mate.emoji } },
    headline: o.ai?.headline || type.hype,
    room: roomRows,
    edge: roomRows.slice(0, 2).map((r) => r.strength),
    cofounder: { id: mate.id, name: mate.name, emoji: mate.emoji, hype: mate.hype },
    investor_fit: type.investor_fit,
    context_check: check,
    readiness_score: check.score,
    raise,
    receipts: o.ai?.receipts ?? [],
    moves,
    // For the Simulator brief, the email and other readers of report_data.
    investor_questions: roomRows.map((r) => r.question),
    plan: moves.map((m) => ({ action: m.text, tool: m.tool })),
    since: since ? { at: o.prevAt ?? null, moved: since } : null,
  };
}
export type V4ReportData = ReturnType<typeof buildReportV4>;

/** All founder types, for tests and the share card. */
export const ARCHETYPES = FOUNDER_TYPES;
