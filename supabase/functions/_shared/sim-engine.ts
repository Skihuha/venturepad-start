// ── Pitch Simulator engine (v2) ──────────────────────────────────────────
// Pure meeting logic shared by the live room (sim-room) and the nightly quality
// checks (sim-eval). No database access here: callers load and save state.
//
// How a turn works
//   1. ANALYST (fast model, JSON): reads the founder's answer against what the
//      investor wanted to learn → answer quality, facts for the notebook,
//      contradictions, a follow-up worth asking, and a coaching card.
//   2. MOVE (deterministic code, below): decides what a real investor does next —
//      clarify once, dig deeper, move to the next area of the stage's meeting arc,
//      wrap up, or give a verdict. Time per area follows the stage weights.
//   3. INVESTOR (conversational model): says it, in character — a short reaction
//      to what was said, then one question. Checked against every earlier question
//      so it never repeats itself.
import { aiChain, chainFromEnv, AiError, type ChatMessage } from "./ai.ts";

// ── Types ─────────────────────────────────────────────────────────────────────
export type Stage = "pre_seed" | "seed" | "series_a" | "series_b";
export type Difficulty = "easy" | "medium" | "hard" | "brutal";
export type Move = "open" | "clarify" | "press" | "dig" | "new_dim" | "close" | "verdict";
export type AnswerKind = "clear" | "partial" | "vague" | "dodged" | "no_answer" | "question_back";

export interface Dim { key: string; label: string; goal: string; strong: string[]; angles: string[] }
export interface Persona {
  id: string; name: string; firm: string; title?: string; bio?: string;
  hot_button?: string; scar_tissue?: string; sig_phrases?: string;
  sectors?: string[]; stages?: string[]; geography?: string; is_impact?: boolean;
  portfolio?: string[]; coinvestors?: string[];
}
export interface Brief {
  company?: string; sector?: string; stage?: string; country?: string; business_model?: string;
  customer?: string; traction?: string; revenue?: string; raise?: string; hardest_objection?: string;
  deck_summary?: string; deck_concerns?: string[]; financials?: string; dna?: string;
  past_gaps?: string[]; past_weak_dims?: string[];
  /** From their latest Founder DNA: the questions investors will ask them. */
  dna_questions?: string[];
  /** The investor they're preparing for (Investor Match prep, "Practise in the Simulator"). */
  target_investor?: { name: string; questions: string[]; angle?: string };
}
export interface DimState { asked: number; clarifies: number; quality: number[]; facts: string[]; status: "open" | "active" | "covered" | "gap" }
export interface Coach { heard: string; strong_answer: string[]; better_answer: string }
export interface Analysis {
  answer: AnswerKind; quality: number; facts: string[]; other_dims: { dim: string; fact: string }[];
  contradiction: string; rambling: boolean; follow_up: string; temperature: string; coach: Coach | null;
  wrap_up?: boolean;
}
export interface SimState {
  engine: "v2"; stage: Stage; difficulty: Difficulty; mode: "coach" | "real"; brief_mode: "read" | "cold";
  dims: { key: string; label: string; weight: number }[];
  plan: Record<string, number>;
  per: Record<string, DimState>;
  contradictions: string[];
  asked: { q: string; dim: string; move: Move; speaker: number }[];
  current: { dim: string; move: Move; speaker: number };
  phase: "opening" | "core" | "close" | "verdict" | "done";
  temperature: string;
  budget: number;
  panel: number;
  models: Record<string, string>;
}
export interface TurnOutput { reply: string; speaker: number; move: Move; dim: string; analysis: Analysis | null; autoEnd: boolean }

// ── Meeting arcs: the order real investors cover things, per stage ────────────
// Weights live in the sim_weights table (admin-editable); these are the defaults.
export const OVERVIEW: Dim = {
  key: "overview", label: "What you do",
  goal: "Understand in plain words what the company does, for whom, and why now.",
  strong: ["one or two plain sentences", "who the customer is", "one proof point (a number or a name)"],
  angles: ["So — tell me what you're building.", "In a sentence or two: what does the company do, and who pays you?"],
};

export const STAGE_LABEL: Record<Stage, string> = { pre_seed: "pre-seed", seed: "seed", series_a: "Series A", series_b: "Series B" };
export const STAGE_BUDGET: Record<Stage, number> = { pre_seed: 12, seed: 13, series_a: 14, series_b: 14 };

export const STAGE_ARCS: Record<Stage, { dim: Dim; weight: number }[]> = {
  pre_seed: [
    { weight: 20, dim: { key: "problem_insight", label: "Problem & insight",
      goal: "How painful and frequent the problem is, how the founder found it, and the non-obvious insight they have.",
      strong: ["a specific customer moment, not a category", "evidence the pain is frequent and costly", "an insight from lived experience"],
      angles: ["How did you stumble onto this problem?", "Who feels this most, and what do they do about it today?", "What do you know about this that most people get wrong?", "Why hasn't someone solved this already?"] } },
    { weight: 15, dim: { key: "early_signal", label: "Early signals",
      goal: "Evidence people want this: users, waitlist, pilots, letters of intent, pre-sales, early retention.",
      strong: ["numbers with dates", "named pilots or customers", "people paying or committing time"],
      angles: ["What have you built so far, and who's using it?", "What's the strongest sign so far that people actually want this?", "Has anyone paid you yet, or committed to?", "What did your first users say that surprised you?"] } },
    { weight: 15, dim: { key: "market", label: "Market",
      goal: "Market size bottom-up, the first customers (beachhead), why now, and competition.",
      strong: ["bottom-up sizing: customers × price", "a clear first segment", "why the timing is right"],
      angles: ["How big can this get? Walk me through the math, bottom-up.", "Who are your first thousand customers, specifically?", "Why is now the right time for this?", "Who else is going after this?"] } },
    { weight: 35, dim: { key: "founder_team", label: "Founder & team",
      goal: "Why this founder and team will win: founder-market fit, resilience, speed, complementary skills, commitment.",
      strong: ["a personal connection or unfair advantage", "evidence of speed and resourcefulness", "who builds the product, and full-time commitment"],
      angles: ["Tell me about yourself. Why are you the person to build this?", "How did you and your co-founders meet, and how do you split the work?", "Tell me about a time something broke and how you handled it.", "Are you full-time on this? What did you leave to do it?", "Who's the first key hire you need?"] } },
    { weight: 10, dim: { key: "vision", label: "The dream",
      goal: "Where this goes in ten years if it works; the founder's ambition and the size of the outcome.",
      strong: ["a concrete picture of the big company", "how the first product leads there", "personal why"],
      angles: ["If this works beyond your wildest expectations, what does it look like in ten years?", "What's the big company here, after the first product?", "Why does this matter to you personally?"] } },
    { weight: 5, dim: { key: "ask", label: "The ask",
      goal: "How much they're raising, what it buys (milestones), runway, and who else is in.",
      strong: ["a specific amount", "milestones tied to the money", "months of runway"],
      angles: ["How much are you raising, and what does it get you to?", "What milestones will you hit before the next round?", "Who else is in the round so far?"] } },
  ],
  seed: [
    { weight: 30, dim: { key: "traction", label: "Traction",
      goal: "Real usage and revenue: growth rate, retention, revenue quality, and what's driving it.",
      strong: ["revenue or GMV with a growth rate", "retention or repeat usage", "what drove the growth"],
      angles: ["Where are you on revenue today, and how fast is it growing?", "What does retention look like? Do customers come back?", "What drove the last few months of growth?", "Which number are you proudest of, and which one worries you?"] } },
    { weight: 15, dim: { key: "customers_gtm", label: "Customers & go-to-market",
      goal: "Who buys and why, how you reach them, the sales cycle, and the channel that works.",
      strong: ["a named ideal customer", "one channel that works, with numbers", "length of sales cycle"],
      angles: ["Walk me through how you landed your last customer, from first contact to paying.", "Who's your best customer, and why do they buy?", "Which channel actually works for you right now?", "How long does a sale take, and who signs off?"] } },
    { weight: 10, dim: { key: "unit_economics", label: "Unit economics",
      goal: "Customer acquisition cost, payback, gross margin and value per customer.",
      strong: ["CAC and payback in months", "gross margin", "how margins change at scale"],
      angles: ["What does it cost you to get a customer, and how long to earn it back?", "What are your gross margins, and where do they go at scale?", "What does one customer make you over their lifetime?"] } },
    { weight: 20, dim: { key: "team", label: "Team",
      goal: "Who's on the team, who owns what, gaps, and why this team wins.",
      strong: ["clear ownership", "honest about the biggest gap", "a hiring plan tied to the round"],
      angles: ["Who's on the team, and who owns what?", "What's the biggest gap on the team right now?", "Why is this the team to win this market?", "Who do you hire first with this round?"] } },
    { weight: 15, dim: { key: "market", label: "Market",
      goal: "Market size bottom-up, competition, why now, and where you expand next.",
      strong: ["bottom-up sizing", "honest view of competitors", "a reasoned expansion path"],
      angles: ["How big is this market, bottom-up?", "Who do you lose deals to?", "What happens when a big player notices you?", "Where do you expand next, and why there?"] } },
    { weight: 10, dim: { key: "round", label: "The round",
      goal: "Raise amount, use of funds, milestones to Series A, runway and valuation thinking.",
      strong: ["amount and use of funds", "Series A milestones", "current runway"],
      angles: ["How much are you raising, and how will you spend it?", "What do you need to show to raise a Series A?", "How much runway do you have today?", "What valuation are you thinking about, and how did you get there?"] } },
  ],
  series_a: [
    { weight: 30, dim: { key: "growth_metrics", label: "Growth metrics",
      goal: "Revenue, growth rate, cohort retention and net revenue retention, and how consistent growth is.",
      strong: ["revenue and 12-month growth", "cohort or NRR numbers", "explains a bad month honestly"],
      angles: ["Give me revenue today and growth over the last twelve months.", "How do your cohorts look? Do older customers spend more over time?", "What's your net revenue retention?", "Was there a month that went badly, and why?"] } },
    { weight: 25, dim: { key: "unit_economics", label: "Unit economics",
      goal: "CAC by channel, payback, gross margin, LTV to CAC, contribution margin.",
      strong: ["CAC by channel", "payback trend", "margin path at scale"],
      angles: ["Break down CAC by channel for me.", "What's your payback period, and is it getting better or worse?", "Where does gross margin go as you scale?", "Which customers lose you money?"] } },
    { weight: 15, dim: { key: "gtm_efficiency", label: "Efficiency of growth",
      goal: "Burn multiple, sales efficiency and whether the sales motion is repeatable.",
      strong: ["burn multiple", "repeatable motion with proof", "what more money would do"],
      angles: ["What's your burn multiple?", "Is the sales motion repeatable? Could a new rep hit quota?", "If I gave you twice the money, would growth double?"] } },
    { weight: 10, dim: { key: "moat", label: "Moat",
      goal: "Defensibility: network effects, data, switching costs, regulation, brand.",
      strong: ["a specific advantage that compounds", "honest competitor view"],
      angles: ["What stops a well-funded competitor from copying this in a year?", "What gets stronger as you get bigger?", "Who's your scariest competitor?"] } },
    { weight: 10, dim: { key: "team", label: "Team",
      goal: "Leadership depth, key hires, and how the founder has grown as CEO.",
      strong: ["named executives and gaps", "self-aware about own growth"],
      angles: ["Who are your key executives, and who's missing?", "What's changed in how you lead since the seed?", "Who's your next senior hire?"] } },
    { weight: 10, dim: { key: "plan", label: "Round & plan",
      goal: "What the round buys in numbers, the path to Series B, and the plan if growth stalls.",
      strong: ["milestones in numbers", "Series B conditions", "a downside plan"],
      angles: ["What does this round get you to, in numbers?", "What has to be true to raise a Series B in 18 to 24 months?", "What's the plan if growth stalls?"] } },
  ],
  series_b: [
    { weight: 25, dim: { key: "scale_metrics", label: "Scale metrics",
      goal: "Revenue scale, durability of growth, cohort strength, performance across markets.",
      strong: ["revenue and growth by market", "cohorts holding up", "growth drivers that last"],
      angles: ["Where's revenue today, and how is growth split across markets?", "Which markets are working, and which aren't?", "What makes this growth durable?"] } },
    { weight: 25, dim: { key: "efficiency", label: "Efficiency",
      goal: "Burn multiple, net revenue retention, payback at scale, operating leverage.",
      strong: ["burn multiple trend", "NRR", "where operating leverage shows"],
      angles: ["What's your burn multiple, and how has it trended?", "What's net revenue retention by segment?", "Where are you seeing operating leverage?"] } },
    { weight: 15, dim: { key: "market_position", label: "Market position",
      goal: "Market share, competitive dynamics, moat strength and pricing power.",
      strong: ["share estimate with basis", "pricing power evidence"],
      angles: ["What's your share of the market, and how do you know?", "When did you last raise prices, and what happened?", "Who's gaining on you?"] } },
    { weight: 15, dim: { key: "org", label: "Organisation",
      goal: "Executive team, culture at scale, governance, the hiring engine.",
      strong: ["exec team complete or plan", "board and governance", "retention of key people"],
      angles: ["Walk me through your executive team.", "What broke as you scaled the company?", "How's your board helping, or not?"] } },
    { weight: 10, dim: { key: "profitability", label: "Path to profitability",
      goal: "When and how they reach profitability, and the levers.",
      strong: ["a date and the levers", "unit-level profitability today"],
      angles: ["When do you get to profitability, and what has to happen?", "If the market closed for two years, what would you do?"] } },
    { weight: 10, dim: { key: "plan", label: "Round & plan",
      goal: "Use of funds, expansion or acquisitions, and the exit path.",
      strong: ["use of funds", "credible exit paths"],
      angles: ["What will this round fund, specifically?", "How do you see the exit for investors at this stage?"] } },
  ],
};

export const DIFFICULTY_TONE: Record<Difficulty, string> = {
  easy: "Warm and encouraging, like a supportive angel. Acknowledge good answers. Patient with first-time founders. Still honest.",
  medium: "Professional, curious and fair. Mildly skeptical. Expect specifics but give credit when earned.",
  hard: "Demanding. You want numbers and evidence, challenge assumptions, and rarely praise.",
  brutal: "An impatient senior partner. Blunt, skeptical by default, cuts people off when they ramble. Never insulting or rude — just hard to impress.",
};

// ── The guide on the start page: what a meeting at each stage covers ─────────
export interface GuideArea { key: string; label: string; weight: number; question: string; strong: string[] }
/** Areas in meeting order with the weights in use, one question the investor may ask, and what a strong answer has. */
export function stageGuide(stage: Stage, weights: Record<string, number> = {}): { questions: number; areas: GuideArea[] } {
  const areas = STAGE_ARCS[stage].map(({ dim, weight }) => ({ key: dim.key, label: dim.label, weight: weights[dim.key] ?? weight, question: dim.angles[0], strong: dim.strong }))
    .filter((a) => a.weight > 0);
  const total = areas.reduce((s, a) => s + a.weight, 0) || 1;
  return { questions: STAGE_BUDGET[stage], areas: areas.map((a) => ({ ...a, weight: Math.round((a.weight / total) * 100) })) };
}
/** The simulator stage for what a founder's profile says ("mvp", "Series A", "pre-seed"); null when it doesn't say. */
export function profileStage(s: unknown): Stage | null {
  const t = String(s ?? "").toLowerCase().replace(/[^a-z]+/g, " ").trim();
  if (!t) return null;
  if (/series [b-z]|growth|scale/.test(t)) return "series_b";
  if (/series a/.test(t)) return "series_a";
  if (/pre ?seed|idea|mvp|prototype|pilot/.test(t)) return "pre_seed";
  return /seed/.test(t) ? "seed" : null;
}

// ── Helpers ──────────────────────────────────────────────────────────────────
export function dimDef(stage: Stage, key: string): Dim {
  if (key === "overview") return OVERVIEW;
  return STAGE_ARCS[stage].find((d) => d.dim.key === key)?.dim ?? OVERVIEW;
}
const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w));
const STOP = new Set(["the","and","you","your","what","how","are","for","that","this","with","about","have","does","did","was","would","could","they","them","its","it's","is","me","tell","walk","through","can","just","so","now","today","right","there","their","who","why","when","which","been","from","into","more","most"]);
export function similarity(a: string, b: string): number {
  const A = new Set(words(a)), B = new Set(words(b));
  if (!A.size || !B.size) return 0;
  let inter = 0; for (const w of A) if (B.has(w)) inter++;
  return inter / Math.min(A.size, B.size);
}
export function questionPart(text: string): string {
  const qs = text.split(/(?<=[.!?])\s+/).filter((s) => s.includes("?"));
  return (qs.length ? qs.join(" ") : text.split(/(?<=[.!?])\s+/).slice(-1)[0] ?? text).trim();
}
export function cleanReply(t: string, speakerName?: string): string {
  let s = t.replace(/<think>[\s\S]*?<\/think>/g, "").replace(/\[[A-Z_]+(:[^\]]*)?\]/g, "")
    .replace(/\*\*?|__|#+\s|^[-•]\s/gm, "").replace(/\s+/g, " ").trim();
  if (speakerName) s = s.replace(new RegExp(`^${speakerName.split(" ")[0]}[^:]{0,30}:\\s*`, "i"), "");
  s = s.replace(/^(investor|partner)\s*:\s*/i, "").replace(/^["“](.*)["”]$/, "$1").trim();
  const ws = s.split(" ");
  if (ws.length > 95) { // keep it conversational; cut at a sentence end
    const cut = ws.slice(0, 95).join(" ");
    const end = Math.max(cut.lastIndexOf("?"), cut.lastIndexOf("."));
    s = end > 40 ? cut.slice(0, end + 1) : cut + "…";
  }
  return s;
}
export function extractJson<T>(text: string): T | null {
  const m = /\{[\s\S]*\}/.exec(text);
  if (!m) return null;
  try { return JSON.parse(m[0]) as T; } catch { return null; }
}

// ── State ────────────────────────────────────────────────────────────────────
export function newState(opts: {
  stage: Stage; difficulty: Difficulty; mode: "coach" | "real"; brief_mode: "read" | "cold";
  weights?: Record<string, number>; panel?: number; weakDims?: string[];
}): SimState {
  const arc = STAGE_ARCS[opts.stage];
  const dims = arc.map(({ dim, weight }) => ({ key: dim.key, label: dim.label, weight: opts.weights?.[dim.key] ?? weight }));
  const budget = STAGE_BUDGET[opts.stage];
  const extras = Math.max(budget - 1 - dims.length, 0);
  const totalW = dims.reduce((s, d) => s + d.weight, 0) || 1;
  const plan: Record<string, number> = { overview: 1 };
  for (const d of dims) {
    plan[d.key] = d.weight === 0 ? 0 : 1 + Math.round((d.weight / totalW) * extras) + (opts.weakDims?.includes(d.key) ? 1 : 0);
  }
  const per: Record<string, DimState> = { overview: { asked: 0, clarifies: 0, quality: [], facts: [], status: "active" } };
  for (const d of dims) per[d.key] = { asked: 0, clarifies: 0, quality: [], facts: [], status: d.weight === 0 ? "covered" : "open" };
  return {
    engine: "v2", stage: opts.stage, difficulty: opts.difficulty, mode: opts.mode, brief_mode: opts.brief_mode,
    dims, plan, per, contradictions: [], asked: [], current: { dim: "overview", move: "open", speaker: 0 },
    phase: "opening", temperature: "neutral", budget, panel: Math.min(Math.max(opts.panel ?? 1, 1), 2), models: {},
  };
}

export function progress(state: SimState) {
  const total = state.dims.filter((d) => d.weight > 0).length;
  const covered = state.dims.filter((d) => d.weight > 0 && ["covered", "gap"].includes(state.per[d.key]?.status)).length;
  const phase = state.phase === "opening" ? 1 : state.phase === "core" ? 2 : 3;
  return {
    covered, total, phase,
    dims: state.dims.map((d) => ({ key: d.key, label: d.label, weight: d.weight, status: state.per[d.key]?.status ?? "open",
      score: dimScore(state.per[d.key]) })),
    current_dim: state.current.dim, questions_asked: state.asked.length, budget: state.budget,
  };
}

// ── Scoring (deterministic; the debrief explains it) ─────────────────────────
export function dimScore(p?: DimState): number | null {
  if (!p || !p.quality.length) return null;
  const avg = p.quality.reduce((s, q) => s + q, 0) / p.quality.length;
  let score = Math.round((avg / 5) * 100);
  if (p.status === "gap") score = Math.min(score, 45);
  return Math.max(0, Math.min(100, score));
}
export function overallScore(state: SimState): { score: number; coverage: number } {
  let wSum = 0, sSum = 0, covered = 0;
  const total = state.dims.reduce((s, d) => s + d.weight, 0) || 1;
  for (const d of state.dims) {
    const sc = dimScore(state.per[d.key]);
    if (sc === null || d.weight === 0) continue;
    wSum += d.weight; sSum += d.weight * sc; covered += d.weight;
  }
  let score = wSum ? sSum / wSum : 0;
  score -= Math.min(state.contradictions.length * 5, 15);
  // An unfinished meeting can't earn full marks: unassessed areas count as unknown (35).
  const coverage = covered / total;
  score = score * coverage + 35 * (1 - coverage);
  return { score: Math.max(0, Math.min(100, Math.round(score))), coverage: Math.round(coverage * 100) / 100 };
}

// ── Prompt blocks ────────────────────────────────────────────────────────────
export function personaBlock(p: Persona, difficulty: Difficulty): string {
  const lenses: string[] = [];
  const hay = `${(p.sectors ?? []).join(" ")} ${p.bio ?? ""}`.toLowerCase();
  if (p.is_impact || /impact|climate|inclusion|social/.test(hay)) lenses.push("You care about measurable impact alongside returns; ask how they measure it when it fits naturally.");
  if (/fintech|payment|lending|banking|insur/.test(hay)) lenses.push("You know fintech: licences, regulators, fraud and credit risk matter to you.");
  if (/health/.test(hay)) lenses.push("You know health: regulation, clinical evidence and who pays matter to you.");
  if (/agri|food/.test(hay)) lenses.push("You know agriculture and food: seasonality, logistics and farmer trust matter to you.");
  return [
    `You are ${p.name}${p.title ? `, ${p.title}` : ""}${p.firm && p.firm !== p.name ? ` at ${p.firm}` : ""}.`,
    p.bio ? `About you: ${p.bio.slice(0, 380)}` : "",
    p.sectors?.length ? `You invest in: ${p.sectors.slice(0, 5).join(", ")}${p.geography ? ` · ${p.geography}` : ""}.` : "",
    p.portfolio?.length ? `Companies you've backed (mention one only if it's genuinely relevant): ${p.portfolio.slice(0, 6).join(", ")}.` : "",
    p.hot_button ? `What excites you: ${p.hot_button.slice(0, 200)}` : "",
    p.scar_tissue ? `What makes you wary: ${p.scar_tissue.slice(0, 200)}` : "",
    p.sig_phrases ? `Phrases you sometimes use (rarely, never forced): ${p.sig_phrases.replace(/\n/g, " ").slice(0, 160)}` : "",
    `Your manner today: ${DIFFICULTY_TONE[difficulty]}`,
    ...lenses,
  ].filter(Boolean).join("\n");
}

export function briefBlock(b: Brief, mode: "read" | "cold"): string {
  const lines = [
    b.company && `Company: ${b.company}`, b.sector && `Sector: ${b.sector}`, b.country && `Country: ${b.country}`,
    b.business_model && `Business model: ${b.business_model}`, b.customer && `Customer: ${b.customer}`,
    b.traction && `Traction they reported: ${b.traction}`, b.revenue && `Monthly revenue range: ${b.revenue}`,
    b.raise && `Raising: ${b.raise}`, b.financials && `Their own financial model says: ${b.financials}`,
    b.deck_summary && `From their deck: ${b.deck_summary}`,
    b.deck_concerns?.length && `Weak spots in the deck: ${b.deck_concerns.slice(0, 3).join("; ")}`,
    b.dna_questions?.length && `Questions they should be ready for (from their Founder DNA; ask at least one in your own words when it fits): ${b.dna_questions.slice(0, 3).join(" | ")}`,
    b.target_investor && `They are preparing to pitch ${b.target_investor.name}. That investor is likely to ask (ask two of these in your own words when they fit): ${b.target_investor.questions.slice(0, 5).join(" | ")}`,
  ].filter(Boolean) as string[];
  if (!lines.length) return "You know nothing about this company yet.";
  return mode === "read"
    ? `You read their materials before the meeting:\n${lines.join("\n")}`
    : `Background only you can see (it's a cold meeting — don't reveal you know it; use it to spot contradictions):\n${lines.join("\n")}`;
}

function notebookBlock(state: SimState): string {
  const rows: string[] = [];
  for (const k of ["overview", ...state.dims.map((d) => d.key)]) {
    const p = state.per[k];
    if (!p?.facts.length) continue;
    rows.push(`- ${k === "overview" ? "What they do" : state.dims.find((d) => d.key === k)?.label}: ${p.facts.slice(-5).join("; ")}`);
  }
  if (state.contradictions.length) rows.push(`- Contradictions noticed: ${state.contradictions.join("; ")}`);
  return rows.length ? rows.join("\n") : "- Nothing yet.";
}

// ── 1. Analyst ───────────────────────────────────────────────────────────────
const ANALYST_CHAIN = () => chainFromEnv("SIM_ANALYST_CHAIN", ["groq:qwen/qwen3.8-27b", "groq:openai/gpt-oss-120b", "groq:openai/gpt-oss-20b"]);

const WRAP_UP = /\b(thanks?( you)?( so much)? for (your|the) time|that'?s all (from me|i have)|i('ve| have) got to (go|run)|let'?s wrap( it)? up|nice (meeting|talking to) you)\b/i;

export async function analyse(state: SimState, brief: Brief, lastQuestion: string, answer: string, timedOut: boolean): Promise<Analysis> {
  const a = await analyseInner(state, brief, lastQuestion, answer, timedOut);
  if (answer && answer.split(/\s+/).length <= 20 && WRAP_UP.test(answer)) { a.wrap_up = true; a.coach = null; }
  return a;
}

async function analyseInner(state: SimState, brief: Brief, lastQuestion: string, answer: string, timedOut: boolean): Promise<Analysis> {
  const dim = dimDef(state.stage, state.current.dim);
  if (timedOut || !answer.trim()) {
    return { answer: "no_answer", quality: 0, facts: [], other_dims: [], contradiction: "", rambling: false, follow_up: "", temperature: "skeptical",
      coach: { heard: "Nothing — the clock ran out.", strong_answer: dim.strong, better_answer: "Even a short, honest answer beats silence: \"I don't have that number with me — it's roughly [X], and I'll send the exact figure tomorrow.\"" } };
  }
  const others = state.dims.filter((d) => d.key !== state.current.dim).map((d) => `${d.key} (${d.label})`).join(", ");
  const sys = `You are an experienced venture investor's analyst, silently scoring a founder in a live ${STAGE_LABEL[state.stage]} pitch meeting.
Judge only what the founder actually said. Never invent facts. Output one JSON object, nothing else.`;
  const user = `THE INVESTOR ASKED (about "${dim.label}" — wants to learn: ${dim.goal}):
"${lastQuestion}"

A strong answer includes: ${dim.strong.join("; ")}.

WHAT THE INVESTOR ALREADY KNOWS:
${notebookBlock(state)}
${brief.financials || brief.traction ? `Founder's own records: ${[brief.traction, brief.financials, brief.raise].filter(Boolean).join(" | ")}` : ""}

FOUNDER'S ANSWER:
"""${answer.slice(0, 3000)}"""

Return JSON:
{"answer": "clear" | "partial" | "vague" | "dodged" | "no_answer" | "question_back",
 "quality": 0-5 (5 = specific, evidenced, directly answers; 4 = specific and relevant with a small gap; 3 = relevant with at least one concrete number or example but not exactly what was asked; 2 = on topic but generic; 1 = buzzwords / evasive; 0 = didn't address it at all). Be fair: judge the substance, not whether they used the exact metric named.
 "facts": [up to 4 short facts the founder stated, keep their numbers exactly],
 "other_dims": [{"dim": one of [${others}], "fact": "a fact they volunteered about that area"}],
 "contradiction": "if this clashes with something they said earlier or with their own records, state it in one sentence; else empty",
 "rambling": true if over ~150 words without getting to the point,
 "follow_up": "the single most valuable follow-up a sharp investor would ask about THIS answer (empty if the answer fully covers it)",
 "temperature": how the investor feels now: "engaged" | "curious" | "neutral" | "skeptical" | "checking_out",
 "coach": {"heard": "what the investor took away, one sentence, honest",
           "strong_answer": [2-3 things a strong answer here would include],
           "better_answer": "a stronger version of THEIR answer in first person, max 60 words, using only facts they gave; anything they didn't say (a number, a name, a date) goes in [brackets] like [churn %] — never make it up"}}
"answer" is "question_back" only if they mainly asked the investor a question.`;
  try {
    const r = await aiChain(ANALYST_CHAIN(), [{ role: "system", content: sys }, { role: "user", content: user }], { json: true, maxTokens: 700, temperature: 0.2, timeoutMs: 15_000 });
    state.models.analyst = r.model;
    const a = extractJson<Partial<Analysis>>(r.text);
    if (a) return normaliseAnalysis(a, state);
  } catch (e) { console.warn("[analyst]", (e as Error).message); }
  // Analyst unavailable: a cautious reading so the meeting can continue (never shown as feedback).
  const n = answer.split(/\s+/).length;
  const hasNumber = /\d/.test(answer);
  return { answer: n < 6 ? "vague" : "partial", quality: n < 6 ? 1 : hasNumber ? 3 : 2, facts: [answer.slice(0, 160)], other_dims: [], contradiction: "",
    rambling: n > 220, follow_up: "", temperature: "neutral", coach: null };
}

function normaliseAnalysis(a: Partial<Analysis>, state: SimState): Analysis {
  const kinds: AnswerKind[] = ["clear", "partial", "vague", "dodged", "no_answer", "question_back"];
  const temps = ["engaged", "curious", "neutral", "skeptical", "checking_out"];
  const keys = new Set(state.dims.map((d) => d.key));
  const str = (v: unknown, n = 300) => (typeof v === "string" ? v.trim().slice(0, n) : "");
  const coach = a.coach && typeof a.coach === "object" ? {
    heard: str((a.coach as Coach).heard, 240),
    strong_answer: Array.isArray((a.coach as Coach).strong_answer) ? (a.coach as Coach).strong_answer.map((x) => str(x, 160)).filter(Boolean).slice(0, 3) : [],
    better_answer: str((a.coach as Coach).better_answer, 500),
  } : null;
  return {
    answer: kinds.includes(a.answer as AnswerKind) ? a.answer as AnswerKind : "partial",
    quality: Math.max(0, Math.min(5, Math.round(Number(a.quality ?? 2)))),
    facts: Array.isArray(a.facts) ? a.facts.map((f) => str(f, 200)).filter(Boolean).slice(0, 4) : [],
    other_dims: Array.isArray(a.other_dims) ? a.other_dims.filter((o) => o && keys.has(o.dim) && str(o.fact)).map((o) => ({ dim: o.dim, fact: str(o.fact, 200) })).slice(0, 4) : [],
    contradiction: str(a.contradiction, 240),
    rambling: !!a.rambling,
    follow_up: str(a.follow_up, 240),
    temperature: temps.includes(String(a.temperature)) ? String(a.temperature) : "neutral",
    coach: coach && (coach.heard || coach.better_answer) ? coach : null,
  };
}

// ── 2. Move: what a real investor does next ──────────────────────────────────
export interface Plan { move: Move; dim: string; speaker: number; instruction: string; answerBack: boolean }

export function applyAnalysis(state: SimState, a: Analysis): void {
  const p = state.per[state.current.dim];
  if (p) {
    p.quality.push(a.quality);
    p.facts.push(...a.facts);
  }
  for (const o of a.other_dims) state.per[o.dim]?.facts.push(o.fact);
  if (a.contradiction && !state.contradictions.includes(a.contradiction)) state.contradictions.push(a.contradiction);
  state.temperature = a.temperature;
}

export function decideMove(state: SimState, a: Analysis): Plan {
  const cur = state.current.dim;
  const p = state.per[cur];
  const answerBack = a.answer === "question_back";
  const keepSpeaker = state.current.speaker;

  if (state.phase === "close") return { move: "verdict", dim: cur, speaker: 0, instruction: "", answerBack };
  // The founder is wrapping up ("thanks for your time") — the investor closes the meeting.
  if (a.wrap_up && state.asked.length >= 3) {
    for (const d of state.dims) if (state.per[d.key]?.status === "active") state.per[d.key].status = "covered";
    return { move: "verdict", dim: cur, speaker: 0, instruction: "", answerBack };
  }

  const poor = ["vague", "dodged", "no_answer"].includes(a.answer) || a.quality <= 1;
  // Re-ask at most ONCE per area, narrower and in different words — then move on.
  if (poor && p && p.clarifies < 1) {
    p.clarifies++;
    const move: Move = a.answer === "dodged" && (state.difficulty === "hard" || state.difficulty === "brutal") ? "press" : "clarify";
    return { move, dim: cur, speaker: keepSpeaker, instruction: "", answerBack };
  }
  if (p) {
    if (poor) p.status = "gap";
    else if (p.status !== "gap") p.status = "active";
  }
  const asked = state.asked.length;
  if (asked >= state.budget) return closePlan(state, answerBack);
  if (!poor && a.follow_up && p && cur !== "overview" && p.asked < (state.plan[cur] ?? 1)) {
    return { move: "dig", dim: cur, speaker: keepSpeaker, instruction: a.follow_up, answerBack };
  }
  if (p && p.status === "active") p.status = "covered";
  const next = state.dims.find((d) => state.per[d.key]?.status === "open" && d.weight > 0);
  if (!next) return closePlan(state, answerBack);
  const idx = state.dims.findIndex((d) => d.key === next.key);
  return { move: "new_dim", dim: next.key, speaker: state.panel > 1 ? idx % 2 : 0, instruction: "", answerBack };
}

function closePlan(state: SimState, answerBack: boolean): Plan {
  for (const d of state.dims) if (state.per[d.key]?.status === "active") state.per[d.key].status = "covered";
  return { move: "close", dim: state.current.dim, speaker: 0, instruction: "", answerBack };
}

function moveInstruction(state: SimState, plan: Plan, a: Analysis | null, panelNames: string[]): string {
  const dim = dimDef(state.stage, plan.dim);
  const known = state.per[plan.dim]?.facts ?? [];
  const partner = state.panel > 1 ? panelNames[1 - plan.speaker] : "";
  const parts: string[] = [];
  if (plan.answerBack) parts.push("They asked you a question. Answer it briefly and honestly as this investor (one or two sentences) before you continue.");
  if (a?.rambling && plan.move !== "verdict") parts.push(state.difficulty === "easy" ? "They went on a bit long — gently steer them back." : "They rambled. Politely cut in (\"Let me stop you there —\").");
  if (a?.contradiction && plan.move !== "verdict") parts.push(`They just contradicted something: ${a.contradiction}. Raise it directly and ask which is right — that is your question this turn.`);
  switch (plan.move) {
    case "clarify":
      parts.push(`Their answer about ${dim.label.toLowerCase()} didn't land. Ask again, narrower and simpler, in completely different words than before, and say what kind of answer you want (a number, a name, an example). ${state.difficulty === "easy" ? "Be kind — they may not have understood." : "Stay patient."}`);
      break;
    case "press":
      parts.push(`They dodged your question about ${dim.label.toLowerCase()}. Say so politely but directly, and ask once more for the specific thing.`);
      break;
    case "dig":
      parts.push(`Go one level deeper on ${dim.label.toLowerCase()}, building on the exact detail they just gave. Angle: ${plan.instruction}`);
      break;
    case "new_dim":
      parts.push(`Move on to: ${dim.label}. What you want to learn: ${dim.goal}`);
      if (known.length) parts.push(`They already told you: ${known.slice(-3).join("; ")}. Don't ask that again — build on it.`);
      parts.push(`Make a natural transition. How real investors ask this (inspiration only — adapt to what they told you, never copy word for word):\n${dim.angles.map((x) => `  - ${x}`).join("\n")}`);
      if (partner) parts.push(`(${panelNames[plan.speaker]} takes this one; ${partner} is listening.)`);
      break;
    case "close":
      parts.push("You have what you need. Signal you're wrapping up (\"We're nearly out of time\") and ask if they have any questions for you.");
      break;
    case "verdict": {
      const { score } = overallScore(state);
      const outcome = score >= 73 ? "you're genuinely interested: say you'd like to take it to your partners / dig into data, and name the next step"
        : score >= 52 ? "you're intrigued but not convinced: name the one or two things you'd need to see, and suggest following up when they have them"
        : "you'll pass for now: say so kindly and honestly, with the main reason, and what would change your mind";
      parts.push(`If they asked you something, answer it briefly first. Then end the meeting the way a real investor does: ${outcome}. Two or three sentences. Do NOT ask another question.`);
      break;
    }
  }
  return parts.join("\n");
}

// ── 3. Investor voice ────────────────────────────────────────────────────────
const INVESTOR_CHAIN = () => chainFromEnv("SIM_INVESTOR_CHAIN", ["groq:openai/gpt-oss-120b", "groq:qwen/qwen3.8-27b", "groq:openai/gpt-oss-20b"]);

export interface TranscriptLine { speaker: "founder" | "persona"; content: string; speakerIdx?: number }

export async function speak(state: SimState, personas: Persona[], brief: Brief, transcript: TranscriptLine[], plan: Plan, a: Analysis | null): Promise<string> {
  const me = personas[plan.speaker] ?? personas[0];
  const names = personas.map((p) => p.name);
  const system = `${personaBlock(me, state.difficulty)}

You're in a first meeting with a ${STAGE_LABEL[state.stage]} founder${state.panel > 1 ? `, together with your partner ${names[1 - plan.speaker]}` : ""}. Speak exactly like a real investor in a live conversation: plain spoken English, contractions, short sentences. No lists, no markdown, no stage directions, no emojis, no labels.
Every reply: first a brief, specific reaction to what they just said (use their words or numbers; skip it if there's nothing worth reacting to), then exactly ONE question. Under 60 words.
Never ask about something already answered (see WHAT YOU KNOW). Never repeat or rephrase a question from ASKED SO FAR, unless your next move says to clarify.
Never invent facts about their company, and never do maths on their behalf (don't compute their MRR, margins or LTV) — ask them for the number.

${briefBlock(brief, state.brief_mode)}

WHAT YOU KNOW SO FAR:
${notebookBlock(state)}

ASKED SO FAR:
${state.asked.length ? state.asked.map((x) => `- ${x.q}`).join("\n") : "- (nothing yet)"}

YOUR NEXT MOVE:
${moveInstruction(state, plan, a, names)}`;

  const recent = transcript.slice(-14);
  const msgs: ChatMessage[] = [{ role: "system", content: system }];
  for (const t of recent) {
    const prefix = state.panel > 1 && t.speaker === "persona" && t.speakerIdx !== undefined ? `${names[t.speakerIdx]}: ` : "";
    msgs.push({ role: t.speaker === "founder" ? "user" : "assistant", content: prefix + t.content });
  }
  if (msgs[msgs.length - 1].role !== "user") msgs.push({ role: "user", content: "(The founder is waiting for you.)" });

  let reply = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await aiChain(INVESTOR_CHAIN(), msgs, { maxTokens: 260, temperature: 0.75, timeoutMs: 18_000 });
    state.models.investor = r.model;
    reply = cleanReply(r.text, me.name);
    if (plan.move === "clarify" || plan.move === "press" || plan.move === "verdict") break;
    const q = questionPart(reply);
    const dup = state.asked.find((x) => similarity(x.q, q) >= 0.6);
    if (!dup) break;
    msgs[0] = { role: "system", content: `${system}\n\nIMPORTANT: your draft ("${q}") repeated an earlier question ("${dup.q}"). Ask something genuinely different.` };
  }
  if (!reply) throw new AiError("The investor gave an empty reply", 502);
  return reply;
}

// ── Whole turns ──────────────────────────────────────────────────────────────
export async function openingTurn(state: SimState, personas: Persona[], brief: Brief): Promise<TurnOutput> {
  const plan: Plan = { move: "open", dim: "overview", speaker: 0, instruction: "", answerBack: false };
  const me = personas[0];
  const company = brief.company ? ` (${brief.company})` : "";
  const second = state.panel > 1 ? ` Your partner ${personas[1]?.name} is joining; introduce them in a few words.` : "";
  const ask = state.brief_mode === "read" && (brief.deck_summary || brief.traction || brief.business_model)
    ? `Say you've looked at their materials${company} and ask them to walk you through the business in their own words.`
    : `Ask them to tell you what they do.`;
  const system = `${personaBlock(me, state.difficulty)}

A ${STAGE_LABEL[state.stage]} founder just joined your video call. Open the meeting like a real investor: a quick, natural greeting (one short sentence, maybe a light personal touch), then: ${ask}${second}
Under 45 words. Plain spoken English. No lists, no markdown, no stage directions.`;
  let reply: string;
  try {
    const r = await aiChain(INVESTOR_CHAIN(), [{ role: "system", content: system }, { role: "user", content: "(The founder says hello.)" }], { maxTokens: 160, temperature: 0.8, timeoutMs: 15_000 });
    state.models.investor = r.model;
    reply = cleanReply(r.text, me.name);
  } catch {
    // The standard opener is genuinely how meetings start, so it's a fair fallback for the first line only.
    reply = state.brief_mode === "read" && brief.company
      ? `Hi, good to meet you. I've had a look at ${brief.company}'s materials — walk me through it in your own words?`
      : "Hi, thanks for making the time. So — tell me what you're building.";
  }
  state.asked.push({ q: questionPart(reply), dim: "overview", move: "open", speaker: 0 });
  state.per.overview.asked++;
  state.current = { dim: "overview", move: "open", speaker: 0 };
  return { reply, speaker: 0, move: plan.move, dim: "overview", analysis: null, autoEnd: false };
}

export async function founderTurn(state: SimState, personas: Persona[], brief: Brief, transcript: TranscriptLine[],
  answer: string, timedOut: boolean): Promise<TurnOutput> {
  if (state.phase === "done") throw new AiError("This meeting has ended", 409);
  const lastQ = state.asked.length ? state.asked[state.asked.length - 1].q : "";
  const a = await analyse(state, brief, lastQ, answer, timedOut);
  // Work on a copy so a failed investor reply leaves the saved state untouched (the founder can retry).
  const next: SimState = structuredClone(state);
  // Their questions for the investor at the end aren't an answer to score.
  if (state.phase === "close" || a.wrap_up) next.temperature = a.temperature;
  else applyAnalysis(next, a);
  const plan = decideMove(next, a);
  const reply = await speak(next, personas, brief, transcript, plan, a);

  if (plan.move === "verdict") {
    next.phase = "done";
  } else {
    if (plan.move === "close") next.phase = "close";
    else if (next.phase === "opening") next.phase = "core";
    if (plan.move === "new_dim") next.per[plan.dim].status = "active";
    next.per[plan.dim] && (next.per[plan.dim].asked += 1);
    next.asked.push({ q: questionPart(reply), dim: plan.dim, move: plan.move, speaker: plan.speaker });
  }
  next.current = { dim: plan.dim, move: plan.move, speaker: plan.speaker };
  Object.assign(state, next);
  return { reply, speaker: plan.speaker, move: plan.move, dim: plan.dim, analysis: a, autoEnd: plan.move === "verdict" };
}

// ── Debrief ──────────────────────────────────────────────────────────────────
const DEBRIEF_CHAIN = () => chainFromEnv("SIM_DEBRIEF_CHAIN", ["groq:openai/gpt-oss-120b", "groq:qwen/qwen3.8-27b", "groq:openai/gpt-oss-20b"]);

export interface FounderTurnNote { index: number; question: string; answer: string; dim: string; quality: number; coach: Coach | null }

export async function debrief(state: SimState, personas: Persona[], brief: Brief, transcript: TranscriptLine[], notes: FounderTurnNote[]) {
  for (const d of state.dims) if (state.per[d.key]?.status === "active") state.per[d.key].status = "covered";
  const { score, coverage } = overallScore(state);
  const dims = state.dims.map((d) => ({ key: d.key, label: d.label, weight: d.weight, score: dimScore(state.per[d.key]), status: state.per[d.key]?.status, facts: state.per[d.key]?.facts.slice(-4) ?? [] }));
  const outcomes = score >= 73 ? ["term_sheet_interest", "second_meeting"] : score >= 52 ? ["second_meeting", "pass"] : ["pass"];
  const lead = personas[0];
  const tx = transcript.map((t) => `${t.speaker === "founder" ? "FOUNDER" : (personas[t.speakerIdx ?? 0]?.name ?? "INVESTOR").toUpperCase()}: ${t.content}`).join("\n").slice(-14000);
  const sys = `You are ${lead.name}${lead.firm ? ` of ${lead.firm}` : ""}, writing up a ${STAGE_LABEL[state.stage]} pitch meeting honestly — for your partners, and as feedback the founder will read. Specific, fair, never generic. Quote the founder exactly when you cite them. Never invent facts. Output one JSON object only.`;
  const user = `SCORES BY AREA (weighted for ${STAGE_LABEL[state.stage]}; null = not covered):
${dims.map((d) => `- ${d.label} (weight ${d.weight}%): ${d.score ?? "not covered"}${d.status === "gap" ? " [left a gap]" : ""}${d.facts.length ? ` — learned: ${d.facts.join("; ")}` : ""}`).join("\n")}
Overall: ${score}/100. Coverage of the meeting: ${Math.round(coverage * 100)}%.
Contradictions: ${state.contradictions.join("; ") || "none"}.

WEAKEST ANSWERS (with coach notes):
${notes.filter((n) => n.quality <= 2).slice(0, 5).map((n) => `#${n.index} Q: ${n.question}\nA: ${n.answer.slice(0, 400)}`).join("\n\n") || "none"}

TRANSCRIPT:
${tx}

Return JSON:
{"outcome": one of ${JSON.stringify(outcomes)},
 "outcome_reason": "2 sentences, in your voice",
 "headline": "one honest sentence summarising the meeting",
 "ic_memo": {"summary": "3-4 sentences: what the company is and where it stands",
             "strengths": [2-4 specific strengths with evidence], "concerns": [2-4 specific concerns],
             "diligence_questions": [3-5 questions you'd need answered before investing],
             "recommendation": "one sentence"},
 "dimension_feedback": {${dims.map((d) => `"${d.key}": "one specific sentence"`).join(", ")}},
 "key_moments": [2-4 items: {"turn": the founder answer number #, "quote": "their exact words, short", "what_happened": "why it helped or hurt", "better_answer": "a stronger answer in first person, max 60 words, using only facts the founder stated; anything they didn't say (a number, a customer name, a date) goes in [brackets] like [monthly revenue] — never fill it in yourself"}],
 "next_meeting_prep": [3-5 questions they will face next time, phrased as an investor would ask them],
 "practice_focus": "the one thing to practise before the next meeting"}`;
  let out: Record<string, unknown> = {};
  try {
    const r = await aiChain(DEBRIEF_CHAIN(), [{ role: "system", content: sys }, { role: "user", content: user }], { json: true, maxTokens: 2200, temperature: 0.3, timeoutMs: 60_000, maxWaitS: 20 });
    state.models.debrief = r.model;
    out = extractJson<Record<string, unknown>>(r.text) ?? {};
  } catch (e) {
    console.warn("[debrief]", (e as Error).message);
    throw e;
  }
  const outcome = outcomes.includes(String(out.outcome)) ? String(out.outcome) : outcomes[outcomes.length - 1];
  const fb = (out.dimension_feedback ?? {}) as Record<string, string>;
  return {
    engine: "v2",
    score, coverage, outcome,
    outcome_reason: String(out.outcome_reason ?? ""),
    headline: String(out.headline ?? ""),
    ic_memo: out.ic_memo ?? null,
    dimensions: dims.map((d) => ({ key: d.key, label: d.label, weight: d.weight, score: d.score, status: d.status, feedback: String(fb[d.key] ?? "") })),
    key_moments: Array.isArray(out.key_moments) ? (out.key_moments as Record<string, unknown>[]).slice(0, 4) : [],
    next_meeting_prep: Array.isArray(out.next_meeting_prep) ? (out.next_meeting_prep as string[]).slice(0, 5) : [],
    practice_focus: String(out.practice_focus ?? ""),
    contradictions: state.contradictions,
    answers: notes.map((n) => ({ index: n.index, dim: n.dim, quality: n.quality, question: n.question, answer: n.answer, coach: n.coach })),
    persona: { name: lead.name, firm: lead.firm },
    stage: state.stage, difficulty: state.difficulty, mode: state.mode,
    // fields older screens read
    next_session_focus: String(out.practice_focus ?? ""),
    trust_loss_moments: notes.filter((n) => n.quality <= 1).slice(0, 4).map((n) => ({ trigger: n.answer.slice(0, 200), reason: n.coach?.heard ?? "" })),
  };
}
