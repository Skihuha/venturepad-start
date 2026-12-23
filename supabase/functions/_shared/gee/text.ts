// ── MyGee: exact counting, limit reading and fitting (no AI) ──────────────────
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

// ── Form language ───────────────────────────────────────────────────────────
// Many African funders publish forms in French, Portuguese, Swahili or Arabic.
// A light word check on the question and help text; English when unsure.
export type FormLanguage = "en" | "fr" | "pt" | "sw" | "ar";
export const LANGUAGE_NAMES: Record<FormLanguage, string> = { en: "English", fr: "French", pt: "Portuguese", sw: "Swahili", ar: "Arabic" };
const WORDS: Array<[Exclude<FormLanguage, "en" | "ar">, RegExp]> = [
  ["fr", /\b(votre|vos|quel(le)?s?|pourquoi|comment|entreprise|projet|décrivez|êtes|avez|chiffre d'affaires|les|des|est|une)\b/giu],
  ["pt", /\b(sua|seu|você|vocês|qual|quais|por que|empresa|descreva|projeto|negócio|são|uma|não)\b/giu],
  ["sw", /\b(yako|wako|nini|kwa nini|kampuni|biashara|eleza|mradi|je|na|ya|wa|kwa)\b/giu],
];
const EN = /\b(your|what|why|how|describe|company|business|the|and|of|is|are)\b/giu;
export function detectFormLanguage(text: string): FormLanguage {
  const t = (text ?? "").toLowerCase();
  if (!t.trim()) return "en";
  const arabic = (t.match(/[؀-ۿ]/g) ?? []).length;
  if (arabic > 5 && arabic > t.replace(/\s/g, "").length / 3) return "ar";
  const en = (t.match(EN) ?? []).length;
  let best: FormLanguage = "en", score = en;
  for (const [lang, re] of WORDS) {
    const n = (t.match(re) ?? []).length;
    if (n > score + 1 || (n >= 2 && n > score)) { best = lang; score = n; }
  }
  return best;
}
