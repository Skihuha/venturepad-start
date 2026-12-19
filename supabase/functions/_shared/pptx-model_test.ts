import { assert, assertEquals, assertThrows } from "jsr:@std/assert@1";
import { unzipSync, strFromU8 } from "npm:fflate@0.8.4";
import { parseMarked, parseXml, PptxError, readDeck, relTargetFrom, resolvePath, stripMarkers, writeDeck } from "./pptx-model.ts";
import { unzipPptx, zipPptx } from "./pptx-zip.ts";

const FIX = new URL("../../tests/deck-fixtures/", import.meta.url);
const load = (name: string) => unzipPptx(Deno.readFileSync(new URL(name, FIX)));

Deno.test("xml: ranges, attributes, entities, self-closing", () => {
  const x = `<?xml version="1.0"?><a:p><a:r><a:rPr b="1" lang='en'/><a:t>Tom &amp; Jerry</a:t></a:r></a:p>`;
  const root = parseXml(x);
  const p = root.children[0];
  assertEquals(p.local, "p");
  const r = p.children[0];
  assertEquals(r.children[0].attrs, { b: "1", lang: "en" });
  const t = r.children[1];
  assertEquals(x.slice(t.innerStart, t.innerEnd), "Tom &amp; Jerry");
  assertEquals(x.slice(p.start, p.end), x.slice(x.indexOf("<a:p>")));
  assertThrows(() => parseXml("<a><b></a>"));
});

Deno.test("paths: resolve and relative targets", () => {
  assertEquals(resolvePath("ppt/slides/slide1.xml", "../slideLayouts/slideLayout2.xml"), "ppt/slideLayouts/slideLayout2.xml");
  assertEquals(resolvePath("ppt/presentation.xml", "slides/slide3.xml"), "ppt/slides/slide3.xml");
  assertEquals(relTargetFrom("ppt/notesSlides/notesSlide4.xml", "ppt/slides/slide2.xml"), "../slides/slide2.xml");
  assertEquals(relTargetFrom("ppt/presentation.xml", "ppt/slides/slide9.xml"), "slides/slide9.xml");
});

Deno.test("markers: styled spans parse and strip", () => {
  assertEquals(parseMarked("We grew {1}52%{/1} a month", 2), [{ text: "We grew ", style: 0 }, { text: "52%", style: 1 }, { text: " a month", style: 0 }]);
  // a style the paragraph doesn't have falls back to the main style
  assertEquals(parseMarked("{3}x{/3}", 2), [{ text: "x", style: 0 }]);
  assertEquals(stripMarkers("a {1}b{/1} c"), "a b c");
});

Deno.test("read: placeholders inherit size, styles, fields, tables, pictures", () => {
  const m = readDeck(load("placeholders.pptx").files);
  assertEquals(m.slides.length, 7);
  const s1 = m.slides[0];
  assertEquals(s1.boxes.map((b) => b.role), ["title", "subtitle"]);
  assert(s1.boxes[0].w > 0 && s1.boxes[0].h > 0, "title size comes from the layout");
  assertEquals(s1.notes, "Open with the farmer story.");
  const traction = m.slides[2].boxes[1];
  assertEquals(traction.paras[0].text, "We grew {1}40%{/1} month on month since launch in March");
  assertEquals(traction.paras[0].styles, 2);
  assertEquals(traction.paras[0].bolds, [false, true]);
  assertEquals(traction.paras[0].sizePt, 32 * 0.85, "shrink-to-fit scale applied");
  assertEquals(m.slides[1].boxes[1].paras[2].level, 1);
  assert(m.slides[1].boxes[1].paras[2].width < m.slides[1].boxes[1].paras[0].width, "indented bullet is narrower");
  assertEquals(m.slides[3].boxes.filter((b) => b.role === "cell").length, 9);
  assertEquals(m.slides[4].charts, 1);
  assert(m.slides[5].textInImage);
  assert(m.slides[6].hidden);
  assertEquals(m.slides[6].boxes[1].paras[1].locked, "field");
  assert(m.hasNotesMaster);
});

Deno.test("read: free text boxes, headline, unknown font, no wrap", () => {
  const m = readDeck(load("textboxes.pptx").files);
  assertEquals(m.slides[0].boxes.find((b) => b.role === "headline")?.paras[0].plain, "Farmers wait two months to get paid");
  assertEquals(m.unknownFonts, ["Century Gothic"]);
  assertEquals(m.slides[0].boxes[2].wrap, false);
  assertEquals(m.slides[2].boxes.find((b) => b.role === "headline")?.paras[0].plain, "The ask");
  assert(!m.hasNotesMaster);
});

Deno.test("read: not a PowerPoint", () => {
  assertThrows(() => readDeck({ "word/document.xml": "<w/>" }), PptxError);
});

Deno.test("write: no edits changes nothing", () => {
  const { files } = load("placeholders.pptx");
  const m = readDeck(files);
  const r = writeDeck(files, m, { edits: [] });
  assertEquals(Object.keys(r.files), []);
});

Deno.test("write: only the edited paragraphs change; formatting is reused", () => {
  const { raw, files } = load("placeholders.pptx");
  const m = readDeck(files);
  const r = writeDeck(files, m, {
    edits: [
      { box: "s3:3", para: 0, text: "Revenue grew {1}52%{/1} a month since March" },
      { box: "s2:2", para: 0, text: "Farmers wait 60 days & lose 30%" },
      { box: "s7:3", para: 1, text: "should be refused (a field)" },
    ],
  });
  assertEquals(r.applied, 2);
  assertEquals(r.skipped.map((s) => s.why), ["locked"]);
  assertEquals(Object.keys(r.files).sort(), ["ppt/slides/slide2.xml", "ppt/slides/slide3.xml"]);
  // everything outside the edited paragraph is byte-identical
  const before = files["ppt/slides/slide3.xml"], after = r.files["ppt/slides/slide3.xml"];
  const cut = before.indexOf("<a:r>", before.lastIndexOf("<a:p>", before.indexOf("We grew")));
  assert(after.startsWith(before.slice(0, cut)), "everything before the paragraph's runs is unchanged");
  assert(after.endsWith(before.slice(before.indexOf("<a:p><a:r><a:t>2,300"))), "everything after the paragraph is unchanged");
  assert(after.includes('<a:t>52%</a:t>'));
  assert(/<a:rPr[^>]*b="1"[^>]*\/><a:t>52%<\/a:t>/.test(after), "bold run kept its bold");
  assert(r.files["ppt/slides/slide2.xml"].includes("Farmers wait 60 days &amp; lose 30%"));

  // the zip reads back, and the new words are there
  const zipped = zipPptx(raw, r.files);
  const back = readDeck(unzipPptx(zipped).files);
  assertEquals(back.slides[2].boxes[1].paras[0].text, "Revenue grew {1}52%{/1} a month since March");
  assertEquals(back.slides[2].boxes[1].paras[1].plain, "2,300 farmers paid through the app");
  // pictures, charts, layouts: same bytes
  const all = unzipSync(zipped);
  for (const [name, data] of Object.entries(raw)) {
    if (r.files[name]) continue;
    assertEquals(all[name], data, name);
  }
});

Deno.test("write: speaker notes appended or created", () => {
  const { files } = load("placeholders.pptx");
  const m = readDeck(files);
  const r = writeDeck(files, m, { edits: [], notes: { 1: ["Say the 60-day number first."], 2: ["Pause after the problem."] }, notesHeading: "Talk track:" });
  const n1 = r.files[m.slides[0].notesPath!];
  assert(n1.includes("Open with the farmer story.") && n1.includes("Talk track:") && n1.includes("Say the 60-day number first."));
  const created = Object.keys(r.files).find((k) => /notesSlides\/notesSlide\d+\.xml$/.test(k) && k !== m.slides[0].notesPath);
  assert(created, "a notes page is made for slide 2");
  assert(r.files["ppt/slides/_rels/slide2.xml.rels"].includes("notesSlide"));
  assert(r.files["[Content_Types].xml"].includes(`/${created}`));
  // it reads back as slide 2's notes
  const back = readDeck({ ...files, ...r.files });
  assertEquals(back.slides[1].notes, "Pause after the problem.");
});

Deno.test("write: no notes master → notes skipped, nothing broken", () => {
  const { files } = load("textboxes.pptx");
  const m = readDeck(files);
  const r = writeDeck(files, m, { edits: [], notes: { 1: ["x"] } });
  assertEquals(Object.keys(r.files), []);
});

Deno.test("write: reorder and a missing slide copied from a text-only slide", () => {
  const { raw, files } = load("placeholders.pptx");
  const m = readDeck(files);
  const r = writeDeck(files, m, {
    edits: [],
    order: [1, 3, 2, 4, 5, 6, 7],
    newSlides: [{ from: 2, after: 3, texts: { "s2:2": ["Team"], "s2:3": ["Amina Otieno, CEO: 8 years in agri-finance", "[your team member]"] } }],
  });
  assertEquals(r.added, 1);
  const back = readDeck(unzipPptx(zipPptx(raw, r.files)).files);
  assertEquals(back.slides.map((s) => s.boxes[0]?.paras[0]?.plain ?? ""), ["Shamba Pay", "Traction", "Team", "Problem", "Business model", "Market", "", "Appendix"]);
  const team = back.slides[2]; // placed after original slide 3
  assertEquals(team.boxes[1].paras.map((p) => p.plain), ["Amina Otieno, CEO: 8 years in agri-finance", "[your team member]"]);
  assertEquals(team.notesPath, null, "the copy doesn't share the source slide's notes");
});

Deno.test("write: a copy of a slide that isn't text-only is refused", () => {
  const { files } = load("placeholders.pptx");
  const m = readDeck(files);
  const r = writeDeck(files, m, { edits: [], newSlides: [{ from: 5, after: 5, texts: {} }] });
  assertEquals(r.added, 0);
  assertEquals(Object.keys(r.files), []);
});

Deno.test("write: rendered file opens (content types still valid xml)", () => {
  const { raw, files } = load("placeholders.pptx");
  const m = readDeck(files);
  const r = writeDeck(files, m, { edits: [{ box: "s1:2", para: 0, text: "Shamba Pay <beta>" }], notes: { 3: ["n"] } });
  const z = unzipSync(zipPptx(raw, r.files));
  for (const name of Object.keys(z).filter((n) => n.endsWith(".xml") || n.endsWith(".rels"))) parseXml(strFromU8(z[name]));
});
