import { assert, assertEquals } from "jsr:@std/assert@1";
import { cleanOcr, dataUrl, jpegsInPdf } from "./ocr.ts";
import { fileText } from "./file-text.ts";
import { fakeScanJpeg, sampleScanPdf } from "./sample-files.ts";

Deno.test("a scanned PDF: its page images are found in page order, and it has no text of its own", async () => {
  const pdf = sampleScanPdf([fakeScanJpeg("Letter of intent, page one"), fakeScanJpeg("Signed by Kilifi County")]);
  const jpegs = jpegsInPdf(pdf);
  assertEquals(jpegs.length, 2);
  assert(new TextDecoder().decode(jpegs[1]).includes("Signed by Kilifi County"));
  const text = await fileText(pdf, "LOI.pdf");
  assert(text.pages.every((p) => p.text.trim().length < 20), "no text layer: OCR is needed");
});

Deno.test("OCR text is tidied and the image is sent as a data URL", () => {
  assertEquals(cleanOcr("```\nKilifi   County\n\n\n\nLetter\n```"), "Kilifi County\n\nLetter");
  assert(dataUrl(new Uint8Array([0xff, 0xd8, 0xff]), "image/jpeg").startsWith("data:image/jpeg;base64,/9j/"));
});
