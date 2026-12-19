// ── Deck Doctor client ───────────────────────────────────────────────────────
// Reads the deck in the browser: a PDF (text per slide, its text blocks for the rewrite
// sheet, page shape, small thumbnails into the founder's private vault folder) or a
// PowerPoint file (text per slide from its XML; the file itself is kept in the founder's
// vault folder so Deck Rewrite can give it back rewritten). Then asks the deck-doctor
// Edge Function for the review. The structure rules and cleaning live in one file shared with the function
// (supabase/functions/_shared/deck-core.ts).
import { supabase } from "@/lib/supabase";
import { functionRegionHeaders } from "@/lib/backend-config";
import { loadPdfJs } from "@/lib/vault-processing";
import { pptxParts, PPTX_MAX_BYTES } from "@/lib/pptx-zip";
import { readDeck as readPptxModel, PptxError } from "../../../supabase/functions/_shared/pptx-model.ts";
import { pdfBlocks, type PdfBlock, type PdfItem } from "../../../supabase/functions/_shared/deck-rewrite-core.ts";
import type { DeckLevel, FormatCheck, MapRow, SlideCard, Stage } from "../../../supabase/functions/_shared/deck-core";

export * from "../../../supabase/functions/_shared/deck-core";

export const MAX_PAGES = 60;
const THUMB_WIDTH = 480;

export interface ReadSlide { n: number; text: string; words: number; portrait: boolean; thumb: string | null; blocks?: PdfBlock[]; pw?: number; ph?: number }
/** What Deck Doctor read, and where the founder's own file is kept (PowerPoint only). */
export interface ReadResult { slides: ReadSlide[]; source_kind: "pdf" | "pptx"; source_path: string | null }
export const isPptx = (f: File) => /\.pptx$/i.test(f.name) || f.type === "application/vnd.openxmlformats-officedocument.presentationml.presentation";
export interface DeckResult {
  id: string | null;
  status: "done" | "not_a_deck";
  version?: number;
  created_at?: string;
  charged: number;
  stage?: Stage;
  format: FormatCheck;
  cards?: SlideCard[];
  map?: { rows: MapRow[]; crammed: number[] };
  deck?: DeckLevel;
  ask?: { deck_text: string; vault_usd: number | null; deal: { amount: number; currency: string; instrument: string } | null };
  health?: number;
  required?: string[];
  previous_health?: number | null;
  /** The server matched this upload to an earlier review of the same deck. */
  matched_previous?: boolean;
  compare?: Array<{ job: string; label: string; before: string; after: string; better: boolean | null }> | null;
}
export interface DeckReviewRow {
  id: string; title: string; file_name: string | null; stage: Stage; version: number; parent_id: string | null;
  source_kind?: "pdf" | "pptx" | "gslides"; source_path?: string | null;
  page_count: number; slides: ReadSlide[]; result: DeckResult | null; health: number | null; status: string; created_at: string;
}

export type DeckErrorCode = "auth_required" | "insufficient_credits" | "rate_limited" | "unavailable" | "bad_file";
export class DeckError extends Error { constructor(message: string, public code: DeckErrorCode) { super(message); } }

/** A PDF or a PowerPoint file, read for review. */
export async function readAnyDeck(file: File, userId: string | null, onProgress?: (done: number, total: number) => void): Promise<ReadResult> {
  if (isPptx(file)) return readPptx(file, userId, onProgress);
  return { slides: await readDeck(file, userId, onProgress), source_kind: "pdf", source_path: null };
}

/** A .pptx: text per slide from the file itself; the file is kept for the rewrite. */
export async function readPptx(file: File, userId: string | null, onProgress?: (done: number, total: number) => void): Promise<ReadResult> {
  if (file.size > PPTX_MAX_BYTES) throw new DeckError("That file is over 60 MB. Save it with smaller pictures and try again.", "bad_file");
  let model;
  try {
    model = readPptxModel(pptxParts(new Uint8Array(await file.arrayBuffer())));
  } catch (e) {
    throw new DeckError(e instanceof PptxError ? e.message : "We couldn't open that PowerPoint file. Save it again as .pptx.", "bad_file");
  }
  const portrait = model.slideH > model.slideW * 1.05;
  const slides: ReadSlide[] = model.slides.slice(0, MAX_PAGES).map((s) => {
    const text = s.text.replace(/\s+/g, " ").trim().slice(0, 4000);
    return { n: s.n, text, words: text ? text.split(" ").length : 0, portrait, thumb: null };
  });
  onProgress?.(slides.length, slides.length);
  let source_path: string | null = null;
  if (userId) {
    const path = `${userId}/deck-reviews/${crypto.randomUUID()}/source.pptx`;
    const { error } = await supabase.storage.from("vault").upload(path, file, { contentType: "application/vnd.openxmlformats-officedocument.presentationml.presentation", upsert: true });
    if (!error) source_path = path;
  }
  return { slides, source_kind: "pptx", source_path };
}

/** Text, shape and a thumbnail for every page. Thumbnails that fail to upload are simply skipped. */
export async function readDeck(file: File, userId: string | null, onProgress?: (done: number, total: number) => void): Promise<ReadSlide[]> {
  if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf") {
    throw new DeckError("Upload a PDF or a PowerPoint (.pptx). From Keynote, Canva or Google Slides use File → Download → PowerPoint or PDF.", "bad_file");
  }
  if (file.size > 40 * 1024 * 1024) throw new DeckError("That PDF is over 40 MB. Export it again with smaller images.", "bad_file");
  const pdfjs = await loadPdfJs();
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  let doc;
  try {
    doc = await task.promise;
  } catch {
    void task.destroy();
    throw new DeckError("We couldn't open that PDF. If it has a password, remove it and export again.", "bad_file");
  }
  const folder = `${userId}/deck-reviews/${crypto.randomUUID()}`;
  const total = Math.min(doc.numPages, MAX_PAGES);
  const out: ReadSlide[] = [];
  try {
    for (let n = 1; n <= total; n++) {
      const page = await doc.getPage(n);
      const vp1 = page.getViewport({ scale: 1 });
      const tc = await page.getTextContent();
      const text = tc.items.map((it) => ("str" in it ? it.str : "")).join(" ").replace(/\s+/g, " ").trim().slice(0, 4000);
      let thumb: string | null = null;
      if (userId) {
        try {
          const viewport = page.getViewport({ scale: THUMB_WIDTH / vp1.width });
          const canvas = document.createElement("canvas");
          canvas.width = Math.round(viewport.width);
          canvas.height = Math.round(viewport.height);
          const ctx = canvas.getContext("2d")!;
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvasContext: ctx, viewport }).promise;
          const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.78));
          canvas.width = canvas.height = 0;
          if (blob) {
            const path = `${folder}/p${n}.jpg`;
            const { error } = await supabase.storage.from("vault").upload(path, blob, { contentType: "image/jpeg", upsert: true });
            if (!error) thumb = path;
          }
        } catch { /* thumbnail is a nice-to-have */ }
      }
      // text blocks with their position and size, for the rewrite sheet (PDF points, y from the top)
      const items: PdfItem[] = [];
      for (const it of tc.items) {
        if (!("str" in it) || !it.str) continue;
        const t = it.transform as number[];
        const size = Math.hypot(t[2], t[3]) || it.height || 0;
        items.push({ str: it.str, x: t[4], y: vp1.height - t[5] - size, w: it.width, size, bold: /bold|black|heavy/i.test(String(tc.styles?.[it.fontName]?.fontFamily ?? "")) });
      }
      const blocks = pdfBlocks(items).slice(0, 30);
      out.push({ n, text, words: text ? text.split(" ").length : 0, portrait: vp1.height > vp1.width * 1.05, thumb, blocks, pw: Math.round(vp1.width), ph: Math.round(vp1.height) });
      page.cleanup();
      onProgress?.(n, total);
    }
  } finally {
    await task.destroy(); // pdf.js 6: the loading task frees the document and worker
  }
  // A 45-page business plan should still be recognised as one, even past MAX_PAGES.
  for (let n = total + 1; n <= Math.min(doc.numPages, 41); n++) out.push({ n, text: "", words: 0, portrait: false, thumb: null });
  return out;
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("deck-doctor", { headers: functionRegionHeaders(), body });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    let detail = "", code = "";
    try { const b = ctx ? await ctx.clone().json() : null; detail = b?.error || ""; code = b?.code || ""; } catch { /* not JSON */ }
    const status = ctx?.status ?? 0;
    const c: DeckErrorCode = (["auth_required", "insufficient_credits", "rate_limited"] as string[]).includes(code) ? code as DeckErrorCode
      : status === 401 ? "auth_required" : status === 402 ? "insufficient_credits" : "unavailable";
    throw new DeckError(detail || "Couldn't reach Deck Doctor. Try again in a moment.", c);
  }
  return data as T;
}

export const deckDoctor = {
  review: (o: { title: string; file_name: string; stage: Stage; slides: ReadSlide[]; parent_id?: string | null; source_kind?: "pdf" | "pptx" | "gslides"; source_path?: string | null }) =>
    call<DeckResult>({ action: "review", ...o }),
  async list(): Promise<DeckReviewRow[]> {
    const { data, error } = await supabase.from("deck_reviews" as never).select("id, title, file_name, stage, version, parent_id, page_count, health, status, created_at, source_kind, source_path")
      .order("created_at", { ascending: false }).limit(30);
    if (error) throw new DeckError(error.message, "unavailable");
    return (data ?? []) as unknown as DeckReviewRow[];
  },
  async get(id: string): Promise<DeckReviewRow | null> {
    const { data, error } = await supabase.from("deck_reviews" as never).select("*").eq("id", id).maybeSingle();
    if (error) throw new DeckError(error.message, "unavailable");
    return data as unknown as DeckReviewRow | null;
  },
  async remove(row: Pick<DeckReviewRow, "id" | "slides"> & { source_path?: string | null }) {
    const paths = [...(row.slides ?? []).map((s) => s.thumb), row.source_path?.includes("/deck-reviews/") ? row.source_path : null].filter((p): p is string => !!p);
    if (paths.length) await supabase.storage.from("vault").remove(paths);
    await supabase.from("deck_reviews" as never).delete().eq("id", row.id);
  },
  async thumbs(slides: ReadSlide[]): Promise<Record<number, string>> {
    const paths = slides.map((s) => s.thumb).filter((p): p is string => !!p);
    if (!paths.length) return {};
    const { data } = await supabase.storage.from("vault").createSignedUrls(paths, 3600);
    const byPath = new Map((data ?? []).filter((d) => d.signedUrl).map((d) => [d.path, d.signedUrl]));
    return Object.fromEntries(slides.filter((s) => s.thumb && byPath.has(s.thumb)).map((s) => [s.n, byPath.get(s.thumb!)!]));
  },
};
