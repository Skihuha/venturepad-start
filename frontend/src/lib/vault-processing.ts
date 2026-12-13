// ── Vault document processing, done in the founder's browser ────────────────
// Why in the browser: our stack has no document-conversion server (no LibreOffice,
// no worker with a GPU/CPU budget), and the founder's device already has the file.
// At upload we:
//   • PDF   → render every page to an image (large for desktop, small for slow
//             connections) + extract its text (search, AI answers, audits)
//   • XLSX/CSV → a read-only grid (JSON) investors can view without the raw file
//   • images / video / text → shown natively, nothing to do
//   • PPTX / DOCX / Keynote → can't be drawn in a browser: the render service converts
//             them when it's switched on (vault-api decides); otherwise "unsupported"
// While a render runs, closing the tab asks for confirmation; a render abandoned anyway
// shows as stale after 10 minutes with "Prepare again".
// Investors then see page images, never the original file, unless downloads are on.
import { supabase } from "@/lib/supabase";

export type DocKind = "pdf" | "slides" | "doc" | "sheet" | "image" | "video" | "text" | "link" | "file";

const EXT_KIND: Record<string, DocKind> = {
  pdf: "pdf", pptx: "slides", ppt: "slides", odp: "slides", key: "slides",
  docx: "doc", doc: "doc", odt: "doc",
  xlsx: "sheet", xls: "sheet", ods: "sheet", csv: "sheet",
  png: "image", jpg: "image", jpeg: "image", webp: "image", gif: "image",
  mp4: "video", webm: "video", mov: "video",
  txt: "text", md: "text",
};
export function kindFor(filename: string): DocKind {
  return EXT_KIND[(filename.split(".").pop() || "").toLowerCase()] ?? "file";
}

export const MAX_RENDER_PAGES = 150;
// Full-size pages are drawn 2400 px wide (sharp on a 4K or Retina laptop and when zoomed on a
// phone), capped in area so a very tall page still fits in a phone's canvas memory.
const LG_WIDTH = 2400;
const LG_MAX_PIXELS = 12_000_000;
const LG_QUALITY = 0.92;
const SM_WIDTH = 640;
const LOW_TEXT = 20; // characters: fewer means a scanned page (no text layer)
const MAX_SHEETS = 10;
const MAX_ROWS = 2000;
const MAX_COLS = 60;

export const renderPrefix = (userId: string, fileId: string, version: number) =>
  `${userId}/renders/${fileId}/v${version}`;
export const pageImagePath = (userId: string, fileId: string, version: number, page: number, size: "lg" | "sm") =>
  `${renderPrefix(userId, fileId, version)}/p${page}-${size}`;
export const sheetDataPath = (userId: string, fileId: string, version: number) =>
  `${renderPrefix(userId, fileId, version)}/sheet.json`;
export const voicePath = (userId: string, fileId: string, version: number, page: number) =>
  `${userId}/voice/${fileId}/v${version}/p${page}`;

export interface VaultFileRow {
  id: string;
  user_id: string;
  filename: string;
  version: number;
  kind: DocKind;
  page_count?: number;
}

export interface ProcessResult { status: "ready" | "unsupported" | "failed"; pages: number; message?: string; lowText?: number }

// ── "Don't close this tab yet" while pages are being prepared here ─────────────
let activeRenders = 0;
const beforeUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
function renderStarted() { if (activeRenders++ === 0) window.addEventListener("beforeunload", beforeUnload); }
function renderEnded() { if (--activeRenders <= 0) { activeRenders = 0; window.removeEventListener("beforeunload", beforeUnload); } }

export async function sha256Hex(file: Blob): Promise<string | null> {
  if (file.size > 50 * 1024 * 1024) return null; // not worth holding a big video in memory twice
  const d = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

// ── PDF ──────────────────────────────────────────────────────────────────────
// pdf.js 4.x could not draw function-based gradients (ShadingType 1, used by
// Chrome's "Save as PDF") and painted them hot pink. 6.x draws them (5.6–6.2 had a script-execution flaw); the legacy
// build carries the polyfills older phone browsers need.
/** Stored on vault_files.render_engine; files drawn by anything older are redrawn. */
export const RENDER_ENGINE = "pdfjs-6.5.438-hd";
let pdfjsPromise: Promise<typeof import("pdfjs-dist")> | null = null;
export function loadPdfJs() {
  if (!pdfjsPromise) {
    pdfjsPromise = Promise.all([
      import("pdfjs-dist/legacy/build/pdf.mjs") as Promise<typeof import("pdfjs-dist")>,
      import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url"),
    ]).then(([lib, worker]) => {
      lib.GlobalWorkerOptions.workerSrc = worker.default;
      return lib;
    });
  }
  return pdfjsPromise;
}

// WebP where the browser can encode it (Chrome, Edge, Firefox, Android); JPEG otherwise (older Safari).
function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b && b.type === "image/webp") return resolve(b);
      canvas.toBlob((j) => (j ? resolve(j) : reject(new Error("Couldn't encode page image"))), "image/jpeg", 0.85);
    }, "image/webp", quality);
  });
}

function downscale(src: HTMLCanvasElement, width: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = Math.round(src.height * (width / src.width));
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

async function upload(path: string, blob: Blob) {
  const { error } = await supabase.storage.from("vault").upload(path, blob, { contentType: blob.type, upsert: true, cacheControl: "300" });
  if (error) throw new Error(error.message);
}

async function processPdf(file: Blob, row: VaultFileRow, onProgress?: (done: number, total: number) => void,
  redraw = false): Promise<ProcessResult> {
  const pdfjs = await loadPdfJs();
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const doc = await task.promise;
  const total = Math.min(doc.numPages, MAX_RENDER_PAGES);
  const pageRows: Array<Record<string, unknown>> = [];
  try {
    for (let n = 1; n <= total; n++) {
      const page = await doc.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const fit = LG_WIDTH / base.width;
      const viewport = page.getViewport({ scale: Math.min(fit, Math.sqrt(LG_MAX_PIXELS / (base.width * base.height))) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      const [lg, sm] = await Promise.all([canvasToBlob(canvas, LG_QUALITY), canvasToBlob(downscale(canvas, SM_WIDTH), 0.75)]);
      await Promise.all([
        upload(pageImagePath(row.user_id, row.id, row.version, n, "lg"), lg),
        upload(pageImagePath(row.user_id, row.id, row.version, n, "sm"), sm),
      ]);
      const tc = redraw ? { items: [] } : await page.getTextContent();
      const text = tc.items.map((it) => ("str" in it ? it.str : "")).join(" ").replace(/\s+/g, " ").trim().slice(0, 20000);
      // A redraw keeps each page's text (it may come from reading a scan); only the size is refreshed.
      pageRows.push({ file_id: row.id, version: row.version, page_no: n, width: canvas.width, height: canvas.height, ...(redraw ? {} : { text }) });
      page.cleanup();
      canvas.width = canvas.height = 0; // release memory on phones
      onProgress?.(n, total);
    }
  } finally {
    await task.destroy(); // pdf.js 6: the loading task frees the document and worker
  }
  if (redraw && total !== row.page_count) throw new Error("page count changed");
  for (let i = 0; i < pageRows.length; i += 25) {
    const { error } = await supabase.from("vault_file_pages" as never).upsert(pageRows.slice(i, i + 25) as never);
    if (error) throw new Error(error.message);
  }
  return {
    status: "ready",
    pages: total,
    lowText: pageRows.filter((r) => String(r.text).length < LOW_TEXT).length,
    message: doc.numPages > MAX_RENDER_PAGES ? `Only the first ${MAX_RENDER_PAGES} pages are shown to investors.` : undefined,
  };
}

// ── Sheets ───────────────────────────────────────────────────────────────────
type Cell = string | number | boolean | null;
export interface SheetData { sheets: Array<{ name: string; rows: Cell[][]; truncated: boolean }> }

function normaliseCell(v: unknown): Cell {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "number" || typeof v === "boolean") return v;
  const s = String(v);
  const n = s.replace(/,/g, "");
  return /^-?\d+(\.\d+)?$/.test(n) && n.length < 16 ? Number(n) : s;
}

export function parseCsv(text: string): Cell[][] {
  const rows: Cell[][] = [];
  let row: string[] = [];
  let cur = "";
  let inQ = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQ) {
      if (ch === '"' && text[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') inQ = false;
      else cur += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === ",") { row.push(cur); cur = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cur); cur = "";
      rows.push(row.map(normaliseCell));
      row = [];
      if (rows.length > MAX_ROWS) break;
    } else cur += ch;
  }
  if (cur || row.length) { row.push(cur); rows.push(row.map(normaliseCell)); }
  return rows;
}

async function readSheets(file: File): Promise<SheetData> {
  const ext = (file.name.split(".").pop() || "").toLowerCase();
  if (ext === "csv") {
    const rows = parseCsv(await file.text());
    return { sheets: [{ name: file.name.replace(/\.csv$/i, ""), rows: rows.slice(0, MAX_ROWS).map((r) => r.slice(0, MAX_COLS)), truncated: rows.length > MAX_ROWS }] };
  }
  if (ext !== "xlsx") throw new Error("unsupported");
  const { default: readXlsxFile, readSheetNames } = await import("read-excel-file");
  const names = (await readSheetNames(file)).slice(0, MAX_SHEETS);
  const sheets: SheetData["sheets"] = [];
  for (const name of names) {
    const raw = await readXlsxFile(file, { sheet: name });
    sheets.push({
      name,
      rows: raw.slice(0, MAX_ROWS).map((r) => r.slice(0, MAX_COLS).map(normaliseCell)),
      truncated: raw.length > MAX_ROWS,
    });
  }
  return { sheets };
}

async function processSheet(file: File, row: VaultFileRow): Promise<ProcessResult> {
  let data: SheetData;
  try {
    data = await readSheets(file);
  } catch (e) {
    if ((e as Error).message === "unsupported") {
      return { status: "unsupported", pages: 0, message: "Save it as .xlsx or .csv so investors can view it in the browser." };
    }
    throw e;
  }
  const blob = new Blob([JSON.stringify(data)], { type: "application/json" });
  await upload(sheetDataPath(row.user_id, row.id, row.version), blob);
  // Each sheet's text (first rows) is indexed like a page, for search and AI answers.
  const pages = data.sheets.map((s, i) => ({
    file_id: row.id, version: row.version, page_no: i + 1,
    text: `${s.name}\n${s.rows.slice(0, 300).map((r) => r.filter((c) => c !== null).join(" | ")).join("\n")}`.slice(0, 20000),
  }));
  if (pages.length) {
    const { error } = await supabase.from("vault_file_pages" as never).upsert(pages as never);
    if (error) throw new Error(error.message);
  }
  await supabase.from("vault_files" as never)
    .update({ sheet_meta: data.sheets.map((s) => ({ name: s.name, rows: s.rows.length, cols: s.rows[0]?.length ?? 0, truncated: s.truncated })) } as never)
    .eq("id", row.id);
  return { status: "ready", pages: data.sheets.length };
}

// ── Entry point ──────────────────────────────────────────────────────────────
export async function processVaultFile(file: File, row: VaultFileRow,
  onProgress?: (done: number, total: number) => void): Promise<ProcessResult> {
  const setStatus = (patch: Record<string, unknown>) =>
    supabase.from("vault_files" as never).update(patch as never).eq("id", row.id);

  let result: ProcessResult;
  if (row.kind === "image" || row.kind === "video" || row.kind === "text") {
    result = { status: "ready", pages: row.kind === "image" ? 1 : 0 };
  } else if (row.kind === "slides" || row.kind === "doc") {
    result = {
      status: "unsupported", pages: 0,
      message: "Investors can't preview PowerPoint or Word files in the browser. Also upload a PDF export (File → Export → PDF) for page-by-page viewing and analytics.",
    };
  } else if (row.kind === "pdf" || row.kind === "sheet") {
    await setStatus({ render_status: "processing", render_error: null, render_started_at: new Date().toISOString() });
    renderStarted();
    try {
      result = row.kind === "pdf" ? await processPdf(file, row, onProgress) : await processSheet(file, row);
    } catch (e) {
      result = { status: "failed", pages: 0, message: `We couldn't prepare this file for investors: ${(e as Error).message}` };
    } finally {
      renderEnded();
    }
  } else {
    result = { status: "unsupported", pages: 0 };
  }
  await setStatus({ render_status: result.status, render_error: result.message ?? null, page_count: result.pages,
    ...(row.kind === "pdf" ? { low_text_pages: result.lowText ?? 0, ocr_status: "none",
      render_engine: result.status === "ready" ? RENDER_ENGINE : null } : {}) });
  return result;
}

/**
 * Draw a ready PDF's page images again with the current renderer, in place.
 * The document stays "ready" throughout, so investors keep seeing it; page
 * text, page count and reading status are left alone. On failure nothing
 * else changes and the next visit tries again.
 */
export async function redrawVaultPdf(file: File, row: VaultFileRow): Promise<boolean> {
  renderStarted();
  try {
    await processPdf(file, row, undefined, true);
  } catch {
    return false;
  } finally {
    renderEnded();
  }
  const { error } = await supabase.from("vault_files" as never).update({ render_engine: RENDER_ENGINE } as never).eq("id", row.id);
  return !error;
}

/** Remove everything stored for a document: original, every version, page images, sheet data, voice notes. */
export async function deleteVaultObjects(userId: string, fileId: string, paths: string[], maxVersion: number) {
  const all = [...paths];
  for (let v = 1; v <= maxVersion; v++) {
    for (const prefix of [renderPrefix(userId, fileId, v), `${userId}/voice/${fileId}/v${v}`]) {
      const { data } = await supabase.storage.from("vault").list(prefix, { limit: 1000 });
      for (const o of data ?? []) all.push(`${prefix}/${o.name}`);
    }
  }
  for (let i = 0; i < all.length; i += 100) {
    await supabase.storage.from("vault").remove(all.slice(i, i + 100));
  }
}
