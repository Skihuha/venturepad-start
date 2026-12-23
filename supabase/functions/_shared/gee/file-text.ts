// ── MyGee: the text inside a file the founder uploads from the extension ──────
// PDF pages (unpdf), PowerPoint slides, Word documents and Excel sheets (their XML,
// read straight from the zip with fflate), CSV and plain text. Only text is taken:
// nothing is run, no macros, no external links. Zip entries are size-checked before
// they are inflated, so a tiny "zip bomb" can't fill the function's memory.

import { unzipSync } from "npm:fflate@0.8.4";

export interface FilePage { page_no: number; text: string }
export interface FileText { kind: "pdf" | "slides" | "doc" | "sheet" | "text"; pages: FilePage[]; note?: string }

/** Types MyGee takes from the extension: what a founder's deck, model or cap table comes as. */
export const UPLOAD_TYPES: Record<string, { mime: string; kind: FileText["kind"] }> = {
  pdf: { mime: "application/pdf", kind: "pdf" },
  pptx: { mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation", kind: "slides" },
  docx: { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", kind: "doc" },
  xlsx: { mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", kind: "sheet" },
  csv: { mime: "text/csv", kind: "sheet" },
  txt: { mime: "text/plain", kind: "text" },
  md: { mime: "text/markdown", kind: "text" },
};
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
  if (!t) throw new FileTextError("unsupported");
  if (ext === "pdf") return pdfText(bytes);
  if (ext === "csv") return { kind: "sheet", pages: [{ page_no: 1, text: clip(csvRows(decode(bytes)).slice(0, MAX_ROWS).map((r) => r.slice(0, MAX_COLS).join(" | ")).join("\n")) }] };
  if (ext === "txt" || ext === "md") return { kind: "text", pages: chunk(decode(bytes)) };
  const files = unzip(bytes, (name) =>
    ext === "pptx" ? /^ppt\/slides\/slide\d+\.xml$/.test(name)
    : ext === "docx" ? name === "word/document.xml"
    : name === "xl/workbook.xml" || name === "xl/_rels/workbook.xml.rels" || name === "xl/sharedStrings.xml" || /^xl\/worksheets\/sheet\d+\.xml$/.test(name));
  if (ext === "pptx") return { kind: "slides", pages: slides(files) };
  if (ext === "docx") return { kind: "doc", pages: docx(files) };
  return { kind: "sheet", pages: xlsx(files) };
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
  const note = totalPages > MAX_PAGES ? `MyGee read the first ${MAX_PAGES} of ${totalPages} pages.` : undefined;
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
  for (const s of list.slice(0, 20)) {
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
    if (rows.length) pages.push({ page_no: pages.length + 1, text: clip(`Sheet: ${s.name}\n${rows.join("\n")}`) });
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
  if (!/^-?\d+\.\d{6,}(E[+-]?\d+)?$/i.test(s)) return s;
  const n = Number(s);
  return Number.isFinite(n) ? String(Number(n.toPrecision(12))) : s;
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
