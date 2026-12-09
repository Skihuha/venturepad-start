import { assert, assertEquals } from "jsr:@std/assert@1";
import { domainMatches, type FounderCard, geoCovers, normStage, rankFounder, rankFounders, type Thesis } from "./dealflow-core.ts";

const card: FounderCard = {
  key: "f1", sector: "Fintech", sub_vertical: "Payments", stage: "mvp", country: "Kenya", business_model: "B2B", revenue: null,
  raise_usd: 150_000, readiness: 60, dna_score: 70, deck_health: 72, sim_best: 40, proof: [], active_at: "2026-12-01",
};
const thesis: Thesis = { sectors: ["Fintech"], stages: ["mvp"], geographies: ["Kenya"], check_min: 10_000, check_max: 500_000 };

Deno.test("stages and geographies", () => {
  assertEquals(normStage("Seed"), "seed");
  assertEquals(normStage("MVP"), "mvp");
  assertEquals(normStage("Pre-seed"), "mvp");
  assertEquals(normStage("Series A+"), "series_a");
  assert(geoCovers("East Africa", "Kenya"));
  assert(!geoCovers("West Africa", "Kenya"));
  assert(geoCovers("Pan-Africa", "Ghana"));
  assert(geoCovers("Kenya", "KE"));
  assert(!geoCovers("Nigeria", "Kenya"));
});

Deno.test("sector is the hard filter; reasons use only server facts", () => {
  assertEquals(rankFounder({ ...thesis, sectors: ["Healthtech"] }, card), null);
  const r = rankFounder(thesis, card)!;
  assert(r.score >= 80, String(r.score));
  assert(r.reasons.includes("Fintech · Payments — in your thesis"));
  assert(r.reasons.some((x) => x.startsWith("Raising US$150k")));
  assert(r.reasons.some((x) => x.startsWith("Founder DNA: 70/100")));
  assert(!r.reasons.some((x) => x.startsWith("Practised")));   // 40 is below the bar
  // Empty thesis still lists everyone.
  assert(rankFounder({ sectors: [], stages: [], geographies: [], check_min: null, check_max: null }, card));
});

Deno.test("ranking: fit first, then recent", () => {
  const other = { ...card, key: "f2", country: "Nigeria", stage: "seed" };
  const later = { ...card, key: "f3", active_at: "2026-12-05" };
  assertEquals(rankFounders(thesis, [other, card, later]).map((r) => r.card.key), ["f3", "f1", "f2"]);
});

Deno.test("fund claims approve on the fund's own domain only", () => {
  assert(domainMatches("amina@quiet.vc", "https://www.quiet.vc", null));
  assert(domainMatches("amina@mail.quiet.vc", null, "quiet.vc"));
  assert(!domainMatches("amina@gmail.com", "https://gmail.com", null));
  assert(!domainMatches("amina@other.vc", "https://quiet.vc", null));
  assert(!domainMatches("amina@notquiet.vc", "https://quiet.vc", null));
});
