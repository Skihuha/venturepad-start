import { assert, assertEquals, assertRejects, assertStringIncludes } from "jsr:@std/assert@1";
import { strToU8, zipSync } from "npm:fflate@0.8.4";
import { csvRows, fileText, FileTextError, unxml } from "./file-text.ts";
import { sampleDocx, samplePdf, samplePptx, sampleXlsx } from "./sample-files.ts";

Deno.test("PDF: one page of text per page", async () => {
  const out = await fileText(samplePdf(["ThatcherX Roofing", "Revenue: KES 1.2M a month\n40 paying customers"]), "deck.pdf");
  assertEquals(out.kind, "pdf");
  assertEquals(out.pages.length, 2);
  assertStringIncludes(out.pages[0].text, "ThatcherX");
  assertStringIncludes(out.pages[1].text, "40 paying customers");
});

Deno.test("PDF: a damaged file is refused plainly", async () => {
  await assertRejects(() => fileText(strToU8("%PDF-1.4 nonsense"), "x.pdf"), FileTextError);
});

Deno.test("PowerPoint: slides in order, entities decoded", async () => {
  const slides = ["Problem", "Solution", "Market", "Team", "Ask", "Use", "Tr", "Model", "Comp", "Fin", "Thanks & contact <us>"];
  const out = await fileText(samplePptx(slides), "deck.pptx");
  assertEquals(out.kind, "slides");
  assertEquals(out.pages.map((p) => p.text), slides); // slide10 after slide9, not after slide1
});

Deno.test("Word: page breaks start pages", async () => {
  const out = await fileText(sampleDocx("Business plan\nWe sell roofing.\fFinancials\nRevenue 2026: $90,000"), "plan.docx");
  assertEquals(out.kind, "doc");
  assertStringIncludes(out.pages.map((p) => p.text).join("\n"), "Revenue 2026: $90,000");
});

Deno.test("Excel: visible sheets, strings and numbers, tidy decimals", async () => {
  const out = await fileText(sampleXlsx([
    { name: "P&L", rows: [["Year", "Revenue", "Margin"], [2026, 120000, 0.30000000000000004], [2027, 480000, 0.35]] },
    { name: "Workings", rows: [["secret"]], hidden: true },
    { name: "Unit economics", rows: [["CAC", 12], ["LTV", 140]] },
  ]), "model.xlsx");
  assertEquals(out.kind, "sheet");
  assertEquals(out.pages.length, 2);
  assertEquals(out.pages[0].text, "Sheet: P&L\nYear | Revenue | Margin\n2026 | 120000 | 0.3\n2027 | 480000 | 0.35");
  assertStringIncludes(out.pages[1].text, "LTV | 140");
  assert(!out.pages.some((p) => p.text.includes("secret")));
});

Deno.test("zip bomb: a huge inflated part is refused before inflating", async () => {
  const big = new Uint8Array(30 * 1024 * 1024); // compresses to almost nothing
  const z = zipSync({ "word/document.xml": big });
  assert(z.length < 200_000);
  await assertRejects(() => fileText(z, "x.docx"), FileTextError, "too_big");
});

Deno.test("CSV and text", async () => {
  assertEquals(csvRows('a,"b, c",d\n1,"say ""hi""",3\n'), [["a", "b, c", "d"], ["1", 'say "hi"', "3"]]);
  assertEquals(csvRows("x;y\n1;2"), [["x", "y"], ["1", "2"]]);
  const t = await fileText(strToU8("Line one\n".repeat(2000)), "notes.txt");
  assert(t.pages.length >= 2 && t.pages.every((p) => p.text.length <= 6000));
  await assertRejects(() => fileText(strToU8("x"), "x.exe"), FileTextError);
  assertEquals(unxml("&amp;&lt;&#65;&#x42;&bogus;"), "&<AB&bogus;");
});

Deno.test("OpenDocument text, sheets and slides; RTF; web pages; TSV", async () => {
  const odt = zipSync({ "content.xml": strToU8(`<office:document-content><office:body><office:text><text:h>Kibanda Foods</text:h><text:p>We supply<text:s/>85 kiosks &amp; shops.</text:p></office:text></office:body></office:document-content>`) });
  assertStringIncludes((await fileText(odt, "plan.odt")).pages[0].text, "We supply 85 kiosks & shops.");
  const ods = zipSync({ "content.xml": strToU8(`<table:table table:name="P&amp;L"><table:table-row><table:table-cell office:value-type="string"><text:p>Revenue 2027</text:p></table:table-cell><table:table-cell office:value-type="float" office:value="240000.4567891"><text:p>240,000</text:p></table:table-cell></table:table-row></table:table>`) });
  const s = await fileText(ods, "model.ods");
  assertEquals(s.kind, "sheet");
  assertEquals(s.pages[0].text, "Sheet: P&L\nRevenue 2027 | 240000.46");
  const odp = zipSync({ "content.xml": strToU8(`<draw:page draw:name="1"><text:p>Kibanda</text:p></draw:page><draw:page draw:name="2"><text:p>Traction: 85 kiosks</text:p></draw:page>`) });
  assertEquals((await fileText(odp, "deck.odp")).pages.map((p) => p.text), ["Kibanda", "Traction: 85 kiosks"]);
  const rtf = await fileText(strToU8(String.raw`{\rtf1\ansi{\fonttbl{\f0 Arial;}}{\*\generator Word}\f0 Kibanda Foods\par We supply 85 kiosks\'e9.\par}`), "letter.rtf");
  assertStringIncludes(rtf.pages[0].text, "Kibanda Foods\nWe supply 85 kiosksé.");
  const html = await fileText(strToU8("<html><style>p{}</style><script>alert(1)</script><h1>Kibanda</h1><p>85&nbsp;kiosks</p><table><tr><td>CAC</td><td>9</td></tr></table></html>"), "page.html");
  assert(!/alert|p\{\}/.test(html.pages[0].text));
  assertStringIncludes(html.pages[0].text, "85 kiosks");
  assertStringIncludes(html.pages[0].text, "CAC | 9");
  assertEquals((await fileText(strToU8("Line\t2027\nRevenue\t240000.123456\n"), "m.tsv")).pages[0].text, "Sheet: Sheet 1\nLine | 2027\nRevenue | 240000.12");
});

Deno.test("old Office formats are refused with the format to save as; pictures need OCR", async () => {
  const e = await assertRejects(() => fileText(strToU8("x"), "plan.doc"), FileTextError);
  assertEquals(e.message, "legacy");
  assertEquals(await fileText(strToU8("x"), "letter.jpg"), { kind: "image", pages: [] });
});

Deno.test("a long sheet becomes several pages, not one cut off; letter-spaced headings are joined", async () => {
  const rows: Array<Array<string | number>> = Array.from({ length: 280 }, (_, i) => [`Route ${i + 1} from Nairobi to somewhere far away`, 1000 + i, 2000 + i]);
  const s = await fileText(sampleXlsx([{ name: "Routes", rows }]), "m.xlsx");
  assert(s.pages.length >= 2, `${s.pages.length} pages`);
  assert(s.pages[1].text.startsWith("Sheet: Routes (continued)"));
  assertStringIncludes(s.pages.at(-1)!.text, "Route 280");
  const d = await fileText(samplePdf(["T R A C T I O N : S I G N E D C U S T O M E R S", "6 couriers"]), "deck.pdf");
  assertStringIncludes(d.pages[0].text, "TRACTION : SIGNED CUSTOMERS");
});
