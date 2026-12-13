import { assert, assertEquals } from "jsr:@std/assert@1";
import { type KbPage, rankPages, terms, unsupportedSentences } from "./knowledge.ts";

const deck = (n: number, text: string): KbPage => ({ file_id: "deck", title: "ThatcherX deck.pdf", kind: "pitch_deck", page_no: n, text });
const PAGES: KbPage[] = [
  deck(1, "ThatcherX | Cargo airline for Kenya | Pre-seed | Raising $500,000 pre-seed equity"),
  deck(2, "Problem: Kenya's fastest cargo is stuck in traffic. Urgent parcels and medical supplies are delayed."),
  deck(3, "Solution: a cargo airline with vertical take-off and no runway, hub-to-hub flights. 25 kg payload."),
  deck(6, "Traction: signed commercial agreement with Freight in Time; LOI with Kilifi County; MOU with Xenopia."),
  deck(9, "Team: Derrick Ngokonyo, Managing Director, former aviation engineer. CTO: Jane W., avionics."),
  { file_id: "model", title: "Hub Model v5.xlsx", kind: "financial_model", page_no: 1, text: "Sheet: P&L\nRevenue | 2027 | 1200000\nEBITDA | 2027 | -300000\nCAC | 42" },
  { file_id: "cr12", title: "CR12.pdf", kind: "cr12", page_no: 1, text: "Shareholders: Derrick Ngokonyo 80% shares; Jane W. 20% shares. Directors listed." },
  { file_id: "x", title: "blank.pdf", kind: "other", page_no: 1, text: "   " },
];

Deno.test("terms: stop words go, question words expand to what answers are made of", () => {
  const t = terms("Top reasons that we should invest in you");
  assert(t.broad);
  assert(t.terms.includes("traction") && t.terms.includes("team"));
  assert(!t.terms.includes("should") && !t.terms.includes("top"));
});

Deno.test("why invest: traction, team and the deck's opening pages, not the blank file", () => {
  const ex = rankPages("Top reasons that we should invest", "Try to do this in 3-5 bullet points", PAGES);
  const got = ex.map((e) => `${e.file_id}:${e.page_no}`);
  assert(got.includes("deck:6"), got.join(","));
  assert(got.includes("deck:9"), got.join(","));
  assert(got.includes("deck:1"), got.join(","));
  assert(!got.includes("x:1"));
});

Deno.test("raising: the ask is found from the help text, the CR12 isn't", () => {
  const ex = rankPages("Raising", "How much are you raising in total in the current round?", PAGES);
  assertEquals(`${ex[0].file_id}:${ex[0].page_no}`, "deck:1");
});

Deno.test("money and ownership questions reach the model and the CR12", () => {
  assertEquals(rankPages("What are your unit economics (CAC)?", "", PAGES)[0].file_id, "model");
  assertEquals(rankPages("Who are your shareholders?", "", PAGES)[0].file_id, "cr12");
});

Deno.test("limits: total characters and page count are capped", () => {
  const many = Array.from({ length: 30 }, (_, i) => deck(i + 1, `traction customers revenue ${"x".repeat(3000)}`));
  const ex = rankPages("Describe your traction", "", many, { maxChars: 5000, maxPages: 4 });
  assert(ex.length <= 4);
  assert(ex.reduce((n, e) => n + e.text.length, 0) <= 5000);
});

Deno.test("unsupported sentences: generic filler is flagged, grounded sentences and placeholders are not", () => {
  const support = PAGES.map((p) => p.text).join("\n");
  const flagged = unsupportedSentences(
    "ThatcherX runs a cargo airline with vertical take-off for urgent parcels in Kenya. Our team has deep experience in payments and integrates with local banks and mobile money providers. We have [number of paying customers] customers.",
    support);
  assertEquals(flagged.length, 1);
  assert(flagged[0].startsWith("Our team has deep experience in payments"));
});

Deno.test("describe your startup: the deck comes before a registry search that shares a word", () => {
  const pages: KbPage[] = [
    { file_id: "cr12", title: "CR12.pdf", kind: "cr12", page_no: 1, text: "Business Registration Service. Company search. Products and services: air transport." },
    deck(1, "ThatcherX | Cargo airline for Kenya"), deck(3, "Solution: cargo airline, vertical take-off, hub-to-hub flights for urgent parcels"),
  ];
  const ex = rankPages("Description", "Two to three lines that describe what your startup does.", pages);
  assertEquals(ex[0].file_id, "deck");
});

Deno.test("a letter-spaced heading still finds its page", () => {
  const pages = [
    { file_id: "d", title: "Deck.pdf", kind: "pitch_deck", page_no: 7, text: "TRACTION : SIGNEDCUSTOMERS $201,600 a year signed before our first flight." },
    { file_id: "d", title: "Deck.pdf", kind: "pitch_deck", page_no: 12, text: "SCALE Add hubs and profit grows." },
  ];
  assertEquals(rankPages("What traction do you have?", "", pages)[0].page_no, 7);
});
