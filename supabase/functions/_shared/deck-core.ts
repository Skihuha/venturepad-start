// ── Deck Doctor core (pure; tested in deck-core_test.ts) ────────────────────
// The format check ("is this a pitch deck?"), the standard slide order per stage and
// the structure map, cleaning of the AI's slide cards (every "replace" must quote
// the founder's own words; numbers the deck doesn't contain become "[your number]"),
// and the deck-health score. Shared with the app (frontend/src/lib/deck-doctor.ts),
// so no Deno-only APIs here.
import { fence, UNTRUSTED_GUARD } from "./untrusted.ts";

export type Stage = "pre_seed" | "seed" | "series_a";
export type Job =
  | "cover" | "problem" | "solution" | "why_now" | "market" | "product" | "traction" | "business_model"
  | "gtm" | "competition" | "team" | "financials" | "ask" | "other";

export const JOBS: Array<{ id: Job; label: string; does: string }> = [
  { id: "cover", label: "Cover / one-liner", does: "says what you do in one line" },
  { id: "problem", label: "Problem", does: "shows a painful, specific problem" },
  { id: "solution", label: "Solution", does: "shows how you solve it" },
  { id: "why_now", label: "Why now", does: "explains why this is possible or urgent today" },
  { id: "market", label: "Market", does: "sizes the opportunity, bottom-up" },
  { id: "product", label: "Product", does: "shows the product working" },
  { id: "traction", label: "Traction", does: "proves people want it" },
  { id: "business_model", label: "Business model & unit economics", does: "shows how you make money, per customer" },
  { id: "gtm", label: "Go-to-market", does: "shows how you'll get customers, cheaply" },
  { id: "competition", label: "Competition", does: "shows why you win" },
  { id: "team", label: "Team", does: "shows why you're the people to do it" },
  { id: "financials", label: "Financials", does: "shows the plan in numbers" },
  { id: "ask", label: "The ask & use of funds", does: "says how much, on what terms, for which milestones" },
  { id: "other", label: "Other", does: "something else (appendix, vision, thank-you)" },
];
export const jobLabel = (j: string) => JOBS.find((x) => x.id === j)?.label ?? j;
export const ORDER: Job[] = ["cover", "problem", "solution", "why_now", "market", "product", "traction", "business_model", "gtm", "competition", "team", "financials", "ask"];
/** Slides whose position varies a lot between good decks: never flagged as out of order. */
export const FLEXIBLE = new Set<Job>(["team", "why_now", "competition", "product", "other"]);

export const REQUIRED: Record<Stage, Job[]> = {
  pre_seed: ["cover", "problem", "solution", "market", "team", "ask"],
  seed: ["cover", "problem", "solution", "market", "traction", "business_model", "gtm", "competition", "team", "ask"],
  series_a: ["cover", "problem", "solution", "why_now", "market", "product", "traction", "business_model", "gtm", "competition", "team", "financials", "ask"],
};

// ── 1. Is this a pitch deck? ─────────────────────────────────────────────────
export interface PageFacts { n: number; text: string; words: number; portrait: boolean }
export interface FormatCheck { is_deck: boolean; reasons: string[]; warnings: string[]; unreadable: number[]; walls: number[] }

/** Designers letter-space headings ("T H E  P R O B L E M"); PDF text then has one
 *  "word" per letter. Join runs of 3+ single characters so counts and AI input are sane. */
export function unspace(text: string): string {
  return text.replace(/(?<![^\s])(?:[^\s] ){2,}[^\s](?![^\s])/g, (m) => m.replace(/ /g, ""));
}

export function wordCount(text: string): number {
  const t = unspace(text).trim();
  return t ? t.split(/\s+/).length : 0;
}

export function formatCheck(pages: PageFacts[]): FormatCheck {
  const reasons: string[] = [], warnings: string[] = [];
  const n = pages.length;
  const portrait = pages.filter((p) => p.portrait).length;
  const avgWords = n ? pages.reduce((a, p) => a + p.words, 0) / n : 0;
  const unreadable = pages.filter((p) => p.words < 3).map((p) => p.n);
  const walls = pages.filter((p) => p.words > 80).map((p) => p.n);
  if (n === 0) reasons.push("The file has no pages.");
  if (n > 40) reasons.push(`It has ${n} pages. A pitch deck is usually 10–20 slides; this looks like a business plan or report.`);
  if (n && portrait / n > 0.6) reasons.push("Most pages are portrait (like a document). Decks are landscape slides.");
  // Dense text alone doesn't make it a document: many real decks are wordy. Only treat it as
  // one when the pages are also portrait; otherwise it's a deck that needs trimming.
  const mostlyPortrait = n > 0 && portrait / n > 0.3;
  if (avgWords > 150 && mostlyPortrait) reasons.push(`Pages average ${Math.round(avgWords)} words. Slides are usually under 60 words — this reads like a document.`);
  else if (avgWords > 100) warnings.push(`Your slides average ${Math.round(avgWords)} words. Investors skim a deck in about 3 minutes — aim for under 60 words a slide.`);
  if (n && unreadable.length / n > 0.7) reasons.push("We can't read the text on most pages (they're images). Export the deck as a PDF from PowerPoint, Keynote, Canva or Google Slides so the words are real text.");
  if (n > 0 && n < 6) warnings.push(`Only ${n} slides — investors expect about 10–15 to cover the basics.`);
  if (n > 22 && n <= 40) warnings.push(`${n} slides is long. Keep the main deck to ~15 and move the rest to an appendix.`);
  if (unreadable.length && unreadable.length / n <= 0.7) warnings.push(`We can't read the text on slide${unreadable.length > 1 ? "s" : ""} ${unreadable.join(", ")} (image only), so the feedback there is limited.`);
  return { is_deck: reasons.length === 0, reasons, warnings, unreadable, walls };
}

// ── 2. Structure map ─────────────────────────────────────────────────────────
export interface MapRow { job: Job; label: string; status: "present" | "missing" | "out_of_order" | "optional_missing"; slides: number[] }

/** Jobs present in an order consistent with the standard; the rest are out of order. */
export function structureMap(slideJobs: Array<{ n: number; jobs: Job[] }>, stage: Stage): { rows: MapRow[]; crammed: number[] } {
  const first = new Map<Job, number>();
  const where = new Map<Job, number[]>();
  for (const s of slideJobs) for (const j of s.jobs) {
    if (!first.has(j)) first.set(j, s.n);
    where.set(j, [...(where.get(j) ?? []), s.n]);
  }
  // Longest increasing run of canonical positions over the jobs that have a fixed place.
  const seq = ORDER.filter((j) => first.has(j) && !FLEXIBLE.has(j)).sort((a, b) => first.get(a)! - first.get(b)!);
  const idx = seq.map((j) => ORDER.indexOf(j));
  const len = idx.map(() => 1), prev = idx.map(() => -1);
  for (let i = 0; i < idx.length; i++) for (let k = 0; k < i; k++) if (idx[k] < idx[i] && len[k] + 1 > len[i]) { len[i] = len[k] + 1; prev[i] = k; }
  const keep = new Set<Job>();
  let at = len.indexOf(Math.max(0, ...len));
  while (at >= 0) { keep.add(seq[at]); at = prev[at]; }
  const required = new Set(REQUIRED[stage]);
  const rows: MapRow[] = ORDER.map((job) => {
    const slides = where.get(job) ?? [];
    const status: MapRow["status"] = !slides.length ? (required.has(job) ? "missing" : "optional_missing")
      : FLEXIBLE.has(job) || keep.has(job) ? "present" : "out_of_order";
    return { job, label: jobLabel(job), status, slides };
  });
  const crammed = slideJobs.filter((s) => s.jobs.filter((j) => j !== "other").length >= 3).map((s) => s.n);
  return { rows, crammed };
}

// ── 3. Cleaning the AI's slide cards ─────────────────────────────────────────
export interface Pushback { question: string; why: string; from?: string; to?: string; prepare?: string }
export interface Edit { from: string; issue: "unclear" | "unsupported" | "jargon" | "risky" | "wordy" | "weak"; to: string }
export interface SlideCard { n: number; jobs: Job[]; verdict: "works" | "fix" | "rewrite"; doing: string; pushbacks: Pushback[]; edits: Edit[]; missing: string[]; headline?: string }

const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
export const norm = (s: string) => s.toLowerCase().replace(/[“”"'‘’`*•·▪●■◆–—-]/g, " ").replace(/\s+/g, " ").trim();
/** The founder's exact words (allowing for spacing / quotes / bullets). */
export const inText = (quote: string, text: string) => norm(quote).length >= 3 && norm(text).includes(norm(quote));

const NUM = /(?:[$₦€£]|\b(?:ksh|kes|ngn|usd|zar)\s?|\bR(?=\d))?\d[\d,]*(?:\.\d+)?(?:\s?(?:%|k\b|m\b|mn\b|bn\b|b\b|million\b|billion\b|thousand\b|x\b))?/gi;
const numVal = (t: string) => t.toLowerCase().replace(/[^\d.]/g, "");
/** Numbers in a suggestion that the deck never states become "[your number]" — the AI must not invent traction. */
export function guardNumbers(to: string, deckText: string): string {
  const known = new Set((deckText.match(NUM) ?? []).map(numVal).filter(Boolean));
  return to.replace(NUM, (m) => {
    const v = numVal(m);
    if (/^(19|20)\d\d$/.test(m.trim())) return m; // a year
    const significant = v.replace(/\./g, "").length >= 2 || /[$₦€£%]|ksh|kes|ngn|usd|zar|k\b|m\b|bn|million|billion/i.test(m);
    return !significant || known.has(v) ? m : "[your number]";
  });
}

const VERDICTS = ["works", "fix", "rewrite"];
const ISSUES = ["unclear", "unsupported", "jargon", "risky", "wordy", "weak"];
const JOB_IDS = new Set(JOBS.map((j) => j.id));

export function cleanCard(raw: unknown, n: number, slideText: string, deckText: string): SlideCard {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const arr = (v: unknown) => (Array.isArray(v) ? v : []) as Array<Record<string, unknown>>;
  const jobs = (Array.isArray(r.jobs) ? r.jobs : [r.job]).map(String).filter((j): j is Job => JOB_IDS.has(j as Job)).slice(0, 3);
  const pushbacks: Pushback[] = arr(r.pushbacks).slice(0, 3).map((p) => {
    const from = str(p.from, 300), to = str(p.to, 400);
    const ok = from && to && inText(from, slideText);
    return {
      question: str(p.question, 240), why: str(p.why, 300),
      ...(ok ? { from, to: guardNumbers(to, deckText) } : {}),
      ...(str(p.prepare, 400) ? { prepare: str(p.prepare, 400) } : (!ok && to ? { prepare: guardNumbers(to, deckText) } : {})),
    };
  }).filter((p) => p.question);
  const edits: Edit[] = arr(r.edits).slice(0, 4).map((e) => ({
    from: str(e.from, 300), issue: (ISSUES.includes(String(e.issue)) ? e.issue : "unclear") as Edit["issue"], to: guardNumbers(str(e.to, 400), deckText),
  })).filter((e) => e.from && e.to && inText(e.from, slideText) && norm(e.from) !== norm(e.to));
  const verdict = (VERDICTS.includes(String(r.verdict)) ? r.verdict : pushbacks.length || edits.length ? "fix" : "works") as SlideCard["verdict"];
  return {
    n, jobs: jobs.length ? jobs : ["other"], verdict, doing: str(r.doing, 200),
    pushbacks, edits, missing: (Array.isArray(r.missing) ? r.missing : []).map((m) => str(m, 200)).filter(Boolean).slice(0, 3),
    headline: str(r.headline, 160) ? guardNumbers(str(r.headline, 160), deckText) : undefined,
  };
}

/** 0–100: share of slides that work, plus how complete the structure is for the stage. */
export function deckHealth(cards: SlideCard[], rows: MapRow[], stage: Stage): number {
  if (!cards.length) return 0;
  const w = cards.reduce((a, c) => a + (c.verdict === "works" ? 1 : c.verdict === "fix" ? 0.5 : 0), 0) / cards.length;
  const req = REQUIRED[stage];
  const have = rows.filter((r) => req.includes(r.job) && r.status !== "missing").length / req.length;
  const order = rows.filter((r) => r.status === "out_of_order").length;
  return Math.max(0, Math.min(100, Math.round(w * 55 + have * 45 - order * 3)));
}

// ── 4. Prompts ───────────────────────────────────────────────────────────────
export const SLIDE_SYSTEM = `You are a seasoned early-stage investor in Africa reviewing a founder's pitch deck slide by slide, as a tough but constructive coach.
For every problem you raise, give the founder the exact replacement words. Quote the founder's words exactly when you replace them. Never invent facts or numbers: if a number is needed and the deck doesn't give it, write [your number] and say what to measure. Answer with JSON only.
${UNTRUSTED_GUARD}`;

export function slidesPrompt(o: { stage: Stage; company: string; slides: Array<{ n: number; text: string }> }): string {
  return `Stage: ${o.stage}. Company context: ${o.company || "not given"}.
Slide jobs: ${JOBS.map((j) => `${j.id} (${j.does})`).join("; ")}.
Slides:
${fence("deck", o.slides.map((s) => `--- Slide ${s.n} ---\n${s.text.slice(0, 1800) || "(no readable text)"}`).join("\n"))}

For EACH slide return an item:
{"n": slide number,
 "jobs": [the 1-2 jobs this slide does],
 "doing": "what this slide is trying to do, in a few words",
 "verdict": "works" | "fix" | "rewrite",
 "headline": "a better headline for the slide (a claim, not a label like 'Traction')",
 "pushbacks": [ up to 3, worst first:
   {"question": "the objection or question an investor raises at this slide, in their voice",
    "why": "why it matters to the investor",
    "from": "the founder's exact words this is about (copied from the slide) — or empty",
    "to": "the replacement text they should use instead",
    "prepare": "if the slide can't fix it, what to prepare to say"} ],
 "edits": [ up to 4 line edits: {"from": "exact words from the slide", "issue": "unclear|unsupported|jargon|risky|wordy|weak", "to": "the better line"} ],
 "missing": ["what this slide should show but doesn't (max 3)"]}
Return {"slides": [ ... ]}.`;
}

export function deckPrompt(o: { stage: Stage; company: string; outline: string; missing: string[]; ask: string }): string {
  return `Stage: ${o.stage}. Company context: ${o.company || "not given"}. ${o.ask}
The deck, slide by slide (job: headline / key words):
${fence("deck", o.outline)}
Missing standard slides for this stage: ${o.missing.join(", ") || "none"}.

Return JSON:
{"verdict": "one honest sentence: would an investor take the meeting, and why",
 "top_changes": [ the 5 changes that would most move an investor, most important first: {"slide": number or null, "change": "the exact change", "why": "the investor's reason"} ],
 "consistency": [ numbers or claims that don't match across slides: {"what": "...", "slides": [numbers], "fix": "..."} ],
 "drafts": [ for each missing slide: {"job": "job id", "headline": "...", "bullets": ["3-4 bullets using only facts from the deck or company context; use [your number] where a number is needed"]} ]}`;
}

export interface DeckLevel {
  verdict: string;
  top_changes: Array<{ slide: number | null; change: string; why: string }>;
  consistency: Array<{ what: string; slides: number[]; fix: string }>;
  drafts: Array<{ job: Job; label: string; headline: string; bullets: string[] }>;
}

export function cleanDeck(raw: unknown, deckText: string, missing: Job[], slideCount: number): DeckLevel {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const arr = (v: unknown) => (Array.isArray(v) ? v : []) as Array<Record<string, unknown>>;
  const slideNo = (v: unknown) => { const x = Number(v); return Number.isInteger(x) && x >= 1 && x <= slideCount ? x : null; };
  return {
    verdict: str(r.verdict, 300),
    top_changes: arr(r.top_changes).slice(0, 5).map((t) => ({ slide: slideNo(t.slide), change: guardNumbers(str(t.change, 300), deckText), why: str(t.why, 240) })).filter((t) => t.change),
    consistency: arr(r.consistency).slice(0, 5).map((c) => ({
      what: str(c.what, 240), slides: (Array.isArray(c.slides) ? c.slides : []).map(slideNo).filter((x): x is number => x !== null).slice(0, 6), fix: str(c.fix, 240),
    })).filter((c) => c.what),
    drafts: arr(r.drafts).filter((d) => missing.includes(String(d.job) as Job)).slice(0, 6).map((d) => ({
      job: d.job as Job, label: jobLabel(String(d.job)), headline: guardNumbers(str(d.headline, 160), deckText),
      bullets: (Array.isArray(d.bullets) ? d.bullets : []).map((b) => guardNumbers(str(b, 200), deckText)).filter(Boolean).slice(0, 5),
    })),
  };
}

/** What changed since the previous version, by slide job. */
export function compareVersions(before: SlideCard[], after: SlideCard[]): Array<{ job: Job; label: string; before: string; after: string; better: boolean | null }> {
  const rank = { rewrite: 0, fix: 1, works: 2 } as const;
  const best = (cards: SlideCard[], j: Job) => cards.filter((c) => c.jobs.includes(j)).reduce<SlideCard["verdict"] | null>((b, c) => (b === null || rank[c.verdict] > rank[b] ? c.verdict : b), null);
  const out: Array<{ job: Job; label: string; before: string; after: string; better: boolean | null }> = [];
  for (const j of ORDER) {
    const a = best(before, j), b = best(after, j);
    if (a === b) continue;
    out.push({ job: j, label: jobLabel(j), before: a ?? "missing", after: b ?? "missing", better: a === null ? true : b === null ? false : rank[b] > rank[a] });
  }
  return out;
}

// ── For the Pitch Simulator: what the latest Deck Doctor review says ────────
/** The investor's brief from a deck review: the verdict, strong slides, and the top changes as concerns to probe. */
export function deckBriefFromReview(result: unknown): { deck_summary?: string; deck_concerns?: string[] } {
  const r = (result && typeof result === "object" ? result : {}) as Record<string, any>;
  const deck = (r.deck ?? {}) as Partial<DeckLevel>;
  const cards = (Array.isArray(r.cards) ? r.cards : []) as SlideCard[];
  const strong = cards.filter((c) => c?.verdict === "works" && c.headline).map((c) => c.headline as string).slice(0, 3);
  const summary = [typeof deck.verdict === "string" ? deck.verdict : "", strong.length ? `Strongest slides: ${strong.join("; ")}.` : "",
    typeof r.health === "number" ? `Deck health ${r.health}/100.` : ""].filter(Boolean).join(" ").slice(0, 600);
  const concerns = [
    ...(Array.isArray(deck.top_changes) ? deck.top_changes : []).map((t) => t?.change).filter((x): x is string => typeof x === "string" && !!x),
    ...(Array.isArray(deck.consistency) ? deck.consistency : []).map((c) => c?.what ? `Inconsistent: ${c.what}` : "").filter(Boolean),
  ].slice(0, 3);
  return { deck_summary: summary || undefined, deck_concerns: concerns.length ? concerns : undefined };
}

// ── Same deck, new version? ─────────────────────────────────────────────────
/** "Shamba Deck v3 FINAL (1).pdf" and "shamba-deck-v4.pdf" are the same deck. */
export function deckKey(name: string | null | undefined): string {
  return String(name ?? "").toLowerCase()
    .replace(/\.(pdf|pptx?|key)$/i, "")
    .replace(/\((\d+|copy)\)/g, " ")
    .replace(/\b(v|ver|version)\s*\d+(\.\d+)?\b/g, " ")
    .replace(/\b(final|latest|updated|new|draft|copy|edit(ed)?|rev(ised)?)\b/g, " ")
    .replace(/\b(20\d\d|19\d\d)([-_.]?\d{1,2}){0,2}\b/g, " ")
    .replace(/\b(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sept?(ember)?|oct(ober)?|nov(ember)?|dec(ember)?)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ").trim();
}
export function sameDeck(a: { title?: string | null; file_name?: string | null }, b: { title?: string | null; file_name?: string | null }): boolean {
  const ka = [deckKey(a.title), deckKey(a.file_name)].filter((k) => k.length >= 3);
  const kb = [deckKey(b.title), deckKey(b.file_name)].filter((k) => k.length >= 3);
  return ka.some((x) => kb.includes(x));
}
