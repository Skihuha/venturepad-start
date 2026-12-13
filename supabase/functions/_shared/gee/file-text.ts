// ── Gee: the text inside a file the founder uploads from the extension ──────
// PDF pages (unpdf), PowerPoint slides, Word documents and Excel sheets (their XML,
// read straight from the zip with fflate), CSV and plain text. Only text is taken:
// nothing is run, no macros, no external links. Zip entries are size-checked before
// they are inflated, so a tiny "zip bomb" can't fill the function's memory.

import { unzipSync } from "npm:fflate@0.8.4";
import { unspace } from "./text-clean.ts";

export interface FilePage { page_no: number; text: string }
export interface FileText { kind: "pdf" | "slides" | "doc" | "sheet" | "text" | "image"; pages: FilePage[]; note?: string }

/** Types Gee takes from the extension: what a founder's deck, model or cap table comes as. */
export const UPLOAD_TYPES: Record<string, { mime: string; kind: FileText["kind"] }> = {
  pdf: { mime: "application/pdf", kind: "pdf" },
  pptx: { mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation", kind: "slides" },
  docx: { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", kind: "doc" },
  xlsx: { mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", kind: "sheet" },
  csv: { mime: "text/csv", kind: "sheet" },
  xlsm: { mime: "application/vnd.ms-excel.sheet.macroEnabled.12", kind: "sheet" },
  tsv: { mime: "text/tab-separated-values", kind: "sheet" },
  odt: { mime: "application/vnd.oasis.opendocument.text", kind: "doc" },
  ods: { mime: "application/vnd.oasis.opendocument.spreadsheet", kind: "sheet" },
  odp: { mime: "application/vnd.oasis.opendocument.presentation", kind: "slides" },
  rtf: { mime: "application/rtf", kind: "doc" },
  html: { mime: "text/html", kind: "text" },
  htm: { mime: "text/html", kind: "text" },
  txt: { mime: "text/plain", kind: "text" },
  md: { mime: "text/markdown", kind: "text" },
  // pictures of documents (a photographed letter): no text layer, read with OCR
  png: { mime: "image/png", kind: "image" },
  jpg: { mime: "image/jpeg", kind: "image" },
  jpeg: { mime: "image/jpeg", kind: "image" },
  webp: { mime: "image/webp", kind: "image" },
};
/** Old binary Office files: not read; the founder is asked for the current format. */
export const LEGACY: Record<string, string> = { doc: "docx", xls: "xlsx", ppt: "pptx" };
export const UPLOAD_MAX_BYTES = 20 * 1024 * 1024;
const MAX_PAGES = 80;
const PAGE_CHARS = 6000;
const ENTRY_MAX = 25 * 1024 * 1024;   // one inflated XML part
const UNZIP_MAX = 60 * 1024 * 1024;   // all parts we inflate together
const MAX_ROWS = 300;
const MAX_COLS = 40;

export class FileTextError extends Error {}

export const extOf = (name: string) => (name.split(".").pop() ?? "").toLowerCase();

/** The file's text, page by page (slides, sheets and ~3,000-word chunks of documents count as pages). */
export async function fileText(bytes: Uint8Array, filename: string): Promise<FileText> {
  const ext = extOf(filename);
  const t = UPLOAD_TYPES[ext];
  if (!t) throw new FileTextError(LEGACY[ext] ? "legacy" : "unsupported");
  const out = await rawText(ext, bytes);
  return { ...out, pages: out.pages.map((p) => ({ ...p, text: unspace(p.text) })) };
}

async function rawText(ext: string, bytes: Uint8Array): Promise<FileText> {
  if (UPLOAD_TYPES[ext].kind === "image") return { kind: "image", pages: [] };
  if (ext === "pdf") return pdfText(bytes);
  if (ext === "csv" || ext === "tsv") {
    const rows = ext === "tsv" ? decode(bytes).split(/\r?\n/).map((l) => l.split("\t")) : csvRows(decode(bytes));
    return { kind: "sheet", pages: sheetPages("Sheet 1", rows.slice(0, MAX_ROWS).map((r) => r.slice(0, MAX_COLS).map((c) => tidyNumber(c.trim())).join(" | ").replace(/( \| )+$/, "")).filter((r) => r.replace(/[ |]/g, "")), 0) };
  }
  if (ext === "txt" || ext === "md") return { kind: "text", pages: chunk(decode(bytes)) };
  if (ext === "html" || ext === "htm") return { kind: "text", pages: chunk(htmlText(decode(bytes))) };
  if (ext === "rtf") return { kind: "doc", pages: chunk(rtfText(decode(bytes))) };
  if (ext === "odt" || ext === "ods" || ext === "odp") {
    const files = unzip(bytes, (name) => name === "content.xml");
    const xml = files["content.xml"];
    if (!xml) throw new FileTextError("damaged");
    if (ext === "ods") return { kind: "sheet", pages: odsSheets(xml) };
    if (ext === "odp") return { kind: "slides", pages: odpSlides(xml) };
    return { kind: "doc", pages: chunk(odfRuns(xml)) };
  }
  const files = unzip(bytes, (name) =>
    ext === "pptx" ? /^ppt\/slides\/slide\d+\.xml$/.test(name)
    : ext === "docx" ? name === "word/document.xml"
    : name === "xl/workbook.xml" || name === "xl/_rels/workbook.xml.rels" || name === "xl/sharedStrings.xml" || /^xl\/worksheets\/sheet\d+\.xml$/.test(name));
  if (ext === "pptx") return { kind: "slides", pages: slides(files) };
  if (ext === "docx") return { kind: "doc", pages: docx(files) };
  return { kind: "sheet", pages: xlsx(files) };
}

/** A sheet's rows as pages of about PAGE_CHARS each ("Sheet: name", then "(continued)"). */
function sheetPages(name: string, rows: string[], start: number): FilePage[] {
  const out: FilePage[] = [];
  let cur = `Sheet: ${name}`;
  for (const r of rows) {
    if (cur.length + r.length + 1 > PAGE_CHARS && cur.includes("\n")) {
      out.push({ page_no: start + out.length + 1, text: cur });
      cur = `Sheet: ${name} (continued)`;
    }
    cur += `\n${r.slice(0, PAGE_CHARS - 100)}`;
  }
  if (cur.includes("\n")) out.push({ page_no: start + out.length + 1, text: cur });
  return out;
}

// ── OpenDocument (LibreOffice, Google Docs exports) ─────────────────────────
function odfRuns(xml: string): string {
  return unxml(xml.replace(/<text:tab\/>/g, " ").replace(/<text:s(?:\s+text:c="(\d+)")?\/>/g, " ")
    .replace(/<text:line-break\/>/g, "\n").replace(/<\/text:(p|h)>/g, "\n").replace(/<[^>]+>/g, ""))
    .replace(/[ \t]+/g, " ").replace(/\n[ \t]+/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}
function odsSheets(xml: string): FilePage[] {
  const pages: FilePage[] = [];
  for (const t of xml.matchAll(/<table:table\b([^>]*)>([\s\S]*?)<\/table:table>/g)) {
    if (pages.length >= MAX_PAGES) break;
    const name = unxml(/table:name="([^"]*)"/.exec(t[1])?.[1] ?? `Sheet ${pages.length + 1}`);
    const rows: string[] = [];
    for (const r of t[2].matchAll(/<table:table-row\b[^>]*>([\s\S]*?)<\/table:table-row>/g)) {
      if (rows.length >= MAX_ROWS) break;
      const cells: string[] = [];
      for (const c of r[1].matchAll(/<table:(?:covered-)?table-cell\b([^>]*?)(?:\/>|>([\s\S]*?)<\/table:(?:covered-)?table-cell>)/g)) {
        const rep = Math.min(Number(/table:number-columns-repeated="(\d+)"/.exec(c[1])?.[1] ?? 1), MAX_COLS);
        const val = /office:value="([^"]*)"/.exec(c[1])?.[1];
        const text = val !== undefined && !/office:value-type="(string|date|time)"/.test(c[1]) ? tidyNumber(val) : odfRuns(c[2] ?? "").replace(/\n/g, " ");
        for (let i = 0; i < rep && cells.length < MAX_COLS; i++) cells.push(text);
      }
      const line = cells.join(" | ").replace(/( \| )+$/, "");
      if (line.replace(/[ |]/g, "")) rows.push(line);
    }
    pages.push(...sheetPages(name, rows, pages.length));
  }
  return pages.slice(0, MAX_PAGES);
}
function odpSlides(xml: string): FilePage[] {
  return [...xml.matchAll(/<draw:page\b[^>]*>([\s\S]*?)<\/draw:page>/g)].slice(0, MAX_PAGES)
    .map((m, i) => ({ page_no: i + 1, text: clip(odfRuns(m[1])) }));
}

// ── RTF and web pages ───────────────────────────────────────────────────────
export function rtfText(rtf: string): string {
  let s = rtf.replace(/\{\\\*[^{}]*(\{[^{}]*\}[^{}]*)*\}/g, "") // ignorable destinations ({\* ...})
    .replace(/\{\\(fonttbl|colortbl|stylesheet|info|pict)[\s\S]*?\}\s*(?=\{|\\|$)/g, "");
  s = s.replace(/\\'([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\u(-?\d+)\??/g, (_, n) => String.fromCharCode((Number(n) + 65536) % 65536))
    .replace(/\\(par|line|row|page|sect)\b ?/g, "\n").replace(/\\(tab|cell)\b ?/g, " ")
    .replace(/\\[a-z]+-?\d* ?/gi, "").replace(/\\([{}\\])/g, "$1").replace(/[{}]/g, "");
  return s.replace(/[ \t]+/g, " ").replace(/\n[ \t]+/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}
export function htmlText(html: string): string {
  return unxml(html.replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|h[1-6]|li|tr|section|article|table)>/gi, "\n")
    .replace(/<(td|th)\b[^>]*>/gi, " | ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " "))
    .replace(/[ \t]+/g, " ").replace(/\n[ \t]+/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

// ── PDF ─────────────────────────────────────────────────────────────────────
async function pdfText(bytes: Uint8Array): Promise<FileText> {
  const { getDocumentProxy, extractText } = await import("npm:unpdf@1.3.2");
  let pdf;
  try { pdf = await getDocumentProxy(new Uint8Array(bytes)); } catch (e) {
    throw new FileTextError(/password/i.test(String((e as Error)?.message ?? e)) ? "password" : "damaged");
  }
  const { totalPages, text } = await extractText(pdf, { mergePages: false });
  const list = (text as string[]).slice(0, MAX_PAGES);
  const pages = list.map((t, i) => ({ page_no: i + 1, text: clip(t.replace(/[ \t]+/g, " ").trim()) }));
  const note = totalPages > MAX_PAGES ? `Gee read the first ${MAX_PAGES} of ${totalPages} pages.` : undefined;
  return { kind: "pdf", pages, note };
}

// ── Office files (zip of XML) ───────────────────────────────────────────────
function unzip(bytes: Uint8Array, want: (name: string) => boolean): Record<string, string> {
  let total = 0;
  let raw: Record<string, Uint8Array>;
  try {
    raw = unzipSync(bytes, {
      filter: (f) => {
        if (!want(f.name)) return false;
        if (f.originalSize > ENTRY_MAX) throw new FileTextError("too_big");
        total += f.originalSize;
        if (total > UNZIP_MAX) throw new FileTextError("too_big");
        return true;
      },
    });
  } catch (e) {
    if (e instanceof FileTextError) throw e;
    throw new FileTextError("damaged");
  }
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) out[k] = decode(v);
  return out;
}

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
export function unxml(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e: string) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : "";
    }
    return ENT[e.toLowerCase()] ?? "";
  });
}

/** Text runs (<a:t>, <w:t>, <t>) with paragraph ends as new lines. */
function runs(xml: string, tag: string, para: string): string {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([^<]*)</${tag}>|</${para}>|<${para.replace(/:p$/, ":br")}\\b[^>]*/>|<w:tab/>`, "g");
  let out = "";
  for (const m of xml.matchAll(re)) {
    if (m[1] !== undefined) out += unxml(m[1]);
    else if (m[0] === "<w:tab/>") out += " ";
    else out += "\n";
  }
  return out.replace(/[ \t]+/g, " ").replace(/\n[ \t]+/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

const num = (s: string) => Number(/(\d+)\.xml$/.exec(s)?.[1] ?? 0);

function slides(files: Record<string, string>): FilePage[] {
  return Object.keys(files).filter((k) => k.startsWith("ppt/slides/")).sort((a, b) => num(a) - num(b)).slice(0, MAX_PAGES)
    .map((k, i) => ({ page_no: i + 1, text: clip(runs(files[k], "a:t", "a:p")) }));
}

function docx(files: Record<string, string>): FilePage[] {
  const xml = files["word/document.xml"] ?? "";
  // a hard page break starts a new page; otherwise long documents are cut into chunks
  const parts = xml.split(/<w:br\b[^>]*w:type="page"[^>]*\/>|<w:lastRenderedPageBreak\/>/);
  const pages: string[] = [];
  let cur = "";
  for (const p of parts) {
    const t = runs(p, "w:t", "w:p");
    if (cur && cur.length + t.length > PAGE_CHARS / 2) { pages.push(cur); cur = ""; }
    cur = cur ? `${cur}\n${t}` : t;
  }
  if (cur) pages.push(cur);
  return pages.flatMap((p) => chunk(p).map((c) => c.text)).slice(0, MAX_PAGES).map((text, i) => ({ page_no: i + 1, text }));
}

function xlsx(files: Record<string, string>): FilePage[] {
  const shared = [...(files["xl/sharedStrings.xml"] ?? "").matchAll(/<si>([\s\S]*?)<\/si>/g)]
    .map((m) => [...m[1].matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)].map((t) => unxml(t[1])).join(""));
  // sheet names in workbook order, mapped to their files through the relationships
  const rels = new Map([...(files["xl/_rels/workbook.xml.rels"] ?? "").matchAll(/<Relationship\b[^>]*>/g)].map((m) => {
    const id = /Id="([^"]+)"/.exec(m[0])?.[1] ?? "";
    const target = (/Target="([^"]+)"/.exec(m[0])?.[1] ?? "").replace(/^\/?xl\//, "");
    return [id, `xl/${target}`];
  }));
  const order = [...(files["xl/workbook.xml"] ?? "").matchAll(/<sheet\b[^>]*>/g)].map((m) => ({
    name: unxml(/name="([^"]*)"/.exec(m[0])?.[1] ?? "Sheet"),
    file: rels.get(/r:id="([^"]+)"/.exec(m[0])?.[1] ?? "") ?? "",
    hidden: /state="(hidden|veryHidden)"/.test(m[0]),
  })).filter((s) => !s.hidden && files[s.file]);
  const list = order.length ? order : Object.keys(files).filter((k) => k.startsWith("xl/worksheets/")).sort((a, b) => num(a) - num(b)).map((f, i) => ({ name: `Sheet ${i + 1}`, file: f, hidden: false }));
  const pages: FilePage[] = [];
  for (const s of list.slice(0, 30)) {
    if (pages.length >= MAX_PAGES) break;
    const rows: string[] = [];
    for (const r of files[s.file].matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      if (rows.length >= MAX_ROWS) break;
      const cells: string[] = [];
      for (const c of r[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const attrs = c[1];
        const col = colIndex(/r="([A-Z]+)\d+"/.exec(attrs)?.[1]);
        if (col >= MAX_COLS) continue;
        const type = /t="([^"]+)"/.exec(attrs)?.[1];
        const inner = c[2] ?? "";
        const v = /<v>([^<]*)<\/v>/.exec(inner)?.[1];
        let text = "";
        if (type === "s") text = shared[Number(v)] ?? "";
        else if (type === "inlineStr") text = [...inner.matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)].map((t) => unxml(t[1])).join("");
        else if (type === "b") text = v === "1" ? "TRUE" : "FALSE";
        else if (v !== undefined) text = unxml(v);
        while (cells.length < col) cells.push("");
        cells[col] = tidyNumber(text.trim());
      }
      if (cells.some((x) => x)) rows.push(cells.join(" | ").replace(/( \| )+$/, ""));
    }
    if (rows.length) pages.push(...sheetPages(s.name, rows, pages.length));
  }
  return pages;
}

function colIndex(letters: string | undefined): number {
  if (!letters) return 0;
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** Spreadsheets store 0.30000000000000004 and 1234567.8899999999: show what the founder typed. */
function tidyNumber(s: string): string {
  if (!/^-?\d+\.\d{4,}(E[+-]?\d+)?$/i.test(s)) return s;
  const n = Number(s);
  if (!Number.isFinite(n)) return s;
  // a model's 387695.53372 is "387695.53"; a ratio 0.570921620272 is "0.5709"
  return String(Math.abs(n) >= 1 ? Math.round(n * 100) / 100 : Number(n.toPrecision(4)));
}

// ── plain text ──────────────────────────────────────────────────────────────
function decode(b: Uint8Array): string {
  return new TextDecoder("utf-8", { fatal: false }).decode(b).replace(/^﻿/, "").replace(/\u0000/g, "");
}

function clip(s: string): string { return s.length > PAGE_CHARS ? s.slice(0, PAGE_CHARS) : s; }

/** Long text as pages of about PAGE_CHARS, cut at paragraph or line ends. */
function chunk(s: string): FilePage[] {
  const text = s.replace(/\r\n?/g, "\n").trim();
  const out: string[] = [];
  let rest = text;
  while (rest.length > PAGE_CHARS && out.length < MAX_PAGES) {
    let cut = rest.lastIndexOf("\n\n", PAGE_CHARS);
    if (cut < PAGE_CHARS / 2) cut = rest.lastIndexOf("\n", PAGE_CHARS);
    if (cut < PAGE_CHARS / 2) cut = rest.lastIndexOf(" ", PAGE_CHARS);
    if (cut < PAGE_CHARS / 2) cut = PAGE_CHARS;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest && out.length < MAX_PAGES) out.push(rest);
  return out.map((text, i) => ({ page_no: i + 1, text }));
}

/** CSV rows (quoted fields, commas or semicolons). */
export function csvRows(s: string): string[][] {
  const first = s.split("\n", 1)[0] ?? "";
  const sep = (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      if (ch === '"' && s[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) { row.push(cell.trim()); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      row.push(cell.trim()); cell = "";
      if (row.some((x) => x)) rows.push(row);
      row = [];
      if (rows.length > MAX_ROWS) break;
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell.trim()); if (row.some((x) => x)) rows.push(row); }
  return rows;
}
