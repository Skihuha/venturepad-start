import { assert, assertEquals } from "jsr:@std/assert@1";
import { readDeck, writeDeck } from "./pptx-model.ts";
import { unzipPptx } from "./pptx-zip.ts";
import {
  allowedText, changesFromAnswer, checkParagraph, decide, designNotes, findingsFor, newNames, notesChange, parseSlideAnswers, pdfSlide,
  planNewSlides, rewritableBoxes, slidePrompt, suggestOrder,
} from "./deck-rewrite-core.ts";
import type { SlideCard } from "./deck-core.ts";

const FIX = new URL("../../tests/deck-fixtures/", import.meta.url);
const deck = (name: string) => { const { files } = unzipPptx(Deno.readFileSync(new URL(name, FIX))); return { files, model: readDeck(files) }; };

const { files, model } = deck("placeholders.pptx");
const facts = [{ label: "Monthly revenue", value: "KES 1,200,000", note: "Model.xlsx, sheet P&L" }, { label: "CAC", value: "KES 450", note: null }];
const ctx = { allowed: allowedText(model, [], facts, "Shamba Pay, agritech, Kenya, seed"), facts };
const box = (id: string) => model.slides.flatMap((s) => s.boxes).find((b) => b.id === id)!;

Deno.test("names: invented companies and people are caught, deck words are not", () => {
  assertEquals(newNames("Backed by Safaricom and Google", ctx.allowed), ["Safaricom", "Google"]);
  assertEquals(newNames("Farmers in Kenya wait 60 days", ctx.allowed), []);
  assertEquals(newNames("Kenyan farmers wait", ctx.allowed), []);
  assertEquals(newNames("Our CAC is KES 450 and LTV grows", ctx.allowed), []);
  assertEquals(newNames("Shamba Pay pays farmers the same day", ctx.allowed), []);
});

Deno.test("check: a fitting rewrite passes and keeps the bold span", () => {
  const b = box("s3:3");
  const c = checkParagraph(b, b.paras[0], "Revenue grows {1}40%{/1} a month since March", ctx);
  assert(c.ok, c.reason);
  assertEquals(c.text, "Revenue grows {1}40%{/1} a month since March");
  assert(c.lines <= c.max_lines);
});

Deno.test("check: too long, too short, empty, hype, bad markers, new names, unchanged", () => {
  const b = box("s2:3");
  const p = b.paras[0]; // "Farmers wait 60 days to be paid for their crop"
  assertEquals(checkParagraph(b, p, "Farmers across the region routinely wait around sixty long days or even more to finally be paid for the crops they grew", ctx).reason, "more_lines");
  assertEquals(checkParagraph(b, p, "Slow pay", ctx).reason, "too_short");
  assertEquals(checkParagraph(b, p, "  ", ctx).reason, "empty");
  assertEquals(checkParagraph(b, p, "A revolutionary fix for 60-day waits", ctx).reason, "hype");
  assertEquals(checkParagraph(b, p, "Farmers wait {1}60 days{/1} to be paid", ctx).reason, "markers");
  assertEquals(checkParagraph(b, p, "Farmers selling to Twiga wait 60 days for pay", ctx).reason, "new_name");
  assertEquals(checkParagraph(b, p, p.text, ctx).reason, "unchanged");
});

Deno.test("check: a number nobody gave becomes [your number]; a Vault number shows its source", () => {
  const b = box("s3:3");
  const p = b.paras[1]; // "2,300 farmers paid through the app"
  const made = checkParagraph(b, p, "4,800 farmers paid in the app", ctx);
  assert(made.ok);
  assertEquals(made.text, "[your number] farmers paid in the app");
  assert(made.flags.includes("needs_number"));
  const vault = checkParagraph(b, p, "2,300 farmers paid; KES 1,200,000 a month", ctx);
  assert(vault.ok, vault.reason);
  assert(vault.flags.includes("vault_number"));
  assertEquals(vault.sources?.[0].label, "Monthly revenue");
});

Deno.test("check: locked paragraphs (fields) are never changed", () => {
  const b = box("s7:3");
  assertEquals(checkParagraph(b, b.paras[1], "8", ctx).reason, "locked");
});

Deno.test("answers: parse, check, reject reshaped boxes, keep good paragraphs", () => {
  const raw = { slides: [{ n: 2, boxes: {
    "s2:2": ["Farmers wait 60 days to get paid"],
    "s2:3": ["Farmers wait 60 days for their pay", "Middlemen keep a big share of the price", "Most farmers have no bank account", "Cash is slow and gets stolen"],
    "s2:99": ["nope"],
  }, why: { "s2:2": "headline is a claim" }, notes: ["Open with the 60 days."] }] };
  const [ans] = parseSlideAnswers(raw);
  const slide = model.slides[1];
  const { changes, rejected } = changesFromAnswer(slide, ans, findingsFor(slide, undefined), ctx);
  assertEquals(changes.map((c) => c.id), ["s2:2/0", "s2:3/0", "s2:3/1", "s2:3/2", "s2:3/3"]);
  assertEquals(changes[0].kind, "headline");
  assertEquals(changes[0].why, "headline is a claim");
  assertEquals(rejected.map((r) => r.reason), ["unknown_box"]);
  const wrongCount = changesFromAnswer(slide, { ...ans, boxes: { "s2:3": ["only one"] } }, [], ctx);
  assertEquals(wrongCount.rejected[0].reason, "paragraphs");
});

Deno.test("findings: review quotes are matched to the box and paragraph they quote", () => {
  const card: SlideCard = { n: 2, jobs: ["problem"], verdict: "fix", doing: "problem", headline: "Farmers wait 60 days to be paid",
    pushbacks: [{ question: "How many farmers?", why: "size", from: "Middlemen take a big cut", to: "Middlemen take [your number]%" }],
    edits: [{ from: "Cash is unsafe and slow", issue: "weak", to: "Cash gets lost" }], missing: ["a number"] };
  const f = findingsFor(model.slides[1], card);
  assertEquals(f.find((x) => x.text.startsWith("weak"))?.box, "s2:3");
  assertEquals(f.find((x) => x.text.startsWith("weak"))?.para, 3);
  assertEquals(f.find((x) => x.text.startsWith("Investor asks"))?.para, 1);
  assertEquals(f.find((x) => x.text.startsWith("Better headline"))?.box, "s2:2");
  const prompt = slidePrompt({ plan: null, slides: [{ slide: model.slides[1], boxes: rewritableBoxes(model.slides[1]), findings: f, job: "Problem" }], notes: true });
  assert(prompt.includes("Box s2:3 (body, 4 paragraphs)"));
  assert(/¶0 \[max \d line/.test(prompt));
  assert(prompt.includes('"notes"'));
});

Deno.test("rewritable boxes leave out locked ones and the picture slide", () => {
  assertEquals(rewritableBoxes(model.slides[5]), []);
  const appendix = rewritableBoxes(model.slides[6]);
  assertEquals(appendix.find((b) => b.id === "s7:3")?.paras[1].locked, "field");
});

Deno.test("notes: numbers guarded, names checked", () => {
  const c = notesChange(model.slides[1], ["Say 60 days first.", "If asked: 9,000 farmers on the waitlist.", "Mention Safaricom."], ctx)!;
  assertEquals(c.after.split("\n"), ["Say 60 days first.", "If asked: [your number] farmers on the waitlist."]);
  assert(c.flags.includes("needs_number"));
});

Deno.test("order: out-of-place slides move, flexible ones travel with their neighbour", () => {
  assertEquals(suggestOrder([{ n: 1, jobs: ["cover"] }, { n: 2, jobs: ["traction"] }, { n: 3, jobs: ["problem"] }, { n: 4, jobs: ["team"] }, { n: 5, jobs: ["ask"] }]), [1, 3, 4, 2, 5]);
  assertEquals(suggestOrder([{ n: 1, jobs: ["cover"] }, { n: 2, jobs: ["problem"] }, { n: 3, jobs: ["solution"] }]), null);
});

Deno.test("missing slides: copied from a text-only slide, placed in the standard order, numbers guarded", () => {
  const cards = [{ n: 1, jobs: ["cover"] }, { n: 2, jobs: ["problem"] }, { n: 3, jobs: ["traction"] }, { n: 4, jobs: ["business_model"] }, { n: 5, jobs: ["market"] }] as SlideCard[];
  const plans = planNewSlides(model, cards, [{ job: "solution", label: "Solution", headline: "Paid the same day", bullets: ["Buyers pay into Shamba Pay", "Farmers get paid in 1 day", "Saves farmers 9,999 a year"] }], ctx);
  assertEquals(plans.length, 1);
  assertEquals(plans[0].after, 2, "solution goes after the problem slide");
  assert(plans[0].preview.includes("Saves farmers [your number] a year"));
  assert(plans[0].flags.includes("needs_number"));
  const r = writeDeck(files, model, { edits: [], newSlides: [{ from: plans[0].from, after: plans[0].after, texts: plans[0].texts }] });
  assertEquals(r.added, 1);
});

Deno.test("decide: accepted, edited, rejected; [your number] blocks; founder edits that overflow are reported", () => {
  const ch = changesFromAnswer(model.slides[2], parseSlideAnswers({ slides: [{ n: 3, boxes: { "s3:3": ["Revenue grows {1}40%{/1} a month since March", "4,800 farmers paid in the app"] } }] })[0], [], ctx).changes;
  assertEquals(ch.length, 2);
  const d = decide(ch, [{ id: ch[0].id, status: "accepted" }, { id: ch[1].id, status: "accepted" }], model);
  assertEquals(d.edits.length, 1);
  assertEquals(d.unresolved, [ch[1].id]);
  const d2 = decide(ch, [{ id: ch[0].id, status: "rejected" }, { id: ch[1].id, status: "edited", text: "2,300 farmers paid in the app, and many many more joining every single week across the country" }], model);
  assertEquals(d2.edits.length, 1);
  assertEquals(d2.overflow, [ch[1].id]);
});

Deno.test("design notes: picture words and font count", () => {
  const notes = designNotes(model);
  assert(notes.some((n) => n.slide === 6 && /picture/.test(n.note)));
  const tb = deck("textboxes.pptx").model;
  assert(designNotes(tb).every((n) => !/fonts/.test(n.note)), "3 fonts is fine");
});

Deno.test("pdf: blocks become boxes with their own line limits", () => {
  const s = pdfSlide(2, [
    { x: 40, y: 30, w: 600, h: 40, size: 36, bold: true, lines: ["The problem"] },
    { x: 40, y: 120, w: 300, h: 80, size: 18, lines: ["Farmers wait 60 days to be", "paid for their crop"] },
  ], 960, 540);
  assertEquals(s.boxes[0].role, "headline");
  const b = s.boxes[1];
  const ok = checkParagraph(b, b.paras[0] as never, "Farmers wait 60 days for pay after every harvest", ctx);
  assert(ok.ok, ok.reason);
  assertEquals(checkParagraph(b, b.paras[0] as never, "Farmers wait 60 days for their pay after every single harvest, which means debts pile up and school fees go unpaid", ctx).reason, "more_lines");
});

Deno.test("pdf: items group into lines and blocks", async () => {
  const { pdfBlocks } = await import("./deck-rewrite-core.ts");
  const items = [
    { str: "The problem", x: 40, y: 30, w: 200, size: 36 },
    { str: "Farmers wait 60 days", x: 40, y: 120, w: 220, size: 18 },
    { str: "to be", x: 265, y: 120, w: 40, size: 18 },
    { str: "paid for their crop", x: 40, y: 142, w: 180, size: 18 },
    { str: "60 days", x: 600, y: 120, w: 150, size: 54 },
  ];
  const b = pdfBlocks(items);
  assertEquals(b.map((x) => x.lines), [["The problem"], ["Farmers wait 60 days to be", "paid for their crop"], ["60 days"]]);
  assertEquals(b[1].w, 265);
});
