// ── .pptx zip in and out (Deno; the browser has the same in lib/pptx-zip.ts) ──
// Unzips only what the model reads as text; every other entry (pictures, charts, fonts,
// media) is carried through as the same bytes. Entries are size-checked before they are
// inflated, so a small "zip bomb" can't fill the function's memory.
import { unzipSync, zipSync, strFromU8, strToU8 } from "npm:fflate@0.8.4";
import { type PptxFiles, PptxError, wantedPart } from "./pptx-model.ts";

export const PPTX_MAX_BYTES = 60 * 1024 * 1024;
const ENTRY_MAX = 80 * 1024 * 1024;
const TOTAL_MAX = 300 * 1024 * 1024;

export interface Unzipped { raw: Record<string, Uint8Array>; files: PptxFiles }

export function unzipPptx(bytes: Uint8Array): Unzipped {
  if (bytes.length > PPTX_MAX_BYTES) throw new PptxError("That file is over 60 MB. Save it with smaller pictures and try again.", "damaged");
  let total = 0;
  let raw: Record<string, Uint8Array>;
  try {
    raw = unzipSync(bytes, {
      filter: (f) => {
        if (f.originalSize > ENTRY_MAX) throw new PptxError("Part of this file is too large to open.", "damaged");
        total += f.originalSize;
        if (total > TOTAL_MAX) throw new PptxError("This file is too large to open.", "damaged");
        return true;
      },
    });
  } catch (e) {
    if (e instanceof PptxError) throw e;
    throw new PptxError("This isn't a PowerPoint file we can open. Save it as .pptx and try again.", "not_pptx");
  }
  const files: PptxFiles = {};
  for (const [name, data] of Object.entries(raw)) if (wantedPart(name)) files[name] = strFromU8(data);
  return { raw, files };
}

/** The same package with the changed parts replaced (and new parts added). */
export function zipPptx(raw: Record<string, Uint8Array>, changed: PptxFiles): Uint8Array {
  const out: Record<string, Uint8Array> = {};
  // [Content_Types].xml first, as Office writes it
  const names = Object.keys(raw);
  const ordered = ["[Content_Types].xml", ...names.filter((n) => n !== "[Content_Types].xml")];
  for (const n of ordered) if (raw[n]) out[n] = changed[n] !== undefined ? strToU8(changed[n]) : raw[n];
  for (const [n, xml] of Object.entries(changed)) if (!raw[n]) out[n] = strToU8(xml);
  return zipSync(out, { level: 6 });
}
