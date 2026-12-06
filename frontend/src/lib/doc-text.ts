// ── Document text, read in the browser ───────────────────────────────────────
// Term sheets arrive as PDF, Word (.docx) or plain text. We read the text here so the
// file never leaves the founder's device; only the text goes to the deal-room function.
import { loadPdfJs } from "@/lib/vault-processing";
import { supabase } from "@/lib/supabase";
import { listPages, type VaultDoc } from "@/lib/vault-api";

export class DocTextError extends Error {}

export async function pdfText(file: Blob): Promise<string> {
  const lib = await loadPdfJs();
  const pdf = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const parts: string[] = [];
  for (let n = 1; n <= Math.min(pdf.numPages, 60); n++) {
    const page = await pdf.getPage(n);
    const tc = await page.getTextContent();
    parts.push(tc.items.map((it) => ("str" in it ? it.str : "")).join(" "));
    page.cleanup();
  }
  return tidy(parts.join("\n\n"));
}

/** Text of word/document.xml inside a .docx (a zip), without a zip library. */
export async function docxText(file: Blob): Promise<string> {
  const buf = new Uint8Array(await file.arrayBuffer());
  const xml = await unzipEntry(buf, "word/document.xml");
  if (xml === null) throw new DocTextError("That doesn't look like a Word (.docx) file.");
  return xmlToText(xml);
}

/** Word XML → text: paragraphs become new lines, tabs and breaks are kept. */
export function xmlToText(xml: string): string {
  const s = xml
    .replace(/<w:tab\/>/g, "\t")
    .replace(/<w:br[^>]*\/>/g, "\n")
    .replace(/<\/w:p>/g, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
  return tidy(s);
}

export function tidy(s: string): string {
  return s.replace(/[ \t\u00a0]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

async function unzipEntry(buf: Uint8Array, name: string): Promise<string | null> {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  // End of central directory: last 22+ bytes, signature 0x06054b50.
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) return null;
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  for (let k = 0; k < count && p + 46 <= buf.length; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) return null;
    const method = dv.getUint16(p + 10, true);
    const size = dv.getUint32(p + 20, true);
    const nLen = dv.getUint16(p + 28, true), xLen = dv.getUint16(p + 30, true), cLen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const entry = dec.decode(buf.subarray(p + 46, p + 46 + nLen));
    if (entry === name) {
      const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
      const data = buf.slice(start, start + size); // a copy, backed by a plain ArrayBuffer
      if (method === 0) return dec.decode(data);
      if (method !== 8 || typeof DecompressionStream === "undefined") throw new DocTextError("This browser can't open Word files — paste the text instead.");
      const stream = new Response(data).body!.pipeThrough(new DecompressionStream("deflate-raw"));
      return await new Response(stream).text();
    }
    p += 46 + nLen + xLen + cLen;
  }
  return null;
}

/** Any supported file → text. */
export async function fileText(file: File): Promise<string> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".pdf") || file.type === "application/pdf") return pdfText(file);
  if (name.endsWith(".docx")) return docxText(file);
  if (name.endsWith(".doc")) throw new DocTextError("Old .doc files can't be read here. Save it as .docx or PDF, or paste the text.");
  if (name.endsWith(".txt") || name.endsWith(".md") || file.type.startsWith("text/")) return tidy(await file.text());
  throw new DocTextError("Upload a PDF, a Word (.docx) file or a text file — or paste the text.");
}

/** A Vault document's text: page text for PDFs, otherwise the file itself. */
export async function vaultDocText(doc: VaultDoc): Promise<string> {
  if (doc.kind === "pdf" && doc.render_status === "ready") {
    const pages = await listPages(doc);
    const text = tidy(pages.map((p) => p.text).join("\n\n"));
    if (text.length > 120) return text;
  }
  if (doc.external_url) throw new DocTextError("That Vault item is a link, not a file.");
  const { data, error } = await supabase.storage.from("vault").download(doc.storage_path);
  if (error || !data) throw new DocTextError("Couldn't open that file from your Vault.");
  return fileText(new File([data], doc.filename));
}
