// Small, real files for tests: a text PDF, and PowerPoint / Word / Excel files built
// from their XML parts. Used by file_text_test.ts and the Gee stack's e2e tests.

import { strToU8, zipSync } from "npm:fflate@0.8.4";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** A PDF with one page per entry; each line of an entry is a line of text. */
export function samplePdf(pages: string[]): Uint8Array {
  const objs: string[] = [];
  const kids = pages.map((_, i) => `${4 + i * 2} 0 R`).join(" ");
  objs[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objs[2] = `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`;
  objs[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";
  pages.forEach((text, i) => {
    const lines = text.split("\n").map((l) => `(${l.replace(/[\\()]/g, (c) => `\\${c}`)}) Tj T*`).join(" ");
    const stream = `BT /F1 12 Tf 14 TL 50 780 Td ${lines} ET`;
    objs[4 + i * 2] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`;
    objs[5 + i * 2] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  });
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (let n = 1; n < objs.length; n++) { offsets[n] = out.length; out += `${n} 0 obj\n${objs[n]}\nendobj\n`; }
  const xref = out.length;
  out += `xref\n0 ${objs.length}\n0000000000 65535 f \n${offsets.slice(1).map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return strToU8(out);
}

/** A PowerPoint file with one slide per entry (lines become paragraphs). */
export function samplePptx(slides: string[]): Uint8Array {
  const files: Record<string, Uint8Array> = { "[Content_Types].xml": strToU8("<Types/>") };
  slides.forEach((s, i) => {
    const paras = s.split("\n").map((l) => `<a:p><a:r><a:rPr lang="en-GB"/><a:t>${esc(l)}</a:t></a:r></a:p>`).join("");
    files[`ppt/slides/slide${i + 1}.xml`] = strToU8(`<p:sld xmlns:a="a" xmlns:p="p"><p:cSld><p:spTree><p:sp><p:txBody>${paras}</p:txBody></p:sp></p:spTree></p:cSld></p:sld>`);
  });
  return zipSync(files);
}

/** A Word file; "\f" in the text is a page break. */
export function sampleDocx(text: string): Uint8Array {
  const body = text.split("\f").map((page) => page.split("\n").map((l) => `<w:p><w:r><w:t xml:space="preserve">${esc(l)}</w:t></w:r></w:p>`).join(""))
    .join('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
  return zipSync({ "[Content_Types].xml": strToU8("<Types/>"), "word/document.xml": strToU8(`<w:document xmlns:w="w"><w:body>${body}</w:body></w:document>`) });
}

/** An Excel file: sheets of rows; strings go to the shared strings table, numbers stay numbers. */
export function sampleXlsx(sheets: Array<{ name: string; rows: Array<Array<string | number>>; hidden?: boolean }>): Uint8Array {
  const shared: string[] = [];
  const files: Record<string, Uint8Array> = { "[Content_Types].xml": strToU8("<Types/>") };
  const col = (i: number) => String.fromCharCode(65 + i);
  sheets.forEach((s, si) => {
    const rows = s.rows.map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => {
      const ref = `${col(ci)}${ri + 1}`;
      if (typeof v === "number") return `<c r="${ref}"><v>${v}</v></c>`;
      shared.push(v);
      return `<c r="${ref}" t="s"><v>${shared.length - 1}</v></c>`;
    }).join("")}</row>`).join("");
    files[`xl/worksheets/sheet${si + 1}.xml`] = strToU8(`<worksheet><sheetData>${rows}</sheetData></worksheet>`);
  });
  files["xl/workbook.xml"] = strToU8(`<workbook xmlns:r="r"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}"${s.hidden ? ' state="hidden"' : ""} r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`);
  files["xl/_rels/workbook.xml.rels"] = strToU8(`<Relationships>${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}</Relationships>`);
  files["xl/sharedStrings.xml"] = strToU8(`<sst>${shared.map((t) => `<si><t>${esc(t)}</t></si>`).join("")}</sst>`);
  return zipSync(files);
}

/** A stand-in JPEG that carries its "page text" for the test AI to read back ("OCRTEXT:…"). */
export function fakeScanJpeg(text: string): Uint8Array {
  const body = strToU8(`JFIF OCRTEXT:${text}\u0000`);
  const out = new Uint8Array(body.length + 4);
  out.set([0xff, 0xd8], 0); out.set(body, 2); out.set([0xff, 0xd9], body.length + 2);
  return out;
}

/** A scanned PDF: each page is one JPEG image, no text layer (how scanners save pages). */
export function sampleScanPdf(jpegs: Uint8Array[]): Uint8Array {
  const parts: Uint8Array[] = [];
  const enc = (s: string) => strToU8(s);
  let len = 0;
  const offsets: number[] = [];
  const push = (b: Uint8Array) => { parts.push(b); len += b.length; };
  const obj = (n: number, body: Uint8Array[]) => { offsets[n] = len; push(enc(`${n} 0 obj\n`)); body.forEach(push); push(enc("\nendobj\n")); };
  push(enc("%PDF-1.4\n"));
  const kids = jpegs.map((_, i) => `${3 + i * 3} 0 R`).join(" ");
  obj(1, [enc("<< /Type /Catalog /Pages 2 0 R >>")]);
  obj(2, [enc(`<< /Type /Pages /Kids [${kids}] /Count ${jpegs.length} >>`)]);
  jpegs.forEach((j, i) => {
    const page = 3 + i * 3, img = page + 1, content = page + 2;
    const draw = "q 595 0 0 842 0 0 cm /Im0 Do Q";
    obj(page, [enc(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im0 ${img} 0 R >> >> /Contents ${content} 0 R >>`)]);
    obj(img, [enc(`<< /Type /XObject /Subtype /Image /Width 1240 /Height 1754 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${j.length} >>\nstream\n`), j, enc("\nendstream")]);
    obj(content, [enc(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`)]);
  });
  const xref = len;
  const n = 3 + jpegs.length * 3;
  push(enc(`xref\n0 ${n}\n0000000000 65535 f \n${offsets.slice(1).map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${n} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`));
  const out = new Uint8Array(len);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
