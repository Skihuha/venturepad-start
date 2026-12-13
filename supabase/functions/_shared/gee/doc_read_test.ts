// Reading the founder's own files: only what the file really says is kept.
import { assert, assertEquals } from "jsr:@std/assert@1";
import { docChunks, docText, documentGaps, factFrom, numbersBacked, pickDocsToRead, quoteOnPage, sourceNote, verifyExtracted } from "./doc-read.ts";
import { collectFacts, factsForPrompt } from "./vault.ts";
import { DocFactsSchema, extractJsonObject } from "./ai-workflows.ts";

const DECK = {
  id: "d1", title: "ThatcherX Pre-Seed Deck V1.pdf", version: 1, kind: "pitch_deck",
  pages: [
    { page_no: 1, text: "ThatcherX\nRoofing that lasts. Nairobi, Kenya" },
    { page_no: 4, text: "Traction\n420 paying households across Nairobi and Kiambu since March 2026.\nMonthly revenue: KES 1.2M" },
    { page_no: 9, text: "The Ask\nWe are raising US$250K pre-seed to expand to Nakuru and hire 6 installers." },
    { page_no: 10, text: "Team\nJane Wanjiru, CEO (8 years in construction). Otieno Mark, CTO." },
  ],
};

Deno.test("doc-read: a fact whose quote is on the page is kept, with its page", () => {
  const { kept, dropped } = verifyExtracted([
    { key: "traction", value: "420 paying households across Nairobi and Kiambu", page: 4, quote: "420 paying households across Nairobi and Kiambu since March 2026" },
    { key: "funding_ask_usd", value: "US$250K", page: 9, quote: "We are raising US$250K pre-seed" },
  ], DECK);
  assertEquals(dropped, 0);
  assertEquals(kept.map((k) => [k.key, k.page]), [["traction", 4], ["funding_ask_usd", 9]]);
  assertEquals(kept[1].value_num, 250_000);
});

Deno.test("doc-read: invented quotes, invented numbers and unknown keys are dropped", () => {
  const { kept, dropped } = verifyExtracted([
    { key: "revenue_annual", value: "KES 50M per year", page: 4, quote: "We made KES 50M last year" },            // not in the file
    { key: "customers_count", value: "4,200 households", page: 4, quote: "420 paying households across Nairobi" }, // number changed
    { key: "favourite_colour", value: "blue", page: 1, quote: "ThatcherX Roofing that lasts" },                    // not a fact key
    { key: "team", value: "Jane Wanjiru, CEO; Otieno Mark, CTO", page: 10, quote: "Jane Wanjiru, CEO (8 years in construction). Otieno Mark, CTO." },
  ], DECK);
  assertEquals(dropped, 3);
  assertEquals(kept.map((k) => k.key), ["team"]);
});

Deno.test("doc-read: a quote on the next page still counts; far away does not", () => {
  assertEquals(quoteOnPage("raising US$250K pre-seed", DECK.pages, 10)?.page_no, 9);
  assertEquals(quoteOnPage("raising US$250K pre-seed", DECK.pages, 1), null);
  assertEquals(quoteOnPage("raising US$250K pre-seed", DECK.pages, null)?.page_no, 9);
});

Deno.test("doc-read: numbers must match the quote (k and commas allowed)", () => {
  assert(numbersBacked("US$250,000", "raising $250K"));
  assert(numbersBacked("KES 1.2 million per month", "Monthly revenue: KES 1.2M"));
  assert(!numbersBacked("KES 12 million per month", "Monthly revenue: KES 1.2M"));
  assert(numbersBacked("3 founders", "a team of three founders"));
});

Deno.test("doc-read: one value per file for single facts", () => {
  const { kept } = verifyExtracted([
    { key: "company_name", value: "ThatcherX", page: 1, quote: "ThatcherX Roofing that lasts" },
    { key: "company_name", value: "Roofing that lasts", page: 1, quote: "ThatcherX Roofing that lasts" },
  ], DECK);
  assertEquals(kept.length, 1);
});

Deno.test("doc-read: decks first, unreadable and already-read files skipped", () => {
  const docs = [
    { id: "a", filename: "Bank statement.pdf", render_status: "ready" },
    { id: "b", filename: "Financial model 2027.xlsx", render_status: "ready" },
    { id: "c", filename: "Pitch Deck.pdf", render_status: "ready" },
    { id: "d", filename: "Old deck.pdf", render_status: "processing" },
    { id: "e", filename: "Investor deck v2.pdf", render_status: "ready" },
  ];
  assertEquals(pickDocsToRead(docs, new Set(["e"])).map((x) => [x.doc.id, x.kind]), [["c", "pitch_deck"], ["b", "financial_model"]]);
});

Deno.test("doc-read: with the text index, every file with text is read (known kinds first); files without text aren't", () => {
  const docs = [
    { id: "s", filename: "Cargo X1 Datasheet.pdf", render_status: "ready" },
    { id: "m", filename: "Hub_Model_v5.xlsx", render_status: "failed" }, // the website couldn't prepare it; the server read its text
    { id: "c", filename: "Company Search CR12.pdf", render_status: "ready" },
    { id: "l", filename: "Kilifi LOI signed.pdf", render_status: "ready" }, // a scan: no text
    { id: "d", filename: "Pitch Deck.pdf", render_status: "ready" },
  ];
  const got = pickDocsToRead(docs, new Set(), 10, new Set(["s", "m", "c", "d"])).map((x) => [x.doc.id, x.kind]);
  assertEquals(got.slice(0, 2), [["d", "pitch_deck"], ["m", "financial_model"]]);
  assertEquals(got.map((x) => x[0]).sort(), ["c", "d", "m", "s"]);
});

Deno.test("doc-read: the file text is paged and capped", () => {
  const t = docText(DECK);
  assert(t.startsWith("--- Page 1 ---\nThatcherX"));
  assert(t.includes("--- Page 9 ---"));
  assert(docText(DECK, 60).length <= 60);
});

Deno.test("doc-read: facts from a file say where they came from, to the founder and the model", () => {
  const note = sourceNote(DECK.title, 9, "We are raising US$250K pre-seed");
  const facts = collectFacts({ ledger: [{ id: "f1", key: "funding_ask_usd", value_text: "US$250K", value_num: 250000, source: "document", verification: "ai_extracted", document_id: "d1", note }] });
  assertEquals(factFrom(facts[0]), "ThatcherX Pre-Seed Deck V1.pdf, page 9");
  assert(factsForPrompt(facts).includes("(AI-extracted, unconfirmed; from ThatcherX Pre-Seed Deck V1.pdf, page 9)"));
});

Deno.test("doc-read: gaps are named honestly (no financial model, no unit economics)", () => {
  const facts = collectFacts({ ledger: [{ id: "f", key: "revenue_monthly", value_text: "KES 1.2M", source: "document", verification: "ai_extracted" }] });
  const deckOnly = documentGaps(facts, [{ id: "c", filename: "Pitch Deck.pdf" }]);
  assert(deckOnly[0].includes("no financial model") && deckOnly[0].includes("only the figures your deck states"));
  const withModel = documentGaps(facts, [{ id: "c", filename: "Pitch Deck.pdf" }, { id: "m", filename: "Financial model.xlsx" }]);
  assert(withModel[0].includes("don't state unit economics"));
  assert(documentGaps([], [])[0].includes("leave those blank"));
});

Deno.test("doc-read: model output shape is validated", () => {
  const ok = DocFactsSchema.safeParse(extractJsonObject('```json\n{"facts":[{"key":"team","value":"x","page":2,"quote":"y"}]}\n```'));
  assert(ok.success);
  assertEquals(ok.data!.facts[0].page, 2);
  assert(!DocFactsSchema.safeParse({ facts: [{ key: "team" }] }).success);
});

Deno.test("a letter-spaced deck page still backs the quote the reader gives", () => {
  const pages = [{ page_no: 7, text: "T R A C T I O N : S I G N E D C U S T O M E R S $201,600 a year signed before our first flight. FIT Freight in Time" }];
  assertEquals(quoteOnPage("TRACTION: SIGNED CUSTOMERS $201,600 a year signed before our first flight", pages, 7)?.page_no, 7);
  assertEquals(quoteOnPage("TRACTION: SIGNED CUSTOMERS", pages, 7)?.page_no, 7);
});

Deno.test("a long file is read in parts, all of it, never cut after the first part", () => {
  const doc = { id: "m", title: "Model.xlsx", version: 1, kind: "financial_model",
    pages: Array.from({ length: 12 }, (_, i) => ({ page_no: i + 1, text: `Sheet: S${i + 1}\n${"Revenue | 1200 | 2400\n".repeat(200)}` })) };
  const parts = docChunks(doc);
  assert(parts.length >= 4 && parts.length <= 8, `${parts.length} parts`);
  assert(parts.every((p) => p.length <= 10_000));
  assert(parts[1].startsWith("--- Page"));
});

Deno.test("gaps: what the pages clearly cover isn't called missing; scans being read are named", () => {
  const docs = [{ id: "d", filename: "Deck.pdf", description: "Pitch deck" }] as never;
  const none = documentGaps([], docs);
  assert(none.some((g) => /describes your team/.test(g)) && none.some((g) => /states traction/.test(g)));
  const pages = "T E A M Derrick, CEO. Jane, CTO.\nTRACTION: SIGNED CUSTOMERS FIT Freight in Time";
  const g = documentGaps([], docs, [], pages, ["LOI.pdf"]);
  assert(!g.some((x) => /describes your team|states traction/.test(x)), JSON.stringify(g));
  assert(/Gee is reading the scanned file "LOI\.pdf" now/.test(g[0]));
});
