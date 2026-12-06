import { assert, assertEquals } from "jsr:@std/assert@1";
import {
  type Candidate, type Criteria, rank, scoreCandidate, sectorTerms, teamPages, toAgentStage, toCountryCode, typesFor, verifyPeople,
} from "./investor-match.ts";

const base: Candidate = {
  id: "x", slug: "x", name: "X Ventures", investor_type: "vc", entity_kind: null, website: "https://x.vc", application_url: null, hq_country: null,
  countries_focus: [], sectors_focus: [], stages_focus: [], ticket_min_usd: null, ticket_max_usd: null, is_impact: false,
  port_total: 0, port_sector: 0, port_country: 0, port_africa: 0, deals_total: 0, deals_stage: 0, last_deal: null, avg_round_usd: null,
  contacts: 0, sector_examples: null, country_examples: null,
};
const cr: Criteria = { sector: "Fintech", stage: "seed", country: "KE", raise_usd: 500_000, kinds: [], count: 5 };
const NOW = new Date("2026-12-01").getTime();

Deno.test("sector terms cover synonyms", () => {
  const t = sectorTerms("Fintech");
  assert(t.includes("payment") && t.includes("fintech"));
  assert(sectorTerms("Agriculture / Food").includes("agri"));
  assert(sectorTerms("Space tech").includes("space tech"));
});

Deno.test("stage, country and kinds mapping", () => {
  assertEquals(toAgentStage("idea"), "pre_seed");
  assertEquals(toAgentStage("MVP"), "pre_seed");
  assertEquals(toAgentStage("Series A"), "series_a");
  assertEquals(toAgentStage(null), "seed");
  assertEquals(toCountryCode("Kenya"), "KE");
  assertEquals(toCountryCode("ng"), "NG");
  assertEquals(toCountryCode("Atlantis"), "");
  assert(!typesFor([]).includes("bank"));
  assertEquals(typesFor(["angels"]), ["angel", "angel_network"]);
});

Deno.test("no sector or no geography means no match", () => {
  assertEquals(scoreCandidate({ ...base, countries_focus: ["KE"] }, cr, NOW), null);
  assertEquals(scoreCandidate({ ...base, sectors_focus: ["Fintech"], countries_focus: ["US"] }, cr, NOW), null);
});

Deno.test("evidence beats claims", () => {
  const says = scoreCandidate({ ...base, sectors_focus: ["Fintech"], countries_focus: ["AFRICA"] }, cr, NOW)!;
  const did = scoreCandidate({ ...base, id: "y", port_sector: 3, port_country: 2, port_africa: 4, sector_examples: ["Pesa", "Lipa"], country_examples: ["Pesa"],
    last_deal: "2026-06-01", deals_stage: 2 }, cr, NOW)!;
  assert(did.score > says.score, `${did.score} > ${says.score}`);
  assert(did.reasons.some((r) => r.includes("Backed 3 Fintech companies (Pesa, Lipa)")));
  assert(did.reasons.some((r) => r.includes("in Kenya")));
  assertEquals(rank([{ ...base, sectors_focus: ["Fintech"], countries_focus: ["AFRICA"] }, { ...base, id: "y", port_sector: 3, port_country: 2 }], cr)[0].id, "y");
});

Deno.test("cheque far off is penalised", () => {
  const fit = scoreCandidate({ ...base, sectors_focus: ["fintech"], countries_focus: ["KE"], ticket_min_usd: 250_000, ticket_max_usd: 2_000_000 }, cr, NOW)!;
  const off = scoreCandidate({ ...base, sectors_focus: ["fintech"], countries_focus: ["KE"], ticket_min_usd: 20_000_000, ticket_max_usd: 80_000_000 }, cr, NOW)!;
  assertEquals(fit.score - off.score, 12);
  assert(fit.score <= 100 && off.score >= 0);
});

Deno.test("team pages: same site, team first", () => {
  const links = ["https://x.vc/about", "https://x.vc/team/", "https://other.com/team", "https://www.x.vc/portfolio", "https://x.vc/people"];
  assertEquals(teamPages(links, "https://www.x.vc/"), ["https://x.vc/team/", "https://x.vc/people", "https://x.vc/about"]);
});

Deno.test("verifyPeople keeps only names on the page and real LinkedIn links", () => {
  const text = "Our team: Amina Odhiambo, Managing Partner. John Kamau, Principal.";
  const links = ["https://www.linkedin.com/in/amina-odhiambo-12", "https://www.linkedin.com/in/john-smith"];
  const out = verifyPeople({ people: [
    { name: "Amina Odhiambo", role: "Managing Partner", linkedin: null },
    { name: "John Kamau", role: "Principal", linkedin: "https://www.linkedin.com/in/made-up" },
    { name: "Invented Person", role: "Partner" },
    { name: "Madonna", role: "x" },
  ] }, text, links, "https://x.vc/team");
  assertEquals(out.map((p) => p.name), ["Amina Odhiambo", "John Kamau"]);
  assertEquals(out[0].linkedin, "https://www.linkedin.com/in/amina-odhiambo-12");
  assertEquals(out[1].linkedin, null); // "john-smith" is someone else
});
