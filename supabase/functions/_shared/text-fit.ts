// ── Text fit: how many lines a paragraph takes in a box (pure; text-fit_test.ts) ──
// Deck Rewrite never lets new words wrap onto more lines than the founder's words did.
// Widths come from real font tables (font-metrics.ts, generated); Office fonts are
// measured through their metric-compatible twins. Both the old and the new text are
// measured the same way, so the check compares like with like even where our wrap
// differs a little from PowerPoint's.
import { FONT_CHARS, FONT_WIDTHS } from "./font-metrics.ts";

export const EMU_PER_PT = 12700;

/** Office and common names → a family we have widths for. null = unknown (measured wide). */
const ALIASES: Record<string, string> = {
  calibri: "carlito", "calibri light": "carlito", carlito: "carlito", aptos: "carlito",
  cambria: "caladea", caladea: "caladea",
  arial: "liberation sans", helvetica: "liberation sans", "helvetica neue": "liberation sans", "arial nova": "liberation sans",
  arimo: "liberation sans", "liberation sans": "liberation sans", "segoe ui": "liberation sans", "sf pro": "liberation sans",
  "times new roman": "liberation serif", times: "liberation serif", tinos: "liberation serif", "liberation serif": "liberation serif",
  verdana: "dejavu sans", tahoma: "dejavu sans", "dejavu sans": "dejavu sans",
  georgia: "dejavu serif", "dejavu serif": "dejavu serif",
};

interface Table { map: Map<number, number>; avg: number }
const TABLES = new Map<string, [Table, Table]>();
const chars = Array.from(FONT_CHARS).map((c) => c.codePointAt(0)!);

function table(key: string): [Table, Table] | null {
  const hit = TABLES.get(key);
  if (hit) return hit;
  const raw = FONT_WIDTHS[key];
  if (!raw) return null;
  const make = (s: string): Table => {
    const w = s.split(",").map(Number);
    const map = new Map<number, number>();
    chars.forEach((c, i) => map.set(c, w[i]));
    return { map, avg: w.slice(65 - 32, 123 - 32).reduce((a, b) => a + b, 0) / (123 - 65) };
  };
  const t: [Table, Table] = [make(raw[0]), make(raw[1])];
  TABLES.set(key, t);
  return t;
}

/** "Montserrat SemiBold", "Calibri Light", "+mn-lt" (already resolved) → a width-table key. */
export function fontKey(name: string | null | undefined): string | null {
  const n = String(name ?? "").toLowerCase().replace(/["']/g, "").trim();
  if (!n) return null;
  if (ALIASES[n]) return ALIASES[n];
  if (FONT_WIDTHS[n]) return n;
  const base = n.replace(/\s+(thin|extralight|extra light|light|regular|medium|semibold|semi bold|bold|extrabold|extra bold|black|italic|display|condensed|narrow)\b.*$/, "").trim();
  if (ALIASES[base]) return ALIASES[base];
  if (FONT_WIDTHS[base]) return base;
  return null;
}
export const knownFont = (name: string | null | undefined) => fontKey(name) !== null;

// Unknown fonts (Century Gothic, Avenir, Futura...) are measured with the widest of a few
// wide faces, so a rewrite is never allowed to be longer than it could safely be.
const WIDE = ["dejavu sans", "montserrat", "poppins"];

/** Width of one character in 1/1000 em. */
function charWidth(cp: number, key: string | null, bold: boolean): number {
  if (key) {
    const t = table(key);
    if (t) { const tb = t[bold ? 1 : 0]; return tb.map.get(cp) ?? tb.avg; }
  }
  let w = 0;
  for (const k of WIDE) { const t = table(k); if (t) { const tb = t[bold ? 1 : 0]; w = Math.max(w, tb.map.get(cp) ?? tb.avg); } }
  return w || 600;
}

export interface Seg { text: string; bold?: boolean }
export interface FontSpec { font: string | null; sizePt: number; bold?: boolean }

/** Width in EMU of text set in one font. */
export function measure(text: string, f: FontSpec): number {
  return measureSegs([{ text, bold: f.bold }], f);
}
export function measureSegs(segs: Seg[], f: FontSpec): number {
  const key = fontKey(f.font);
  let w = 0;
  for (const s of segs) for (const ch of s.text) w += charWidth(ch.codePointAt(0)!, key, s.bold ?? !!f.bold);
  return (w / 1000) * f.sizePt * EMU_PER_PT;
}

export interface Wrapped { lines: number; widest: number; lineWidths: number[] }

/**
 * Greedy wrap like PowerPoint's: break after spaces (and hyphens), a word longer than the
 * line is broken by characters, "\n" is a hard break. `width` is the usable width in EMU;
 * wrap=false puts each hard line on one line whatever its width.
 */
export function wrap(segs: Seg[], f: FontSpec, width: number, doWrap = true): Wrapped {
  const key = fontKey(f.font);
  const scale = (f.sizePt * EMU_PER_PT) / 1000;
  // characters with their widths, hard lines split
  const hard: Array<Array<{ ch: string; w: number }>> = [[]];
  for (const s of segs) {
    for (const ch of s.text) {
      if (ch === "\n" || ch === "\u000b") { hard.push([]); continue; }
      hard[hard.length - 1].push({ ch, w: charWidth(ch.codePointAt(0)!, key, s.bold ?? !!f.bold) * scale });
    }
  }
  const lineWidths: number[] = [];
  for (const line of hard) {
    if (!doWrap || width <= 0) { lineWidths.push(trimmedWidth(line, 0, line.length)); continue; }
    // words: runs ending in a space or hyphen
    const words: Array<[number, number]> = [];
    let s = 0;
    for (let i = 0; i < line.length; i++) {
      if (line[i].ch === " " || line[i].ch === "-" || line[i].ch === "\u2013" || line[i].ch === "/") { words.push([s, i + 1]); s = i + 1; }
    }
    if (s < line.length || !words.length) words.push([s, line.length]);
    let start = 0, end = 0; // the current line is line[start, end)
    for (const [a, b] of words) {
      if (end === start || trimmedWidth(line, start, b) <= width) end = b;
      else { lineWidths.push(trimmedWidth(line, start, end)); start = a; end = b; }
      // a word wider than the whole line is broken by characters
      while (trimmedWidth(line, start, end) > width && end - start > 1) {
        let cut = start + 1;
        while (cut < end - 1 && trimmedWidth(line, start, cut + 1) <= width) cut++;
        lineWidths.push(trimmedWidth(line, start, cut));
        start = cut;
      }
    }
    lineWidths.push(trimmedWidth(line, start, end));
  }
  return { lines: lineWidths.length, widest: Math.max(0, ...lineWidths), lineWidths };
}

function trimmedWidth(line: Array<{ ch: string; w: number }>, a: number, b: number): number {
  let e = b;
  while (e > a && line[e - 1].ch === " ") e--;
  let w = 0;
  for (let i = a; i < e; i++) w += line[i].w;
  return w;
}

export interface FitBox { width: number; wrap: boolean; font: string | null; sizePt: number; bold?: boolean }
export interface FitResult {
  ok: boolean;
  lines: number;        // lines the new text takes
  maxLines: number;     // lines the founder's text took (the limit)
  fill: number;         // 0..1+: how full the widest line is (new)
  reason?: "more_lines" | "too_wide";
}

/** Safety margin on the line width: fonts we only know approximately get a wider one. */
export const marginFor = (font: string | null) => (knownFont(font) ? 0.97 : 0.92);

/**
 * Does the new paragraph fit where the old one was? Same number of lines or fewer, and
 * no line wider than the box (with a margin). With wrap off, no wider than the old text
 * or the box, whichever is larger.
 */
export function fits(oldSegs: Seg[], newSegs: Seg[], box: FitBox): FitResult {
  const f: FontSpec = { font: box.font, sizePt: box.sizePt, bold: box.bold };
  const margin = marginFor(box.font);
  const before = wrap(oldSegs, f, box.width, box.wrap);
  const after = wrap(newSegs, f, box.width * margin, box.wrap);
  const maxLines = Math.max(1, before.lines);
  const fill = box.width > 0 ? after.widest / box.width : 0;
  if (after.lines > maxLines) return { ok: false, lines: after.lines, maxLines, fill, reason: "more_lines" };
  if (!box.wrap) {
    const limit = Math.max(before.widest, box.width * margin);
    if (after.widest > limit) return { ok: false, lines: after.lines, maxLines, fill, reason: "too_wide" };
  }
  return { ok: true, lines: after.lines, maxLines, fill };
}

/** Roughly how many characters fit on one line of the box (for the prompt). */
export function charsPerLine(box: FitBox): number {
  const sample = "the quick brown fox jumps over a lazy dog 2024 ";
  const w = measure(sample, { font: box.font, sizePt: box.sizePt, bold: box.bold }) / sample.length;
  return w > 0 ? Math.max(4, Math.floor((box.width * marginFor(box.font)) / w)) : 40;
}
