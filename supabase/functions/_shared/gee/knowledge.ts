// ── MyGee: the founder's files as one knowledge base ──────────────────────────
// Every Vault file with text (deck, plan, model, datasheet, CR12, contracts…) is
// part of what MyGee knows, page by page. For each question MyGee picks the pages that
// talk about it (and, for "about your company" questions, the deck's own summary
// pages), and the model writes only from those pages and the fact ledger.
//
// After writing, code looks for sentences whose words aren't in any of that
// material: a generic claim ("our team has deep experience…") the files never made
// is flagged to the founder instead of slipping into an application.

export interface KbPage { file_id: string; title: string; kind: string; page_no: number; text: string }
export interface Excerpt { file_id: string; title: string; page_no: number; text: string; score: number }

const STOP = new Set(("a an the and or but if of to in on at by for with from as is are was were be been being this that these those it its " +
  "we our us you your they their he she his her i me my what which who whom whose why how when where do does did done have has had " +
  "can could should would will shall may might must not no yes than then there here about into over under up down out per each any all " +
  "please tell describe explain provide list give share briefly short words characters max maximum minimum least most top reasons reason " +
  "lines line two three four five one more less also just only such so very really current currently total company's startup's " +
  "company companies startup startups business businesses organisation organization venture ventures").split(" "));

/** Question words → what the answer is made of, so "why should we invest" finds traction, market and team pages. */
const EXPAND: Array<{ words: RegExp; adds: string[] }> = [
  { words: /\binvest|\bwhy (you|us|should)|\breasons?\b|\bcompelling|\bstand out|\bunique|\bopportunity\b/, adds: ["traction", "market", "customers", "revenue", "team", "advantage", "problem", "solution", "growth", "contracts", "partners", "licensed"] },
  { words: /\bdescribe|\bwhat (does|do|is) (your|the)|\babout (your|the)|\boverview|\bsummary|\bpitch\b|\belevator|\bdescription\b|\bwhat you do\b/, adds: ["problem", "solution", "product", "customers", "market", "service"] },
  { words: /\braising\b|\bround\b|\bfunding\b|\binvestment (amount|size)|\bask\b|\bcheque|\bticket/, adds: ["raising", "raise", "round", "pre-seed", "seed", "equity", "ask", "funds", "investment", "valuation"] },
  { words: /\bvaluation|\bpost[- ]money|\bpre[- ]money/, adds: ["valuation", "post-money", "pre-money", "cap", "safe", "equity"] },
  { words: /\braised\b|\bto date\b|\bprevious rounds?\b/, adds: ["raised", "grant", "funding", "investors", "angel", "bootstrapped"] },
  { words: /\btraction|\bmilestone|\bprogress|\bcustomers?|\busers?|\bpilots?/, adds: ["customers", "contracts", "pilot", "users", "signed", "loi", "mou", "agreement", "revenue", "orders"] },
  { words: /\bteam|\bfounders?|\bmanagement|\bexperience/, adds: ["founder", "ceo", "cto", "director", "engineer", "experience", "team", "former"] },
  { words: /\bmarket|\btam\b|\bsam\b|\bsom\b|\bsize/, adds: ["market", "tam", "sam", "som", "billion", "million", "segment"] },
  { words: /\bcompeti|\balternative|\bdifferen/, adds: ["competitor", "competition", "alternative", "advantage", "unlike", "versus"] },
  { words: /\bbusiness model|\bmake money|\bpricing|\brevenue model|\bmonetis|\bmonetiz/, adds: ["price", "pricing", "per", "contract", "subscription", "margin", "fee", "revenue"] },
  { words: /\bunit economics|\bcac\b|\bltv\b|\bmargin|\bpayback/, adds: ["cac", "ltv", "margin", "cost", "payback", "contribution", "gross"] },
  { words: /\bfinanc|\brevenue|\bprojection|\bforecast|\bprofit|\bburn|\brunway/, adds: ["revenue", "ebitda", "cost", "profit", "cash", "year", "forecast", "projection", "burn"] },
  { words: /\buse of funds|\bspend|\bdeploy|\bwhat will (the|this) (money|funding)/, adds: ["use", "funds", "allocation", "hire", "aircraft", "capex", "opex", "months"] },
  { words: /\bimpact|\bsdg|\bclimate|\bjobs|\bsocial|\bemission/, adds: ["impact", "jobs", "emissions", "co2", "health", "access", "sdg"] },
  { words: /\bshareholder|\bownership|\bcap table|\bowns?\b|\bequity split/, adds: ["shareholder", "shares", "director", "ownership", "percent", "cr12"] },
  { words: /\blocation|\bbased\b|\bcountry|\bwhere\b|\bheadquarter/, adds: ["kenya", "nairobi", "based", "hq", "office", "country"] },
  { words: /\bproduct|\btechnology|\bplatform|\bhow (it|does it) work/, adds: ["product", "technology", "specification", "payload", "range", "platform", "system"] },
];
/** Questions about the company as a whole: the deck's opening pages are always worth reading. */
const BROAD = /\binvest|\breasons?\b|\bdescribe|\bdescription\b|\babout (your|the)|\boverview|\bsummary|\bpitch\b|\bwhat (does|do|is) (your|the) (company|startup|business)|\bwhat you do\b|\bwhy (you|us|should)/;

function stem(w: string): string {
  return w.replace(/(ies)$/, "y").replace(/(ing|ed|es|s)$/, "").slice(0, 8);
}
function words(s: string): string[] {
  return (s.toLowerCase().normalize("NFKD").match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? []).map((w) => w.replace(/['’]s?$/, ""));
}
export function terms(question: string, help = ""): { terms: string[]; broad: boolean } {
  const q = `${question} ${help}`.toLowerCase();
  const own = words(q).filter((w) => w.length > 2 && !STOP.has(w));
  const adds = EXPAND.filter((e) => e.words.test(q)).flatMap((e) => e.adds);
  return { terms: [...new Set([...own, ...adds].map(stem))].filter((t) => t.length > 1), broad: BROAD.test(q) };
}

const DECK = /pitch_deck|business_plan/;

/**
 * The pages to write from: best match first, the deck's opening pages for broad
 * questions, never more than `maxChars` in all. Pages with no matching word are
 * left out (they would only invite filler).
 */
export function rankPages(question: string, help: string, pages: KbPage[], opts: { maxChars?: number; maxPages?: number; pageChars?: number } = {}): Excerpt[] {
  const { maxChars = 9000, maxPages = 8, pageChars = 1600 } = opts;
  const t = terms(question, help);
  if (!t.terms.length && !t.broad) return [];
  const want = new Set(t.terms);
  const hasDeck = pages.some((p) => DECK.test(p.kind) && p.text.trim().length >= 20);
  const scored = pages.filter((p) => p.text.trim().length >= 20).map((p) => {
    const ws = words(p.text).map(stem);
    const seen = new Set<string>();
    let hits = 0;
    for (const w of ws) if (want.has(w)) { hits++; seen.add(w); }
    // distinct matches count most; repeats a little; long pages don't win by length alone
    let score = seen.size * 3 + Math.min(hits, 20) * 0.3;
    if (t.broad && DECK.test(p.kind)) score += p.page_no <= 3 ? 4 : 1;
    if (DECK.test(p.kind)) score += 0.5;
    // "about your company" is the deck's job; a registry search or contract only adds detail
    else if (t.broad && hasDeck) score *= 0.5;
    return { p, score, distinct: seen.size };
  }).filter((x) => x.distinct > 0 || (t.broad && DECK.test(x.p.kind) && x.p.page_no <= 3));
  scored.sort((a, b) => b.score - a.score || a.p.page_no - b.p.page_no);
  const out: Excerpt[] = [];
  let used = 0;
  for (const { p, score } of scored) {
    if (out.length >= maxPages || used >= maxChars) break;
    const text = p.text.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, Math.min(pageChars, maxChars - used));
    out.push({ file_id: p.file_id, title: p.title, page_no: p.page_no, text, score: Math.round(score * 10) / 10 });
    used += text.length;
  }
  return out;
}

export function excerptText(ex: Excerpt[]): string {
  return ex.map((e) => `From "${e.title}", page ${e.page_no}:\n${e.text}`).join("\n\n");
}

/**
 * Sentences that the material doesn't back: fewer than 40% of their content words
 * appear anywhere in the facts, excerpts, question or opportunity. Placeholders in
 * [brackets] are fine (they are the honest gaps).
 */
export function unsupportedSentences(answer: string, support: string): string[] {
  const have = new Set(words(support).map(stem));
  const out: string[] = [];
  for (const raw of answer.replace(/\[[^\]]*\]/g, " ").split(/(?<=[.!?])\s+|\n+/)) {
    const s = raw.trim();
    const content = words(s).filter((w) => w.length > 3 && !STOP.has(w) && !/^\d/.test(w)).map(stem);
    if (content.length < 4) continue;
    const backed = content.filter((w) => have.has(w)).length;
    if (backed / content.length < 0.4) out.push(s.slice(0, 200));
  }
  return out;
}

/** Figures in `text` (1,200 / 4.5 / 30%) that appear nowhere in `against`. */
export function newFigures(text: string, against: string): string[] {
  const nums = (t: string) => (t.replace(/\[[^\]]*\]/g, " ").match(/\d[\d,.]*\d|\d/g) ?? []).map((n) => n.replace(/,/g, "").replace(/\.$/, ""));
  const have = new Set(nums(against));
  return [...new Set(nums(text))].filter((n) => !have.has(n));
}

/** The reviewer's rewrite is kept only when it adds no figure and no sentence that the
 *  draft and the founder's material don't already back. */
export function revisionIsSafe(draft: string, revised: string, support: string): boolean {
  if (newFigures(revised, `${draft}\n${support}`).length) return false;
  return unsupportedSentences(revised, support).length <= unsupportedSentences(draft, support).length;
}
