// ── Gee: exact counting, limit reading and fitting (no AI) ──────────────────
// Character counts are done here, in code, never by a model.
// Convention (shown to the founder): a character is a Unicode code point, and
// spaces, punctuation and line breaks all count. A page's maxlength attribute counts
// UTF-16 units instead (an emoji is 2), so when a field has maxlength both counts are
// checked and the stricter one decides.

export interface Limits { char_limit: number | null; word_limit: number | null; source: "maxlength" | "text" | "both" | "none" }

/** Code points: what a person means by "characters". */
export const countChars = (s: string): number => Array.from(s ?? "").length;
/** UTF-16 units: what an HTML maxlength checks. */
export const countUnits = (s: string): number => (s ?? "").length;
export const countCharsNoSpaces = (s: string): number => Array.from((s ?? "").replace(/\s+/g, "")).length;
export function countWords(s: string): number {
  const t = (s ?? "").trim();
  if (!t) return 0;
  // a word is a run of letters/digits (apostrophes and hyphens inside a word don't split it)
  return (t.match(/[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu) ?? []).length;
}

const NUM = "(\\d{1,3}(?:[,\\s]\\d{3})+|\\d+)";
const toInt = (s: string) => Number(s.replace(/[,\s]/g, ""));

/** Reads limits stated in a question's text ("max 250 words", "(500 characters)", "up to 1,000 chars"). */
export function limitsFromText(text: string): { char_limit: number | null; word_limit: number | null } {
  const t = (text ?? "").toLowerCase();
  let char_limit: number | null = null;
  let word_limit: number | null = null;
  const charRe = new RegExp(`${NUM}\\s*(?:-|\\s)?(?:characters?|chars?)\\b`, "g");
  const wordRe = new RegExp(`${NUM}\\s*(?:-|\\s)?words?\\b`, "g");
  const pick = (re: RegExp) => {
    const out: number[] = [];
    for (const m of t.matchAll(re)) {
      // skip "minimum 50 words": a minimum is not a limit
      const before = t.slice(Math.max(0, (m.index ?? 0) - 14), m.index ?? 0);
      if (/\b(min|minimum|at least)\b/.test(before)) continue;
      const n = toInt(m[1]);
      if (n > 0 && n <= 100000) out.push(n);
    }
    return out.length ? Math.min(...out) : null;
  };
  char_limit = pick(charRe);
  word_limit = pick(wordRe);
  return { char_limit, word_limit };
}

/** Combines a field's maxlength with limits stated in its label/help text. The stricter wins. */
export function resolveLimits(maxlength: number | null | undefined, text: string): Limits {
  const fromText = limitsFromText(text);
  const ml = maxlength && maxlength > 0 && maxlength < 1_000_000 ? maxlength : null;
  const char_limit = ml && fromText.char_limit ? Math.min(ml, fromText.char_limit) : (ml ?? fromText.char_limit);
  const source = ml && (fromText.char_limit || fromText.word_limit) ? "both" : ml ? "maxlength" : (fromText.char_limit || fromText.word_limit) ? "text" : "none";
  return { char_limit, word_limit: fromText.word_limit, source };
}

export interface LimitCheck {
  character_count: number; character_count_utf16: number; character_count_no_spaces: number; word_count: number;
  character_limit: number | null; word_limit: number | null; within_limit: boolean; over_by: { characters: number; words: number };
}

export function checkLimits(answer: string, limits: { char_limit: number | null; word_limit: number | null; maxlength?: number | null }): LimitCheck {
  const chars = countChars(answer);
  const units = countUnits(answer);
  const words = countWords(answer);
  const overChars = limits.char_limit ? Math.max(0, chars - limits.char_limit) : 0;
  const overUnits = limits.maxlength ? Math.max(0, units - limits.maxlength) : 0;
  const overWords = limits.word_limit ? Math.max(0, words - limits.word_limit) : 0;
  return {
    character_count: chars, character_count_utf16: units, character_count_no_spaces: countCharsNoSpaces(answer), word_count: words,
    character_limit: limits.char_limit, word_limit: limits.word_limit,
    within_limit: overChars === 0 && overUnits === 0 && overWords === 0,
    over_by: { characters: Math.max(overChars, overUnits), words: overWords },
  };
}

/**
 * Deterministic last resort when a rewrite is still too long: keeps whole sentences
 * while they fit, else whole words. Never cuts inside a word or number.
 */
export function fitToLimit(text: string, limits: { char_limit: number | null; word_limit: number | null; maxlength?: number | null }): { text: string; trimmed: boolean } {
  const fits = (s: string) => checkLimits(s, limits).within_limit;
  const clean = (text ?? "").trim();
  if (fits(clean)) return { text: clean, trimmed: false };
  const sentences = clean.match(/[^.!?]+[.!?]+(\s+|$)|[^.!?]+$/g) ?? [clean];
  let out = "";
  for (const s of sentences) {
    const next = (out + s).trim();
    if (!fits(next)) break;
    out = out + s;
  }
  out = out.trim();
  if (out) return { text: out, trimmed: true };
  // first sentence alone is too long: whole words, then an ellipsis-free full stop
  const words = clean.split(/\s+/);
  let acc = "";
  for (const w of words) {
    const next = acc ? `${acc} ${w}` : w;
    if (!fits(next)) break;
    acc = next;
  }
  return { text: acc.replace(/[,;:\-–]+$/, ""), trimmed: true };
}

/** Normalised form of a question, for de-duplication and memory lookup. */
export function questionKey(q: string): string {
  return (q ?? "").toLowerCase()
    .replace(/\(?\s*(max(imum)?|up to|no more than|limit(ed)?( to)?)?\s*\d[\d,\s]*\s*(characters?|chars?|words?)\s*\)?/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, 500);
}

/** Plain-text cleanup for anything that came from a web page. */
export function cleanText(s: unknown, max: number): string {
  if (typeof s !== "string") return "";
  // drop control characters except newline/tab, collapse runs of blank lines
  // deno-lint-ignore no-control-regex
  return s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").replace(/\n{3,}/g, "\n\n").slice(0, max).trim();
}

// ── The shape a box asks for ("two to three lines", "3-5 bullet points") ────
// Forms put instructions under the question that matter as much as the content.
// They are read here, given to the writer as a requirement, and checked after.

export interface Shape {
  bullets: { min: number; max: number } | null;
  sentences: { min: number; max: number } | null;
  /** a soft word cap that follows from the sentences asked for (not a stated limit) */
  words: number | null;
}

const NUMW: Record<string, number> = { one: 1, a: 1, single: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, few: 3, couple: 2 };
const n = (s: string | undefined) => (s == null ? NaN : /^\d+$/.test(s) ? Number(s) : NUMW[s.toLowerCase()] ?? NaN);
const NW = "(\\d{1,2}|one|a|single|two|three|four|five|six|seven|eight|nine|ten|few|couple)";

export function shapeFromText(text: string): Shape {
  const t = ` ${(text ?? "").toLowerCase().replace(/[–—]/g, "-")} `;
  let bullets: Shape["bullets"] = null;
  let sentences: Shape["sentences"] = null;
  const range = (unit: string) => new RegExp(`${NW}(?:\\s*(?:-|to|or)\\s*${NW})?(?: of)?\\s+(?:short |brief |concise |key |main )?${unit}`);
  const b = range("(?:bullet(?:ed)?(?: points?)?|bullets|points)").exec(t);
  if (b && /bullet/.test(b[0])) {
    const lo = n(b[1]), hi = n(b[2] ?? b[1]);
    if (lo > 0 && hi >= lo && hi <= 15) bullets = { min: lo, max: hi };
  } else if (/\bbullet(?:ed)?\s*(?:points?|list|form)?\b|\bas a list\b|\blist (?:them|up to)\b/.test(t)) {
    bullets = { min: 3, max: 5 };
  }
  const s = range("(?:lines?|sentences?)\\b").exec(t);
  if (s) {
    const lo = n(s[1]), hi = n(s[2] ?? s[1]);
    if (lo > 0 && hi >= lo && hi <= 12) sentences = { min: lo, max: hi };
  } else if (/\b(one[- ]liner|tagline|one line|in a sentence)\b/.test(t)) sentences = { min: 1, max: 1 };
  else if (/\bshort paragraph\b|\bbriefly\b|\bin brief\b|\bin a few words\b|\bshort description\b/.test(t)) sentences = { min: 1, max: /few words/.test(t) ? 1 : 3 };
  // a line in an application box holds a sentence of about 20 to 25 words
  const words = bullets ? bullets.max * 30 : sentences ? sentences.max * 25 : null;
  return { bullets, sentences, words };
}

export function shapeText(s: Shape): string {
  if (s.bullets) {
    const c = s.bullets.min === s.bullets.max ? `${s.bullets.max}` : `${s.bullets.min} to ${s.bullets.max}`;
    return `${c} bullet points ("- " at the start of each), each one complete sentence that makes one point. Nothing before or after the bullets.`;
  }
  if (s.sentences) {
    const c = s.sentences.min === s.sentences.max ? (s.sentences.max === 1 ? "one sentence" : `${s.sentences.max} sentences`) : `${s.sentences.min} to ${s.sentences.max} sentences`;
    return `${c} in all (one short paragraph, about ${s.sentences.max * 20} words at most). No more.`;
  }
  return "";
}

const BULLET = /^\s*(?:[-•*▪●–]|\d{1,2}[.)])\s+/;
export function bulletLines(answer: string): string[] {
  return answer.split(/\n+/).filter((l) => BULLET.test(l));
}
/** Sentences, not fooled by decimals (115.5), "e.g." or "km/h". */
export function sentencesOf(text: string): string[] {
  return (text ?? "").replace(/\b(e\.g|i\.e|etc|vs|approx|incl|no)\.\s/gi, "$1․ ").split(/(?<=[.!?])\s+(?=[A-Z0-9"“(\[$])|\n+/)
    .map((x) => x.replace(/․/g, ".").trim()).filter((x) => /[\p{L}\p{N}]/u.test(x));
}

/** What the answer gets wrong about the shape asked for; empty when it fits. */
export function shapeProblems(answer: string, s: Shape): string[] {
  const out: string[] = [];
  if (s.bullets) {
    const bl = bulletLines(answer);
    if (!bl.length) out.push("not in bullet points");
    else if (bl.length > s.bullets.max) out.push(`${bl.length} bullet points, ${s.bullets.max} at most`);
    else if (bl.length < s.bullets.min) out.push(`${bl.length} bullet points, ${s.bullets.min} at least`);
    if (bl.length && answer.split(/\n+/).some((l) => l.trim() && !BULLET.test(l) && !/:\s*$/.test(l))) out.push("text outside the bullets");
  } else if (s.sentences) {
    const k = sentencesOf(answer).length;
    if (k > s.sentences.max) out.push(`${k} sentences, ${s.sentences.max} at most`);
    if (bulletLines(answer).length) out.push("bullet points where sentences were asked for");
  }
  return out;
}

/** Last resort when a rewrite still doesn't fit the shape: cut or split, never invent. */
export function forceShape(answer: string, s: Shape): string {
  if (s.bullets) {
    let items = bulletLines(answer).map((l) => l.replace(BULLET, "").trim());
    if (!items.length) items = sentencesOf(answer);
    return items.slice(0, s.bullets.max).map((x) => `- ${x}`).join("\n");
  }
  if (s.sentences) {
    const lines = bulletLines(answer).length ? bulletLines(answer).map((l) => l.replace(BULLET, "").trim()) : sentencesOf(answer);
    return lines.slice(0, s.sentences.max).map((x) => /[.!?]$/.test(x) ? x : `${x}.`).join(" ");
  }
  return answer;
}

/**
 * Text that reads like a list of specs rather than something a person wrote: many
 * figures or comma-strung items in one sentence, semicolon chains, "Label: a, b, c".
 */
export function readsLikeAList(answer: string): boolean {
  if (bulletLines(answer).length) return false;
  return sentencesOf(answer).some((x) => {
    const figures = (x.match(/\d[\d,.]*\s*(?:%|k|m|kg|km|km\/h|years?|months?)?/gi) ?? []).length;
    const commas = (x.match(/,/g) ?? []).length;
    return figures >= 4 || commas >= 5 || (x.match(/;/g) ?? []).length >= 2 || /^[A-Z][\w ]{2,25}:\s/.test(x) || countWords(x) > 45;
  });
}
