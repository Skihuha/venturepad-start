import { assert, assertEquals, assertMatch } from "jsr:@std/assert@1";
import { linkState, newToken, previewOf, TOKEN_RE } from "./report-links.ts";
import { pdfSafe, reviewPdf, reviewPdfName } from "./review-pdf.ts";
import { deckEmail } from "./report-emails.ts";

const result = {
  health: 62, previous_health: 48,
  deck: {
    verdict: "Clear problem, thin traction proof.",
    top_changes: [
      { slide: 4, change: "Show paying customers, not sign-ups", why: "Investors discount free users" },
      { slide: 6, change: "State CAC and payback", why: "" },
      { slide: null, change: "Put the ask on its own slide", why: "" },
      { slide: 9, change: "Name the two hires the money pays for", why: "" },
    ],
    consistency: [{ what: "Revenue is 40k on slide 3 and 45k on slide 7", slides: [3, 7], fix: "Use one figure" }],
    drafts: [{ job: "ask", label: "The ask", headline: "Raising [your number] to reach break-even", bullets: ["18 months of runway"] }],
  },
  map: { rows: [{ job: "ask", label: "The ask", status: "missing", slides: [] }, { job: "team", label: "Team", status: "out_of_order", slides: [2] }] },
  cards: [
    { n: 1, verdict: "works", jobs: ["title"], doing: "Names the company", pushbacks: [], edits: [], missing: [] },
    { n: 2, verdict: "rewrite", jobs: ["problem"], doing: "States the problem", headline: "Farmers lose 30% of the harvest — “every season”", pushbacks: [{ question: "How do you know?", why: "", from: "huge loss", to: "30% loss" }], edits: [{ from: "synergy", to: "shared trucks", issue: "jargon" }], missing: ["A source for the 30%"] },
  ],
};

Deno.test("tokens are long, URL-safe and different each time", () => {
  const a = newToken(), b = newToken();
  assertMatch(a, TOKEN_RE);
  assert(a !== b && a.length >= 30);
});

Deno.test("a link is ok until it expires or the founder switches it off", () => {
  const now = Date.parse("2026-12-19T12:00:00Z");
  assertEquals(linkState({ expires_at: "2027-01-18T12:00:00Z", revoked_at: null }, now), "ok");
  assertEquals(linkState({ expires_at: "2026-12-19T11:59:59Z", revoked_at: null }, now), "expired");
  assertEquals(linkState({ expires_at: "2027-01-18T12:00:00Z", revoked_at: "2026-12-19T10:00:00Z" }, now), "off");
});

Deno.test("the public preview shows the score and three changes, not the slide notes", () => {
  const p = previewOf({ title: "Shamba", health: 62, result });
  assertEquals(p.health, 62);
  assertEquals(p.top.length, 3);
  assertEquals(p.missing, ["The ask"]);
  assertEquals(p.slides, 2);
  assert(!JSON.stringify(p).includes("synergy"), "slide edits stay in the PDF");
});

Deno.test("the review PDF is a real PDF and survives characters the PDF fonts lack", async () => {
  const bytes = await reviewPdf({ title: "Shamba “Agri” — deck 🌱", health: 62, created_at: "2026-12-18T10:00:00Z", result }, { sharedBy: "Amina", site: "https://ventureprep.app" });
  assertEquals(new TextDecoder().decode(bytes.slice(0, 5)), "%PDF-");
  assert(bytes.length > 1500);
  const empty = await reviewPdf({ title: null, health: null, result: {} });
  assertEquals(new TextDecoder().decode(empty.slice(0, 5)), "%PDF-");
});

Deno.test("PDF text is reduced to what the built-in fonts can draw", () => {
  assertEquals(pdfSafe("“Grow” — 30% → 2x … ₦5m 🌱"), "\"Grow\" - 30% -> 2x ... NGN 5m ");
  assertEquals(reviewPdfName("Shamba / v2: final"), "Shamba-v2-final-deck-review.pdf");
});

Deno.test("a shared deck email links to the download page; the founder's own goes to Deck Doctor", () => {
  const shared = deckEmail({ id: "r1", title: "Shamba", health: 62, result }, { sharedBy: "Amina", link: "https://ventureprep.app/?to=%2Fr%2Fabc" });
  assert(shared.html.includes("Download the full review (PDF)"));
  assert(shared.html.includes("https://ventureprep.app/?to=%2Fr%2Fabc"));
  assert(shared.text.includes("sign up"));
  const own = deckEmail({ id: "r1", title: "Shamba", health: 62, result });
  assert(own.html.includes("Open your review in Deck Doctor"));
  assert(!own.html.includes("sign up to VenturePrep"));
});
