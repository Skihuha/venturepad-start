import { assertEquals, assert } from "jsr:@std/assert@1";
import * as c from "./dataroom-core.ts";
Deno.test("allow / block lists", () => {
  assert(c.emailAllowed("a@fund.com", ["fund.com"], []).ok);
  assert(c.emailAllowed("a@eu.fund.com", ["@fund.com"], []).ok);
  assert(!c.emailAllowed("a@fundx.com", ["fund.com"], []).ok);
  assert(!c.emailAllowed("a@evilfund.com", ["fund.com"], []).ok);
  assert(c.emailAllowed("ceo@other.com", ["fund.com", "ceo@other.com"], []).ok);
  assert(!c.emailAllowed("x@competitor.io", [], ["competitor.io"]).ok);
  assert(c.emailAllowed("x@anything.io", [], []).ok);
});
Deno.test("forward detection", () => {
  assertEquals(c.classifyViewer("amara@fund.com", "amara@fund.com", []), "same");
  assertEquals(c.classifyViewer("partner@fund.com", "amara@fund.com", []), "internal");
  assertEquals(c.classifyViewer("x@other.com", "amara@fund.com", []), "external");
  assertEquals(c.classifyViewer("b@gmail.com", "a@gmail.com", []), "external");
  assertEquals(c.classifyViewer("b@x.com", null, ["a@x.com"]), "new_viewer");
  assertEquals(c.classifyViewer("a@x.com", null, ["A@x.com"]), "same");
  assertEquals(c.classifyViewer("a@x.com", null, []), "same");
});
Deno.test("preview kinds", () => {
  assertEquals(c.previewKind({ kind: "pdf", file_type: "application/pdf", render_status: "ready", page_count: 12 }), "pages");
  assertEquals(c.previewKind({ kind: "pdf", file_type: "application/pdf", render_status: "failed", page_count: 0 }), "pdf");
  assertEquals(c.previewKind({ kind: "sheet", file_type: "text/csv", render_status: "ready" }), "sheet");
  assertEquals(c.previewKind({ kind: "slides", file_type: "application/vnd.ms-powerpoint", render_status: "unsupported" }), null);
  assertEquals(c.previewKind({ kind: "link", file_type: "text/uri-list", external_url: "https://loom.com/share/abc" }), "link");
});
Deno.test("embeds", () => {
  assertEquals(c.embedUrl("https://www.youtube.com/watch?v=abc123"), "https://www.youtube-nocookie.com/embed/abc123");
  assertEquals(c.embedUrl("https://youtu.be/abc123?t=4"), "https://www.youtube-nocookie.com/embed/abc123");
  assertEquals(c.embedUrl("https://www.loom.com/share/0f1e2d3c"), "https://www.loom.com/embed/0f1e2d3c");
  assertEquals(c.embedUrl("https://vimeo.com/12345"), "https://player.vimeo.com/video/12345");
  assertEquals(c.embedUrl("https://notion.so/page"), null);
  assertEquals(c.embedUrl("javascript:alert(1)"), null);
});
Deno.test("search query is safe", () => {
  assertEquals(c.orQuery("What is your CAC payback?"), "cac | payback");
  assertEquals(c.orQuery("'); DROP TABLE x; --"), "drop | table");
  assertEquals(c.orQuery("?? !!"), null);
});
Deno.test("AI answers only cite supplied pages", () => {
  const allowed = [{ file_id: "f1", page_no: 3, title: "Deck" }];
  const ok = c.parseAiAnswer('{"answer":"CAC is $38","confident":true,"citations":[{"file_id":"f1","page_no":3},{"file_id":"evil","page_no":1}]}', allowed)!;
  assertEquals(ok.confident, true); assertEquals(ok.citations.length, 1);
  const invented = c.parseAiAnswer('{"answer":"MRR is $1M","confident":true,"citations":[{"file_id":"f9","page_no":1}]}', allowed)!;
  assertEquals(invented.confident, false);
  const bank = c.parseAiAnswer('{"answer":"We are raising $750K","confident":true,"from_bank":true,"citations":[]}', allowed)!;
  assertEquals(bank.confident, true);
  assertEquals(c.parseAiAnswer("not json", allowed), null);
});
Deno.test("answer bank ranking", () => {
  const bank = [{ question: "How much are you raising?", answer: "$750K seed" }, { question: "Who is on the team?", answer: "Two founders" }];
  assertEquals(c.rankBank("how much are you raising in this round", bank)[0]?.answer, "$750K seed");
  assertEquals(c.rankBank("weather today", bank).length, 0);
});

Deno.test("extractJson finds the object inside prose or fences", () => {
  assertEquals(c.extractJson('Sure!\n```json\n{"a":1,"b":[2]}\n```'), { a: 1, b: [2] });
  assertEquals(c.extractJson("no json here"), null);
  assertEquals(c.extractJson("{broken"), null);
});

Deno.test("sentenceDiff reports added and removed sentences, ignoring spacing and case", () => {
  const d = c.sentenceDiff("We have 10 customers. Revenue is $5k MRR.\nTeam of 4.", "we have 10  customers. Revenue is $9k MRR.\nTeam of 4. We raised $200k.");
  assertEquals(d.added, ["Revenue is $9k MRR.", "We raised $200k."]);
  assertEquals(d.removed, ["Revenue is $5k MRR."]);
  assertEquals(c.sentenceDiff("Same text here.", "Same text here."), { added: [], removed: [] });
});

Deno.test("keepRefs drops citations to pages the model wasn't given", () => {
  const allowed = new Set(["f1:1", "f1:2"]);
  const out = c.keepRefs([{ file_id: "f1", page_no: 2 }, { file_id: "f1", page_no: "1" }, { file_id: "f2", page_no: 1 }, null, "x"], allowed);
  assertEquals(out.length, 2);
  assertEquals(c.keepRefs("nope", allowed), []);
});

Deno.test("ARCHETYPES all have a name and bio", () => {
  for (const a of Object.values(c.ARCHETYPES)) assert(a.name && a.bio && a.firm);
});

Deno.test("googleExport maps Google links to export URLs", () => {
  const id = "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789";
  assertEquals(c.googleExport(`https://docs.google.com/presentation/d/${id}/edit#slide=id.p`)?.url, `https://docs.google.com/presentation/d/${id}/export/pdf`);
  assertEquals(c.googleExport(`https://docs.google.com/document/d/${id}/edit`)?.ext, "pdf");
  assertEquals(c.googleExport(`https://docs.google.com/spreadsheets/d/${id}/edit#gid=0`)?.ext, "xlsx");
  assertEquals(c.googleExport(`https://drive.google.com/file/d/${id}/view?usp=sharing`)?.url, `https://drive.google.com/uc?export=download&id=${id}`);
  assertEquals(c.googleExport("https://example.com/d/" + id), null);
  assertEquals(c.googleExport("not a url"), null);
});

Deno.test("previewKind reads converted PowerPoint page by page", () => {
  assertEquals(c.previewKind({ kind: "slides", file_type: "application/vnd.openxmlformats-officedocument.presentationml.presentation", render_status: "ready", page_count: 9 }), "pages");
  assertEquals(c.previewKind({ kind: "slides", file_type: "application/vnd.openxmlformats-officedocument.presentationml.presentation", render_status: "unsupported", page_count: 0 }), null);
});

// ── Folders and the automatic welcome ────────────────────────────────────────
import { autoWelcome, folderRank, orderFolders } from "./dataroom-core.ts";

Deno.test("folders follow the investor reading order", () => {
  const names = ["Company & Legal", "Other", "Team", "Pitch", "Financials", "Market", "Traction & Customers", "Product & Tech", "Press"];
  assertEquals(orderFolders(names), ["Pitch", "Traction & Customers", "Financials", "Team", "Product & Tech", "Market", "Press", "Company & Legal", "Other"]);
});

Deno.test("a founder's own folder order wins", () => {
  assertEquals(orderFolders(["Pitch", "Team", "Financials"], ["Team", "Pitch"]), ["Team", "Pitch", "Financials"]);
  assertEquals(orderFolders(["Pitch", "Team"], "junk"), ["Pitch", "Team"]);
});

Deno.test("folder words", () => {
  assertEquals(folderRank("Traction & Customers").word, "traction");
  assertEquals(folderRank("Company & Legal").word, "legal");
  assertEquals(folderRank("Press").rank, 6);
});

Deno.test("welcome from room facts only", () => {
  assertEquals(autoWelcome({
    startup: "ThatcherX", sector: "Logistics", country: "Kenya", stage: "pre_seed",
    round: { amount: "500k", currency: "USD", instrument: "SAFE" },
    folders: ["Pitch", "Traction & Customers", "Financials", "Company & Legal"],
  }), "Welcome to ThatcherX's pre-seed data room. ThatcherX is a logistics company based in Kenya. " +
    "We're raising USD 500k on a SAFE. Start with the pitch, then open the folders you need: traction, financials and legal.");
});

Deno.test("welcome leaves out what it doesn't know", () => {
  assertEquals(autoWelcome({ startup: "" }), "Welcome to this data room.");
  assertEquals(autoWelcome({ startup: "Acme", sector: "E-commerce", folders: ["Pitch"] }),
    "Welcome to Acme's data room. Acme is an e-commerce company. Start with the pitch.");
  assertEquals(autoWelcome({ startup: "Acme", round: { amount: "$1.5M" }, folders: ["Team"] }),
    "Welcome to Acme's data room. We're raising $1.5M. Open the folders you need: team.");
  assertEquals(autoWelcome({ startup: "Acme", sector: "Hardware / IoT" }), "Welcome to Acme's data room. Acme is a hardware / IoT company.");
});
