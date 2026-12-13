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
