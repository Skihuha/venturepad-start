import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { callFits, nextStepFor, packageEmail, rankCalls, weeklyEmail, type Call } from "./digest-core.ts";

const f = { country: "Kenya", sector: "Fintech", stage: "seed" };
const c = (o: Partial<Call>): Call => ({ id: "x", title: "Call", ...o });

Deno.test("callFits: country codes, regions, GLOBAL/AFRICA, sectors", () => {
  assert(callFits(c({ countries: ["KE"], sectors: ["Fintech"] }), f));
  assert(callFits(c({ countries: ["GLOBAL"], sectors: [] }), f));
  assert(callFits(c({ countries: ["Africa"] }), f));
  assert(callFits(c({ countries: ["EAST_AFRICA"] }), f));
  assert(callFits(c({ countries: ["Kenya"] }), f));
  assert(!callFits(c({ countries: ["NG"] }), f));
  assert(!callFits(c({ countries: ["WEST_AFRICA"] }), f));
  assert(!callFits(c({ countries: ["KE"], sectors: ["Health"] }), f));
  assert(callFits(c({ countries: [], sectors: ["fintech & payments"] }), f));
});

Deno.test("rankCalls: specific first, then soonest deadline", () => {
  const r = rankCalls([
    c({ id: "global-late", countries: ["GLOBAL"], deadline: "2027-03-01" }),
    c({ id: "global-soon", countries: ["GLOBAL"], deadline: "2027-01-01" }),
    c({ id: "ke-fintech", countries: ["KE"], sectors: ["Fintech"], deadline: "2027-05-01" }),
    c({ id: "ng", countries: ["NG"] }),
  ], f);
  assertEquals(r.map((x) => x.id), ["ke-fintech", "global-soon", "global-late"]);
});

Deno.test("weekly: nothing real to say → no email", () => {
  assertEquals(weeklyEmail({ role: "founder", firstName: "A", calls: [], deals: [], activeInvestors: [], events: [], readiness: 40 }), null);
});

Deno.test("weekly: founder gets score, next step and calls; investor gets no calls", () => {
  const base = { firstName: "Amina", calls: [c({ title: "Seed Fund" })], deals: [{ company: "Acme", amount: "$1M", investors: ["X"] }], activeInvestors: ["X"], events: [] };
  const fe = weeklyEmail({ ...base, role: "founder", readiness: 55, nextStep: nextStepFor({ dna: true, deck: false, sim: false, agent: false }) })!;
  assertStringIncludes(fe.text, "55/100");
  assertStringIncludes(fe.text, "Deck Doctor");
  assertStringIncludes(fe.text, "Seed Fund");
  const ie = weeklyEmail({ ...base, role: "investor", ready: [{ sector: "Fintech", stage: "seed", founders: 4 }] })!;
  assert(!ie.text.includes("Seed Fund"));
  assertStringIncludes(ie.text, "Fintech, seed: 4 founders");
});

Deno.test("package email lists what's left", () => {
  const e = packageEmail("Amina", "ending", { name: "starter package", endsAt: new Date("2026-12-12T10:00:00Z"), left: ["1 deck review"] });
  assertStringIncludes(e.subject, "12 Dec");
  assertStringIncludes(e.text, "- 1 deck review");
});
