// ── Founder DNA core (pure; shared by the founder-dna function and the app) ──
// The question bank, the three dials, the 8 Founder Types, the junk-answer check and
// the cleaning of what the AI returns. The type comes from the founder's taps (so the
// same answers always give the same type); the AI only adds receipts — quotes from
// what the founder wrote — and may nudge a dial by one step when it can quote why.
// The frontend imports this file directly (frontend/src/lib/founder-dna.ts), so it
// must stay free of Deno-only APIs and imports. Tested in dna-core_test.ts.

export type Dial = "build" | "risk" | "decide";
/** build: −Builder … +Seller · risk: −Careful … +Bold · decide: −Gut … +Data */
export type Dials = Record<Dial, number>;
export type Tone = "gentle" | "honest" | "roast";
export type Stage = "idea" | "mvp" | "traction" | "seed";

export interface Choice { id: string; label: string; emoji?: string; d: Partial<Dials> }
export interface Question {
  id: string;
  level: 1 | 2 | 3;
  kind: "tap" | "text";
  text: string;
  hint?: string;          // under the question
  placeholder?: string;   // text answers
  choices?: Choice[];
  /** Wording for founders at another stage. Only words change: choice ids and their
   *  dial effects stay the same, so every stage gets comparable Founder Types. */
  byStage?: Partial<Record<Stage, StageWording>>;
}
export interface StageWording { text?: string; hint?: string; placeholder?: string; labels?: Record<string, string> }
export interface Level { level: 1 | 2 | 3; title: string; dial: Dial; teaser: [string, string] }

export const STAGES: Array<{ id: Stage; label: string; emoji: string }> = [
  { id: "idea", label: "Still an idea (and a lot of voice notes)", emoji: "💡" },
  { id: "mvp", label: "Built something, first users", emoji: "🛠️" },
  { id: "traction", label: "Customers are paying", emoji: "💸" },
  { id: "seed", label: "Growing fast, raising a round", emoji: "🚀" },
];

export const LEVELS: Level[] = [
  { level: 1, title: "How you build", dial: "build", teaser: ["Early read: more Builder than Seller.", "Early read: more Seller than Builder."] },
  { level: 2, title: "How you take risks", dial: "risk", teaser: ["Early read: you check the ice before you skate.", "Early read: you jump, then look for the parachute."] },
  { level: 3, title: "How you decide", dial: "decide", teaser: ["Early read: your gut runs this company.", "Early read: you trust a spreadsheet over a hunch."] },
];

export const QUESTIONS: Question[] = [
  // ── Level 1 · How you build ─────────────────────────────────────────────────
  { id: "saturday", level: 1, kind: "tap", text: "It's Saturday. Your one free day. You:", byStage: {
    idea: { labels: { a: "Work on the first version, finally", b: "Visit three people with the problem and watch how they cope today",
      c: "See a competitor launch. Rework your plan by Sunday" } },
  }, choices: [
    { id: "a", emoji: "🐛", label: "Finally fix that bug that's been haunting you", d: { build: -2 } },
    { id: "b", emoji: "🛵", label: "Visit three customers and watch them use it", d: { build: 2, decide: 1 } },
    { id: "c", emoji: "📱", label: "See a competitor's new feature. Build it by Sunday", d: { build: -1, risk: 1 } },
    { id: "d", emoji: "😴", label: "Sleep. You've earned it", d: { risk: -1 } },
  ] },
  { id: "unpaid", level: 1, kind: "tap", text: "A customer loves you — but hasn't paid in 60 days. You:", byStage: {
    idea: { text: "Someone says they love your idea — but won't commit to trying it. You:", labels: {
      a: "Send them a polite reminder. Again", b: "Call them today and ask what would make it a yes",
      c: "Give them time, they're busy", d: "Stop chasing. Find someone who'll commit" } },
    mvp: { text: "A user loves your product — but hasn't opened it in three weeks. You:", labels: {
      a: "Send a friendly reminder. Again", b: "Call them today and ask what stopped them",
      c: "Give them space, they'll come back", d: "Stop chasing. Focus on the users who stay" } },
  }, choices: [
    { id: "a", emoji: "📧", label: "Resend the invoice. Politely. Again", d: { risk: -1, build: -1 } },
    { id: "b", emoji: "📞", label: "Call them today and ask for a date", d: { build: 2, risk: 1 } },
    { id: "c", emoji: "🤗", label: "Give them another month, they're nice", d: { risk: -1, decide: -1 } },
    { id: "d", emoji: "⏸️", label: "Pause their account until they pay", d: { risk: 1, decide: 1 } },
  ] },
  { id: "launch", level: 1, kind: "tap", text: "Your landing page is ready. First move:", byStage: {
    traction: { text: "A big new feature is ready. First move:", labels: { b: "Give it to 10 customers first", d: "Announce it to every customer and WhatsApp group" } },
    seed: { text: "A big new feature is ready. First move:", labels: { b: "Give it to 10 customers first", d: "Announce it to every customer and WhatsApp group" } },
  }, choices: [
    { id: "a", emoji: "🚢", label: "Ship it now, fix it live", d: { risk: 2 } },
    { id: "b", emoji: "🧪", label: "Show it to 10 real users first", d: { decide: 2, build: 1 } },
    { id: "c", emoji: "💅", label: "One more week of polishing", d: { build: -2, risk: -1 } },
    { id: "d", emoji: "📣", label: "Post it in every WhatsApp group you're in", d: { build: 2, risk: 1 } },
  ] },
  { id: "what", level: 1, kind: "text", text: "In one sentence: what does your startup do, and for whom?",
    hint: "The version that would survive a matatu ride. No 'leveraging synergies'.", placeholder: "We help … to … by …",
    byStage: { idea: { text: "In one sentence: what will your startup do, and for whom?", placeholder: "We will help … to … by …" } } },

  // ── Level 2 · How you take risks ────────────────────────────────────────────
  { id: "offer", level: 2, kind: "tap", text: "An investor offers twice your ask — for 40% of the company. You:", choices: [
    { id: "a", emoji: "🤑", label: "Take it. Money is oxygen", d: { risk: 2, decide: -1 } },
    { id: "b", emoji: "🧮", label: "Counter at 20% with a spreadsheet to back it", d: { decide: 2, build: 1 } },
    { id: "c", emoji: "🚪", label: "Walk away, politely", d: { risk: -2 } },
    { id: "d", emoji: "🙏", label: "Sleep on it and call your mentor", d: { risk: -1, decide: -1 } },
  ] },
  { id: "savings", level: 2, kind: "tap", text: "Your savings cover 3 more months. You:", choices: [
    { id: "a", emoji: "🔥", label: "Quit the job. All in", d: { risk: 2 } },
    { id: "b", emoji: "🧱", label: "Keep the job until the business can pay your salary", d: { risk: -2, decide: 1 } },
    { id: "c", emoji: "⏱️", label: "Go part-time and test it for 90 days", d: { risk: -1, decide: 2 } },
    { id: "d", emoji: "🎲", label: "Borrow a little more. You believe in it", d: { risk: 2, decide: -2 } },
  ] },
  { id: "cac", level: 2, kind: "tap", text: "An investor asks your customer acquisition cost. Honest face you make:", byStage: {
    idea: { text: "An investor asks how you'll find your first 100 customers. Honest face you make:", labels: {
      a: "“40 traders in Gikomba already said yes. Here's the list.”", b: "“Word of mouth… ish?”",
      c: "“Social media? Everyone's on there.”", d: "“Let me get back to you — with a plan.”" } },
    mvp: { text: "An investor asks how many of your users come back every week. Honest face you make:", labels: {
      a: "“62% are still active in week four.”", b: "“Most of them… I think?”",
      c: "“Is that the retention one?”", d: "“Let me pull it from the dashboard and get back to you.”" } },
  }, choices: [
    { id: "a", emoji: "😎", label: "“KSh 340, payback in four months.”", d: { decide: 2 } },
    { id: "b", emoji: "😅", label: "“Ballpark… ish?”", d: { decide: -1, risk: 1 } },
    { id: "c", emoji: "🫠", label: "“Is that the one with the C?”", d: { decide: -2, build: -1 } },
    { id: "d", emoji: "🙃", label: "“Let me get back to you — with a spreadsheet.”", d: { decide: 1, risk: -1 } },
  ] },
  { id: "paid", level: 2, kind: "text", text: "Who's the last person who paid you — or promised to — and how much?",
    hint: "Real names and numbers welcome. “Lots of interest” doesn't count.", placeholder: "Mama Wanjiku's shop paid KSh 2,000 for March…",
    byStage: {
      idea: { text: "Name one person who has this problem. What did they tell you when you asked about it?",
        hint: "A real person and what they actually said. “Everyone needs this” doesn't count.",
        placeholder: "Mama Wanjiku runs a shop in Gikomba. She told me she loses stock every week because…" },
      mvp: { text: "How many people use what you've built, and what did the last one tell you?",
        hint: "Real numbers and real words from a user. “People love it” doesn't count.",
        placeholder: "40 shops tried it, 12 use it every week. Last Tuesday Otieno told me…" },
      seed: { text: "What's your monthly revenue now, and what was it three months ago?",
        hint: "Real numbers. Say if it's revenue or bookings.",
        placeholder: "KSh 1.2M in November, up from KSh 600,000 in August, from 85 paying shops…" },
    } },

  { id: "money", level: 2, kind: "text", text: "How much are you raising, and what will it pay for?",
    hint: "The amount, what it buys, and the milestone it gets you to.", placeholder: "$250,000 for 18 months: two engineers and sales in Nairobi, to reach KSh 3M a month…",
    byStage: {
      idea: { text: "If someone gave you KSh 500,000 tomorrow, what exactly would you spend it on?",
        hint: "The first three things, with rough amounts.", placeholder: "KSh 200,000 to build a first version with…, KSh 150,000 to…" },
      mvp: { text: "How much do you need next, and what will it get you to?",
        hint: "An amount, how long it lasts, and the milestone it reaches.", placeholder: "KSh 3M for 9 months: two developers and… to reach 500 weekly users" },
    } },

  // ── Level 3 · How you decide ────────────────────────────────────────────────
  { id: "pivot", level: 3, kind: "tap", text: "Your co-founder wants to change direction completely. First reaction:", byStage: {
    idea: { labels: { a: "“Show me what people told you.”", c: "“Let's ask 20 people with the problem this week.”" } },
  }, choices: [
    { id: "a", emoji: "📊", label: "“Show me the numbers.”", d: { decide: 2 } },
    { id: "b", emoji: "🔮", label: "“Honestly? I felt it coming too.”", d: { decide: -2 } },
    { id: "c", emoji: "🗣️", label: "“Let's ask 20 customers this week.”", d: { decide: 1, build: 2 } },
    { id: "d", emoji: "💻", label: "“Over my dead laptop.”", d: { decide: -1, risk: 1, build: -1 } },
  ] },
  { id: "hire", level: 3, kind: "tap", text: "Two great candidates, one salary. You hire:", choices: [
    { id: "a", emoji: "⌨️", label: "The engineer who ships twice as fast", d: { build: -2 } },
    { id: "b", emoji: "📇", label: "The salesperson with a full phonebook", d: { build: 2 } },
    { id: "c", emoji: "🧾", label: "Whoever did better in a paid trial week", d: { decide: 2 } },
    { id: "d", emoji: "🌙", label: "The one you'd want next to you at 2am", d: { decide: -2 } },
  ] },
  { id: "team", level: 3, kind: "text", text: "Who's building this with you, and why are you the right people to build it?",
    hint: "Names, roles and what each of you has done before. Solo is fine — say so, and who you're missing.",
    placeholder: "Me (8 years in logistics at…) and Amina, who built… We still need someone for…" },
  { id: "mum", level: 3, kind: "tap", text: "Your mum describes your startup to her friends: “They're doing something with…”", choices: [
    { id: "a", emoji: "🖥️", label: "“…computers. Ask them, not me.”", d: { build: -2 } },
    { id: "b", emoji: "🤝", label: "“…selling things. They're always on the phone.”", d: { build: 2 } },
    { id: "c", emoji: "🤷", label: "“…loans? Or an app? Both?”", d: { decide: -1, risk: 1 } },
    { id: "d", emoji: "📈", label: "“…exactly what they explained at Christmas. With a chart.”", d: { decide: 2 } },
  ] },
  { id: "kill", level: 3, kind: "text", text: "What's the one thing that could kill this business?",
    hint: "Not the polite answer. The one that keeps you up at night.", placeholder: "If … then we're done, because …",
    byStage: { idea: { text: "What would make you drop this idea?", hint: "The test you might fail. Not the polite answer.", placeholder: "If … then I'd stop, because …" } } },
];

export const TEXT_QUESTIONS = QUESTIONS.filter((q) => q.kind === "text");

/** The quiz as a founder at this stage sees it: same ids, order and dials; the words fit the stage. */
export function questionsFor(stage: Stage | null | undefined): Question[] {
  return QUESTIONS.map((q) => {
    const w = stage ? q.byStage?.[stage] : undefined;
    if (!w) return q;
    return {
      ...q,
      text: w.text ?? q.text, hint: w.hint ?? q.hint, placeholder: w.placeholder ?? q.placeholder,
      choices: q.choices?.map((c) => ({ ...c, label: w.labels?.[c.id] ?? c.label })),
    };
  });
}

/** What counts as proof at each stage: steers MyGee's follow-ups and how the report judges answers. */
export const STAGE_PROOF: Record<Stage, string> = {
  idea: "The founder only has an idea: no product, customers or revenue yet. Proof at this stage is who they spoke to, how many people, what those people do today instead, and what they said they would pay. Never ask about revenue, sales, volumes, users, growth or anything a business only has once it is running.",
  mvp: "The founder has built something and has first users, but little or no revenue. Proof at this stage is how many people use it, how many come back, what a user said, and any price they tested. Don't ask about revenue scale, margins or fundraising metrics.",
  traction: "Customers are paying. Proof at this stage is revenue, the number of paying customers, what a customer costs to win, and how many stay.",
  seed: "The business is growing and raising a round. Proof at this stage is growth rate, revenue, burn, runway, the round size and what the money buys.",
};

// ── What investors at each stage check (A3) ──────────────────────────────────
// Ticked from the founder's own words: "yes" and "partly" need a real quote.
export interface CheckItem { id: string; label: string; ask: string }
export const CHECKLIST: Record<Stage, CheckItem[]> = {
  idea: [
    { id: "problem", label: "You've spoken to people who have the problem", ask: "names or counts real people they spoke to about the problem" },
    { id: "customer", label: "You can name a first customer", ask: "names a specific first customer or customer group they can reach" },
    { id: "alternative", label: "You know what people use today instead", ask: "says what people do or use today, or names competitors" },
    { id: "team", label: "You know who's building it, and who's missing", ask: "says who is on the team and what they've done, or who they still need" },
    { id: "first_money", label: "You know what the first money is for", ask: "lists what the first money would pay for, with amounts" },
  ],
  mvp: [
    { id: "users", label: "Real users, with a number", ask: "gives a number of real users" },
    { id: "retention", label: "Users come back", ask: "shows users keep using it (weekly use, repeat use, retention)" },
    { id: "feedback", label: "You learn from what users say", ask: "quotes or describes specific user feedback and what they changed" },
    { id: "team", label: "A team that can build and sell it", ask: "says who is on the team and what they've done, or who they still need" },
    { id: "next_money", label: "You know how much you need and what it reaches", ask: "gives an amount, how long it lasts, and a milestone" },
  ],
  traction: [
    { id: "revenue", label: "Revenue, with a real number", ask: "gives revenue with a number and a period" },
    { id: "customers", label: "Paying customers you can name", ask: "names paying customers or gives how many pay" },
    { id: "unit", label: "You know what a customer costs to win", ask: "gives acquisition cost, margin or payback, from their own numbers" },
    { id: "team", label: "A team that covers the key roles", ask: "says who is on the team and what they've done, or who they still need" },
    { id: "raise", label: "Amount, use of funds and milestone", ask: "gives the amount, what it pays for and the milestone it reaches" },
  ],
  seed: [
    { id: "growth", label: "Growth over time, with numbers", ask: "compares a number now with an earlier number" },
    { id: "revenue", label: "Current revenue", ask: "gives current revenue with a number" },
    { id: "unit", label: "Unit economics you can defend", ask: "gives acquisition cost, margins, payback or burn from their own numbers" },
    { id: "team", label: "A team that covers the key roles", ask: "says who is on the team and what they've done, or who they still need" },
    { id: "raise", label: "Round size, use of funds and runway", ask: "gives the round size, what it pays for and how long it lasts" },
  ],
};
export type CheckStatus = "yes" | "partly" | "no";
export interface CheckResult { id: string; label: string; status: CheckStatus; quote?: string }

/** 0–100 from the checklist: yes = 2, partly = 1, no = 0. */
export function checklistScore(items: CheckResult[]): number {
  if (!items.length) return 0;
  const pts = items.reduce((a, i) => a + (i.status === "yes" ? 2 : i.status === "partly" ? 1 : 0), 0);
  return Math.round((pts / (items.length * 2)) * 100);
}

// ── Should you raise now, and what kind of money? (A1) ───────────────────────
export type MoneyKind = "grants" | "accelerator" | "angels" | "seed_vc" | "debt" | "customers";
export const MONEY: Record<MoneyKind, { label: string; types: string[] }> = {
  grants: { label: "Grants and competitions", types: ["grant", "competition", "fellowship"] },
  accelerator: { label: "Accelerators", types: ["accelerator"] },
  angels: { label: "Angel investors", types: ["investor_call"] },
  seed_vc: { label: "Seed funds (VC)", types: ["investor_call"] },
  debt: { label: "Loans or revenue-based finance", types: ["debt_facility"] },
  customers: { label: "Customers first — sell before you raise", types: ["grant", "competition", "accelerator"] },
};
/** The kinds of money that fit each stage; the AI may only pick from these. */
export const MONEY_FOR: Record<Stage, MoneyKind[]> = {
  idea: ["grants", "accelerator", "customers"],
  mvp: ["accelerator", "grants", "angels", "customers"],
  traction: ["angels", "accelerator", "seed_vc", "debt", "customers"],
  seed: ["seed_vc", "angels", "debt"],
};
export interface RaiseVerdict { ready: boolean; money: MoneyKind; why: string; before: string }

// ── The 8 Founder Types ──────────────────────────────────────────────────────
export interface FounderType {
  id: string; name: string; emoji: string;
  build: "builder" | "seller"; risk: "careful" | "bold"; decide: "gut" | "data";
  hype: string; roast: string;
  strengths: string[]; risks: string[];
  investor_fit: string; cofounder: string;  // the type that completes you (an id)
}

export const FOUNDER_TYPES: FounderType[] = [
  { id: "mad_scientist", name: "The Mad Scientist", emoji: "🧪", build: "builder", risk: "bold", decide: "gut",
    hype: "Builds the thing everyone said couldn't work — and sometimes it does.",
    roast: "Shipped four features this month. Users asked for none of them.",
    strengths: ["Turns ideas into working products fast", "Not scared of hard technical problems", "Sees possibilities before the market does"],
    risks: ["Builds before checking anyone will pay", "Gets bored once it works", "Hard to explain to non-technical investors"],
    investor_fit: "Deep-tech and product-led angels who back founders before the numbers exist.", cofounder: "dealmaker" },
  { id: "rocket_engineer", name: "The Rocket Engineer", emoji: "🚀", build: "builder", risk: "bold", decide: "data",
    hype: "Moves fast and measures everything on the way up.",
    roast: "Has a dashboard for the dashboard. Still hasn't called a customer this week.",
    strengths: ["Ships quickly and learns from the numbers", "Comfortable with ambitious bets", "Speaks the language of metrics investors love"],
    risks: ["Optimises the product, forgets the customer", "Can mistake activity for progress", "Under-invests in sales and partnerships"],
    investor_fit: "Seed VCs who like product-led growth and clear metrics.", cofounder: "community_chief" },
  { id: "craftsman", name: "The Craftsman", emoji: "🪚", build: "builder", risk: "careful", decide: "gut",
    hype: "Makes things people love to use — built properly, built to last.",
    roast: "The product will be perfect. Launch date: 'soon'. It's been 'soon' since March.",
    strengths: ["High quality bar; users notice", "Thoughtful about the details", "Builds trust through reliability"],
    risks: ["Launches late, learns late", "Avoids selling until it feels 'ready'", "Can run out of money polishing"],
    investor_fit: "Patient angels and product-focused funds that value quality over speed.", cofounder: "hustler" },
  { id: "architect", name: "The Architect", emoji: "📐", build: "builder", risk: "careful", decide: "data",
    hype: "Systems, processes and numbers that add up. Investors sleep well.",
    roast: "Wrote a 40-page spec for a landing page. Page two is a glossary.",
    strengths: ["Builds things that scale without breaking", "Clear thinking under pressure", "Great at due diligence"],
    risks: ["Slow to commit without perfect data", "Can over-plan the early, messy stage", "Story can sound dry in a pitch"],
    investor_fit: "Institutional seed funds and DFIs that reward rigour and governance.", cofounder: "growth_machine" },
  { id: "hustler", name: "The Hustler", emoji: "🔥", build: "seller", risk: "bold", decide: "gut",
    hype: "Can sell sand in Turkana — and get paid upfront.",
    roast: "Has sold three products that don't exist yet. The team found out on WhatsApp.",
    strengths: ["Gets customers and money through the door", "Energy that pulls people in", "Fearless with rejection"],
    risks: ["Promises outrun the product", "Numbers live in your head, not a sheet", "Team burns out keeping up"],
    investor_fit: "Angels and early funds that back founders who can sell before they scale.", cofounder: "craftsman" },
  { id: "growth_machine", name: "The Growth Machine", emoji: "📈", build: "seller", risk: "bold", decide: "data",
    hype: "Turns every shilling of marketing into two — and can prove it.",
    roast: "Knows the CAC of every channel, including your own Twitter account.",
    strengths: ["Finds channels that scale", "Talks numbers fluently", "Comfortable spending to grow"],
    risks: ["Can grow a leaky bucket", "May neglect product depth", "Burn can outpace the plan"],
    investor_fit: "Growth-minded seed and Series A VCs.", cofounder: "architect" },
  { id: "community_chief", name: "The Community Chief", emoji: "🫶", build: "seller", risk: "careful", decide: "gut",
    hype: "People trust you, follow you and bring their friends.",
    roast: "Every customer has your personal number. You haven't slept since 2023.",
    strengths: ["Deep customer relationships", "Word-of-mouth growth", "Earns trust in hard markets"],
    risks: ["Doesn't scale beyond you", "Avoids hard conversations (like pricing)", "Decisions by feel, not evidence"],
    investor_fit: "Impact investors, community-focused angels and DFIs.", cofounder: "rocket_engineer" },
  { id: "dealmaker", name: "The Dealmaker", emoji: "🤝", build: "seller", risk: "careful", decide: "data",
    hype: "Negotiates like a pro and reads every contract twice.",
    roast: "Built a spreadsheet comparing 14 lunch spots. Went to the first one.",
    strengths: ["Closes partnerships and big customers", "Protects the downside", "Investors trust your numbers"],
    risks: ["Too cautious to make the big bet", "Can over-negotiate small things", "Product vision may lag the deals"],
    investor_fit: "B2B and fintech funds that value enterprise sales and discipline.", cofounder: "mad_scientist" },
];

export const typeById = (id: string) => FOUNDER_TYPES.find((t) => t.id === id) ?? FOUNDER_TYPES[0];

/** Sum the dials from the taps. Unknown questions or choices are ignored. */
export function dialsFrom(answers: Array<{ question_id: string; choice_id?: string | null }>): Dials {
  const d: Dials = { build: 0, risk: 0, decide: 0 };
  for (const a of answers) {
    const q = QUESTIONS.find((x) => x.id === a.question_id && x.kind === "tap");
    const c = q?.choices?.find((x) => x.id === a.choice_id);
    if (!c) continue;
    for (const k of Object.keys(c.d) as Dial[]) d[k] += c.d[k] ?? 0;
  }
  return d;
}

/** Ties go to Builder / Bold / Data: the side investors probe hardest, so the advice stays useful. */
export function typeFor(d: Dials): FounderType {
  const build = d.build > 0 ? "seller" : "builder";
  const risk = d.risk < 0 ? "careful" : "bold";
  const decide = d.decide < 0 ? "gut" : "data";
  return FOUNDER_TYPES.find((t) => t.build === build && t.risk === risk && t.decide === decide)!;
}

/** −100 … +100 for the dial bars. Each level can move a dial roughly ±8. */
export const dialPct = (v: number) => Math.max(-100, Math.min(100, Math.round((v / 8) * 100)));

// ── Junk check (runs in the browser and again on the server) ─────────────────
const KEYBOARD = ["qwert", "asdf", "zxcv", "hjkl", "uiop", "1234", "abcd"];

/** null = looks like a real answer; otherwise a friendly nudge. */
export function junkReason(text: string, opts: { short?: boolean } = {}): string | null {
  const t = (text ?? "").trim();
  const words = t.split(/\s+/).filter(Boolean);
  // Any answer with a figure in it is a real answer: "KSh 50,000" needs no sentence,
  // and the same figure may come up twice ("price 100,000, we get 100,000").
  if (/\d/.test(t) && !/^(1234|12345|123456)\D*$/.test(t)) return null;
  if (opts.short) {
    if (t.length < 4 || words.length < 2) return "Give me the number, or a few words.";
  } else if (t.length < 12 || words.length < 3) return "That's a bit short for me to read anything into. Give me one real sentence.";
  const lower = t.toLowerCase();
  if (KEYBOARD.some((k) => lower.includes(k)) && words.length < 8) return "That reads like a keyboard test 🙂 Give me one real sentence.";
  if (/(.)\1{4,}/.test(lower)) return "Lots of the same letter there. Try one real sentence.";
  const wordy = words.filter((w) => /[aeiouy]/i.test(w) && /[a-z]/i.test(w)).length;
  if (wordy / words.length < 0.5) return "I couldn't find real words in that. Try again in a sentence?";
  const uniq = new Set(words.map((w) => w.toLowerCase())).size;
  if (words.length >= 4 && uniq / words.length < 0.4) return "That's the same few words on repeat. Tell me something specific.";
  if (/lorem ipsum|test test|^n\/?a$|^none$|^idk$|^nothing$/i.test(t)) return "Placeholder text won't get you a real profile. One honest sentence?";
  return null;
}

/** 0–3: how specific an answer is, without AI (numbers, names, money, time). */
export function localSpecificity(text: string): number {
  const t = text ?? "";
  let s = 0;
  if (/\d/.test(t)) s++;
  if (/(ksh|kes|ngn|₦|\$|usd|zar|r\s?\d|shillings?|naira|rand|cedis?|per (month|week|year))/i.test(t)) s++;
  if (/\b[A-Z][a-z]{2,}\b/.test(t.replace(/^\s*\w+/, "")) || t.split(/\s+/).length >= 15) s++;
  return Math.min(3, s);
}

// ── What the AI may say, cleaned ─────────────────────────────────────────────
export interface Receipt { quote: string; question_id: string; means: string; kind: "strength" | "risk"; fix?: string }
/** Where a plan step can send the founder (C5). Each matches one screen's real job. */
export const PLAN_TOOLS = {
  deck: "Deck Doctor: slide-by-slide review of a pitch deck they already have",
  simulation: "Pitch Simulator: practise answering an investor's questions out loud",
  deal: "Deal Room: check a term sheet or SAFE, model dilution, runway and the cap table",
  vault: "Founder Vault: write down the company facts (problem, solution, team, numbers) once for every tool",
  investor_agent: "Investor Match: a shortlist of investors who fit their sector, stage and country",
  funding: "Funding calls: open grants, accelerators and competitions to apply to",
  tracker: "Investor tracker: keep track of investors contacted and follow-ups",
  events: "Events: meet other founders, mentors and investors",
  none: "no tool: talking to customers, building, hiring and other work outside the app",
} as const;
export type PlanTool = keyof typeof PLAN_TOOLS;

export interface DnaAi {
  receipts: Receipt[];
  investor_hears: string;
  headline: string;
  plan: Array<{ action: string; tool: PlanTool }>;
  nudges: Array<{ dial: Dial; dir: 1 | -1; quote: string }>;
  specificity: Record<string, number>;
  checklist: CheckResult[];
  raise: RaiseVerdict | null;
  investor_questions: string[];
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const norm = (s: string) => s.toLowerCase().replace(/[“”"'‘’.,!?…]/g, "").replace(/\s+/g, " ").trim();

/** A quote counts only if it really is in what the founder wrote. Returns the question it came from. */
export function findQuote(quote: string, texts: Record<string, string>): string | null {
  const q = norm(quote);
  if (q.length < 4) return null;
  for (const [id, t] of Object.entries(texts)) if (norm(t).includes(q)) return id;
  return null;
}

export function cleanAi(raw: unknown, texts: Record<string, string>, stage: Stage = "idea"): DnaAi {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const arr = (v: unknown) => (Array.isArray(v) ? v : []) as Array<Record<string, unknown>>;
  const receipts: Receipt[] = [];
  for (const x of arr(r.receipts).slice(0, 12)) {
    const quote = str(x.quote, 240);
    const qid = findQuote(quote, texts);
    if (!qid) continue; // never show words the founder didn't write
    receipts.push({ quote, question_id: qid, means: str(x.means, 400), kind: x.kind === "strength" ? "strength" : "risk", fix: str(x.fix, 300) || undefined });
  }
  const tools = Object.keys(PLAN_TOOLS);
  const plan = arr(r.plan).slice(0, 4).map((x) => ({ action: str(x.action, 240), tool: (tools.includes(String(x.tool)) ? x.tool : "none") as PlanTool }))
    .filter((p) => p.action);
  // Checklist: an item counts only with a real quote from the founder's answers.
  const ck = (r.checklist && typeof r.checklist === "object" ? r.checklist : {}) as Record<string, Record<string, unknown> | undefined>;
  // No checklist at all = the AI didn't do it (the report falls back), not "all no".
  const checklist: CheckResult[] = !r.checklist || typeof r.checklist !== "object" ? [] : CHECKLIST[stage].map((item) => {
    const x = ck[item.id] ?? {};
    const quote = str(x.quote, 240);
    const said = x.status === "yes" || x.status === "partly" ? x.status as CheckStatus : "no";
    const real = said !== "no" && !!quote && !!findQuote(quote, texts);
    return real ? { id: item.id, label: item.label, status: said, quote } : { id: item.id, label: item.label, status: "no" };
  });
  // Raise verdict: the kind of money must fit the stage.
  const rv = (r.raise && typeof r.raise === "object" ? r.raise : null) as Record<string, unknown> | null;
  const allowed = MONEY_FOR[stage];
  const raise: RaiseVerdict | null = rv && str(rv.why, 400)
    ? { ready: rv.ready === true, money: (allowed.includes(rv.money as MoneyKind) ? rv.money : allowed[0]) as MoneyKind, why: str(rv.why, 400), before: str(rv.before, 300) }
    : null;
  const investor_questions = (Array.isArray(r.investor_questions) ? r.investor_questions : [])
    .map((q) => str(q, 220)).filter((q) => q.length > 8).slice(0, 3);
  const dials: Dial[] = ["build", "risk", "decide"];
  const nudges = arr(r.nudges).slice(0, 3).map((x) => ({ dial: x.dial as Dial, dir: (Number(x.dir) >= 0 ? 1 : -1) as 1 | -1, quote: str(x.quote, 240) }))
    .filter((n) => dials.includes(n.dial) && findQuote(n.quote, texts));
  const specificity: Record<string, number> = {};
  const sp = (r.specificity && typeof r.specificity === "object" ? r.specificity : {}) as Record<string, unknown>;
  for (const id of Object.keys(texts)) {
    const v = Number(sp[id]);
    specificity[id] = Number.isFinite(v) ? Math.max(0, Math.min(3, Math.round(v))) : localSpecificity(texts[id]);
  }
  return { receipts, investor_hears: str(r.investor_hears, 400), headline: str(r.headline, 200), plan, nudges, specificity, checklist, raise, investor_questions };
}

/** Apply at most one step per dial, and only when the quote was real (checked in cleanAi). */
export function applyNudges(d: Dials, nudges: DnaAi["nudges"]): Dials {
  const out = { ...d };
  const seen = new Set<Dial>();
  for (const n of nudges) {
    if (seen.has(n.dial)) continue;
    seen.add(n.dial);
    out[n.dial] += n.dir;
  }
  return out;
}

/** Fallback score when the AI couldn't read the answers: how specific they are (0–100).
 *  The normal score is checklistScore(). */
export function readiness(specificity: Record<string, number>): number {
  const vals = Object.values(specificity);
  const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
  return Math.round((avg / 3) * 100);
}

const TONE_TEXT: Record<Tone, string> = {
  gentle: "Kind and encouraging. Name risks softly, always with a next step.",
  honest: "Direct and warm, like a good mentor. No sugar-coating, no meanness.",
  roast: "A loving roast: funny, cheeky, a little savage about decisions and habits — like a friend who wants you to win. Never joke about the founder's culture, country, background, gender, religion, family, money troubles or hardship.",
};

export const DNA_SYSTEM = `You are MyGee, the founder's co-founder on VenturePrep, for African startup founders. You read a founder's quiz answers and write their Founder DNA report.
Rules:
- Quote the founder's exact words (copy them character for character, short phrases are fine) for every point you make. Never invent facts, numbers, customers or quotes. If an answer is vague, say so: vagueness is itself a finding.
- The tap answers are made-up scenarios that show personality. They are never facts about the business: never quote a number, price or claim from a tap option as if the founder said it about their company.
- Never comment on spelling, typos, grammar or English. Most founders type on a phone, often in their second language. Judge the substance only.
- A claim is not proof. When an answer states a result without saying how they know (who, how many, measured how), call it a claim and ask for the evidence. Never praise an unproven claim as a strong metric.
- Some answers reply to a follow-up question MyGee asked. Judge what the founder said, not the wording or options MyGee's question suggested.
Answer with JSON only.`;

export function reportPrompt(o: { stage: Stage; tone: Tone; type: FounderType; taps: string[]; texts: Array<{ id: string; question: string; answer: string }> }): string {
  const checks = CHECKLIST[o.stage];
  return `Stage: ${o.stage}. ${STAGE_PROOF[o.stage]} Judge every answer against this stage: at idea stage, a named person and what they said is fully specific (3); never mark an answer down for lacking revenue, users or numbers the stage can't have yet.
Tone: ${TONE_TEXT[o.tone]}
Founder Type from their quiz taps: ${o.type.name} (${o.type.build}, ${o.type.risk}, ${o.type.decide}).
Their taps (made-up scenarios, personality only, not facts):
${o.taps.map((t) => `- ${t}`).join("\n")}
Their written answers:
${o.texts.map((t) => `[${t.id}] Q: ${t.question}\nA: """${t.answer}"""`).join("\n")}

Return:
{"headline": "one punchy line about this founder, in the tone above",
 "receipts": [{"quote": "exact words from an answer", "kind": "strength"|"risk", "means": "what this tells an investor, in the tone above (1-2 sentences)", "fix": "for a risk: one concrete thing to do this week"}],   // 4-6 items, at least 2 strengths and 2 risks
 "investor_hears": "how this founder comes across in a pitch, 1-2 sentences",
 "checklist": {${checks.map((c) => `"${c.id}": {"status": "yes"|"partly"|"no", "quote": "exact words that show it, or empty"}`).join(", ")}},   // ${checks.map((c) => `${c.id} = ${c.ask}`).join("; ")}. "yes" or "partly" only with a quote.
 "raise": {"ready": true|false, "money": ${MONEY_FOR[o.stage].map((m) => `"${m}"`).join("|")}, "why": "1-2 sentences on whether to ask anyone for money now and which kind fits, using their answers", "before": "the one thing to do before asking anyone for money"},   // ready = they could credibly apply for that money in the next month
 "investor_questions": ["question", "question", "question"],   // the 3 hardest questions an investor would ask THIS founder, from gaps in their answers; max 25 words each, plain and fair
 "plan": [{"action": "a concrete action for the next 2 weeks", "tool": ${Object.keys(PLAN_TOOLS).map((t) => `"${t}"`).join("|")}}],   // 3 items. Pick the tool whose job matches the action exactly, else "none": ${Object.entries(PLAN_TOOLS).map(([k, v]) => `${k} = ${v}`).join("; ")}
 "nudges": [{"dial": "build"|"risk"|"decide", "dir": 1|-1, "quote": "exact words"}],   // only when their writing clearly contradicts the taps; build +1 = more seller, risk +1 = bolder, decide +1 = more data-driven
 "specificity": {${o.texts.map((t) => `"${t.id}": 0-3`).join(", ")}}}   // 0 vague … 3 names, numbers and dates`;
}

export function followupPrompt(o: { question: string; answer: string; tone: Tone; stage: Stage }): string {
  return `A founder answered a quiz question. Ask ONE short follow-up (max 20 words) that pushes for something specific — a number, a name, a date, or proof — based on exactly what they wrote. ${o.tone === "roast" ? "Make it cheeky." : o.tone === "gentle" ? "Keep it kind." : "Keep it direct."}
Stage: ${STAGE_PROOF[o.stage]}
Only ask for something a founder at this stage can actually have, and that they can answer from their own experience. If you ask for a number, a short answer is fine.
Keep it neutral: one plain question. No multiple-choice options, no mocking alternatives (never "…or just a dream?"), no demands for things they can't reasonably know (stock tickers, other companies' launch dates, exact market figures). Never mention spelling or typos.
Q: ${o.question}
A: """${o.answer.slice(0, 800)}"""
Return JSON {"followup": "..."}.`;
}
