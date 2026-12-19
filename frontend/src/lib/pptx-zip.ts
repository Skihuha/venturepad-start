// ── .pptx zip in the browser (the server has the same in _shared/pptx-zip.ts) ──
import { unzipSync, strFromU8 } from "fflate";
import { type PptxFiles, PptxError, wantedPart } from "../../../supabase/functions/_shared/pptx-model.ts";

export const PPTX_MAX_BYTES = 60 * 1024 * 1024;
const ENTRY_MAX = 80 * 1024 * 1024;

/** The XML parts the deck model reads (pictures and media are never inflated). */
export function pptxParts(bytes: Uint8Array): PptxFiles {
  let raw: Record<string, Uint8Array>;
  try {
    raw = unzipSync(bytes, {
      filter: (f) => {
        if (!wantedPart(f.name)) return false;
        if (f.originalSize > ENTRY_MAX) throw new PptxError("Part of this file is too large to open.", "damaged");
        return true;
      },
    });
  } catch (e) {
    if (e instanceof PptxError) throw e;
    throw new PptxError("This isn't a PowerPoint file we can open. Save it as .pptx and try again.", "not_pptx");
  }
  const files: PptxFiles = {};
  for (const [name, data] of Object.entries(raw)) files[name] = strFromU8(data);
  return files;
}
