import { assert, assertEquals } from "jsr:@std/assert@1";
import {
  AFRICA_RE, byTier, type Candidate, countryRe, type Criteria, dedupeByName, monthYear, type Peer, peerLine, peerTerms, pgRe, fitWarnings, isPaid, isWellKnown, normCompany, rank, scoreCandidate, sectorTerms, teamPages,
  toAgentStage, toCountryCode, typesFor, verifyPeople, verifyQuotes, siteEmails, applyLinks, parseTicket, stagesIn,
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
  assert(fit.score - off.score >= 10, `${fit.score} vs ${off.score}`);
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

Deno.test("claims alone are never a paid fit", () => {
  const says = scoreCandidate({ ...base, sectors_focus: ["Fintech"], countries_focus: ["KE"], stages_focus: ["Seed"], application_url: "https://x.vc/apply", contacts: 2 }, cr, NOW)!;
  assertEquals(says.evidence, []);
  assertEquals(says.strength, "possible");
  assert(!isPaid(says));
  assert(says.stated.includes("Says it invests in Fintech"));
  const did = scoreCandidate({ ...base, sectors_focus: ["Fintech"], countries_focus: ["KE"], port_sector: 2, port_country: 2, port_africa: 2, port_total: 3, last_deal: "2026-08-01" }, cr, NOW)!;
  assert(isPaid(did), did.strength);
  assert(did.evidence[0].startsWith("Backed 2 Fintech companies"));
});

Deno.test("agnostic is stated, not evidence; unknown types need a record", () => {
  const ag = scoreCandidate({ ...base, sectors_focus: ["Sector agnostic"], countries_focus: ["KE"] }, cr, NOW)!;
  assertEquals(ag.stated, ["Says it invests across sectors", "No Fintech company, or one in a nearby sector, on record", "Says it invests in Kenya"]);
  assertEquals(ag.strength, "possible");
  assertEquals(scoreCandidate({ ...base, investor_type: "unknown", sectors_focus: ["Fintech"], countries_focus: ["KE"] }, cr, NOW), null);
  assert(scoreCandidate({ ...base, investor_type: "unknown", sectors_focus: ["Fintech"], countries_focus: ["KE"], port_total: 4, port_sector: 1 }, cr, NOW));
  assertEquals(scoreCandidate({ ...base, sectors_focus: ["Fintech"], countries_focus: ["KE"], open_to_pitches: false }, cr, NOW), null);
});

Deno.test("confirmed by the fund turns claims into evidence", () => {
  const c = scoreCandidate({ ...base, confirmed: true, sectors_focus: ["Fintech"], countries_focus: ["KE"], stages_focus: ["Seed"], ticket_min_usd: 100_000, ticket_max_usd: 1_000_000 }, cr, NOW)!;
  assert(c.evidence.includes("Confirmed by the fund: invests in Fintech"));
  assert(isPaid(c));
});

Deno.test("well-known names drop down; specialists rise", () => {
  const strong = { ...base, sectors_focus: ["Fintech"], countries_focus: ["KE"], port_sector: 2, port_country: 2, port_total: 20, last_deal: "2026-08-01" };
  assert(isWellKnown({ name: "Antler East Africa", port_total: 1, port_africa: 1 }));
  assert(isWellKnown({ name: "Y Combinator", port_total: 0, port_africa: 0 }));
  assert(!isWellKnown({ name: "Antlers Capital Partners", port_total: 1, port_africa: 0 }));
  assert(isWellKnown({ name: "Small Fund", port_total: 2, port_africa: 1, delivered_recent: 6 }));
  const known = [1, 2, 3].map((i) => ({ ...strong, id: `k${i}`, name: `Antler ${i}` }));
  const quiet = [1, 2, 3].map((i) => ({ ...strong, id: `q${i}`, name: `Quiet Fund ${i}`, port_sector: 1 }));
  const top = rank([...known, ...quiet], cr).slice(0, 4); // 3 quiet + 1 known; the rest of the known names fill in after
  assertEquals(top.filter((x) => x.well_known).length, 1);
  assertEquals(rank([...known, ...quiet], { ...cr, include_known: true }).slice(0, 3).every((x) => x.well_known), true);
  const spec = scoreCandidate({ ...strong, port_total: 5, port_sector: 3 }, cr, NOW)!;
  assert(spec.specialist && spec.evidence.some((e) => e.startsWith("Specialist: 3 of their 5")));
  assert(!scoreCandidate(strong, cr, NOW)!.specialist);
});

Deno.test("company duplicates are merged", () => {
  assertEquals(normCompany("Zipline International"), "zipline");
  assertEquals(normCompany("Twiga Foods Ltd."), "twiga foods");
  assertEquals(dedupeByName(["Zipline", "Zipline International", "Shuttlers"], (x) => x), ["Zipline", "Shuttlers"]);
  const c = scoreCandidate({ ...base, sectors_focus: ["logistics"], countries_focus: ["KE"], port_sector: 3, sector_examples: ["Shuttlers", "Zipline", "Zipline International"] }, { ...cr, sector: "Logistics" }, NOW)!;
  assert(c.evidence[0].includes("(Shuttlers, Zipline)"), c.evidence[0]);
});

Deno.test("fit warnings: raise vs stage and investor type, DNA verdict", () => {
  const w = fitWarnings({ ...cr, stage: "pre_seed", raise_usd: 1_500_000, kinds: ["angels"] }, { raise_ready: false, raise_why: "no customers yet", raise_before: "get 3 paying pilots" });
  assertEquals(w.length, 3);
  assert(w[0].includes("large raise for pre-seed"));
  assert(w[1].startsWith("Angels usually write small cheques"));
  assert(w[2].includes("no customers yet") && w[2].includes("3 paying pilots"));
  assertEquals(fitWarnings({ ...cr, raise_usd: 500_000 }), []);
  assert(fitWarnings({ ...cr, kinds: ["accelerator"], raise_usd: 400_000 })[0].startsWith("Accelerators"));
});

Deno.test("deep dive: quotes must be on the page", () => {
  const page = "We back “bold” founders building fintech infrastructure for East Africa. We invest $50k to $500k at pre-seed and seed.";
  const q = verifyQuotes({ quotes: ["We back \"bold\" founders building fintech infrastructure for East Africa.", "We lead every round we join and take a board seat.", "short"] }, page, "https://x.vc");
  assertEquals(q.length, 1);
  assertEquals(q[0].source, "https://x.vc");
});

Deno.test("deep dive: emails, apply links, tickets, stages", () => {
  const html = `<a href="mailto:pitch@x.vc">pitch</a> hello@x.vc someone@gmail.com logo@2x.png team@mail.x.vc`;
  assertEquals(siteEmails(html, "https://www.x.vc"), ["pitch@x.vc", "hello@x.vc", "team@mail.x.vc"]);
  assertEquals(applyLinks(["https://x.vc/about", "https://other.com/apply", "https://x.vc/apply-now"], "https://x.vc"), "https://x.vc/apply-now");
  assertEquals(parseTicket("We invest $50k to $500k in early-stage startups"), { min: 50_000, max: 500_000 });
  assertEquals(parseTicket("Tickets between US$1 and 5 million"), { min: 1_000_000, max: 5_000_000 });
  assertEquals(parseTicket("cheques of up to USD 250,000"), { min: null, max: 250_000 });
  assertEquals(parseTicket("we like founders"), { min: null, max: null });
  assertEquals(stagesIn("We invest at pre-seed and seed, sometimes Series A"), ["Pre-Seed", "Seed", "Series A"]);
  assertEquals(stagesIn("pre-seed only"), ["Pre-Seed"]);
});

Deno.test("a deal in the last 4 months counts more than an older one", () => {
  const cr: Criteria = { sector: "Fintech", stage: "seed", country: "KE", raise_usd: null, kinds: [], count: 5 };
  const now = new Date("2026-12-01").getTime();
  const c = { id: "r", slug: "r", name: "Recent Angels", investor_type: "angel_network", entity_kind: null, website: null, application_url: null, hq_country: "KE",
    countries_focus: ["KE"], sectors_focus: ["Fintech"], stages_focus: ["Seed"], ticket_min_usd: null, ticket_max_usd: null, is_impact: null,
    port_total: 3, port_sector: 2, port_country: 2, port_africa: 3, deals_total: 1, deals_stage: 1, avg_round_usd: null, contacts: 0,
    sector_examples: null, country_examples: null };
  const recent = scoreCandidate({ ...c, last_deal: "2026-10-01" }, cr, now)!;
  const older = scoreCandidate({ ...c, last_deal: "2026-01-01" }, cr, now)!;
  assert(recent.score > older.score);
  assert(recent.evidence.some((e) => e.startsWith("Invested in the last 4 months")));
  assert(older.evidence.some((e) => e.startsWith("Last deal")));
});

// ── Backers of companies like yours come first ─────────────────────────────
const lg: Criteria = { sector: "Logistics", stage: "pre_seed", country: "KE", raise_usd: 500_000, kinds: [], count: 10 };
const lori: Peer = { name: "Lori Systems", country: "KE", date: "2025-04-21", lead: true, source: "https://x/lori", near: false };
const leta: Peer = { name: "Leta", country: "KE", date: "2025-03-18", lead: false, source: null, near: false };
const sendy: Peer = { name: "Sendy", country: "KE", date: null, lead: false, source: null, near: true };

Deno.test("peer terms: sector words, nearby sectors, word starts only", () => {
  const t = peerTerms("Logistics");
  const core = new RegExp(t.core, "i"), near = new RegExp(t.near, "i");
  assert(core.test("Freight marketplace for truckers"));
  assert(core.test("last-mile delivery in Nairobi"));
  assert(!core.test("helps primary care clinics deliver better care"));
  assert(near.test("Electric motorcycle maker"));
  assertEquals(t.label, "mobility, e-commerce and distribution");
  assert(new RegExp(peerTerms("Healthtech").core, "i").test("Vaccine cold storage"));
  assert(new RegExp(peerTerms("Space tech").core, "i").test("space tech for farmers"));
  assertEquals(peerTerms("Space tech").near, "");
  assertEquals(pgRe("\\b(?:a|b\\b)"), "\\y(?:a|b\\y)");
  assert(new RegExp(countryRe("KE"), "i").test("based in Nairobi"));
  assertEquals(countryRe("XX"), "");
  assert(new RegExp(AFRICA_RE, "i").test("Lagos-based"));
});

Deno.test("peer lines read like a person wrote them", () => {
  assertEquals(monthYear("2025-09-02"), "Sep 2025");
  assertEquals(monthYear(null), null);
  assertEquals(peerLine(lori), "Lori Systems (Kenya, Apr 2025, led the round)");
  assertEquals(peerLine({ ...sendy, country: null }), "Sendy");
});

Deno.test("who backed Lori Systems and Leta beats a fund that only says logistics", () => {
  // A small fund in the Lori Systems round, with nothing else on record.
  const backer = scoreCandidate({ ...base, id: "fp", name: "FP Capital", port_total: 0, deals_total: 1, countries_focus: [], port_africa: 1,
    peer_n: 1, peer_recent: 1, peer_local: 1, peers: [lori], last_deal: "2025-04-21" }, lg, NOW)!;
  // Kenya-based, recent deals, "across sectors", but no logistics or nearby company (the Mercy Corps case).
  const sayer = scoreCandidate({ ...base, id: "mc", name: "Says Ventures", sectors_focus: ["Technology"], countries_focus: ["KE"], hq_country: "KE",
    port_total: 2, deals_total: 2, port_africa: 2, leads: 1, last_deal: "2026-11-01", stages_focus: ["Pre-Seed"], application_url: "https://a", contacts: 1 }, lg, NOW)!;
  assertEquals(backer.tier, 1);
  assertEquals(sayer.tier, 4);
  assert(isPaid(backer), backer.strength);
  assertEquals(sayer.strength, "possible");
  assertEquals(backer.evidence[0], "Backed 1 Logistics company like yours: Lori Systems (Kenya, Apr 2025, led the round)");
  assertEquals(backer.evidence[1], "That round was in the last 3 years");
  assertEquals(backer.evidence[2], "1 of them is in Kenya");
  assertEquals(rank([{ ...base, id: "mc", sectors_focus: ["Technology"], countries_focus: ["KE"], hq_country: "KE", port_total: 2, deals_total: 2, port_africa: 2, last_deal: "2026-11-01" },
    { ...base, id: "fp", deals_total: 1, port_africa: 1, peer_n: 1, peer_recent: 1, peer_local: 1, peers: [lori] }], lg)[0].id, "fp");
});

Deno.test("tiers: recent peers, older peers, nearby sectors, then claims", () => {
  const t1 = scoreCandidate({ ...base, id: "a", port_total: 4, port_africa: 3, peer_n: 2, peer_recent: 2, peer_local: 2, peers: [lori, leta] }, lg, NOW)!;
  const t2 = scoreCandidate({ ...base, id: "b", port_total: 9, port_africa: 5, peer_n: 1, peer_recent: 0, peer_local: 0, peers: [{ ...leta, country: "EG", date: "2020-01-01" }], sectors_focus: ["Logistics"], countries_focus: ["KE"] }, lg, NOW)!;
  const t3 = scoreCandidate({ ...base, id: "c", port_total: 6, port_africa: 4, near_n: 2, peers: [sendy], countries_focus: ["KE"] }, lg, NOW)!;
  const t4 = scoreCandidate({ ...base, id: "d", port_total: 30, port_africa: 10, sectors_focus: ["Logistics"], countries_focus: ["KE"], hq_country: "KE", last_deal: "2026-11-01" }, lg, NOW)!;
  assertEquals([t1.tier, t2.tier, t3.tier, t4.tier], [1, 2, 3, 4]);
  assertEquals(t1.evidence[1], "All of these rounds were in the last 3 years");
  assert(t3.evidence.some((e) => e === "Backs sectors next to yours (mobility, e-commerce and distribution): Sendy (Kenya)"), t3.evidence.join(" | "));
  // Order follows what they did, even when a claim-only fund scores higher on everything else.
  assertEquals([t4, t3, t2, t1].sort(byTier).map((x) => x.id), ["a", "b", "c", "d"]);
  assertEquals(t4.strength, "possible");
  assertEquals(scoreCandidate({ ...base, port_total: 4, port_africa: 3, peer_n: 1, peer_recent: 1, peer_local: 1, peers: [lori] }, { ...lg, years: 2 }, NOW)!.evidence[1], "That round was in the last 2 years");
});

Deno.test("one investment and nothing like yours is a guess, not a paid fit", () => {
  // The Viktoria case: one African company, one deal, "across sectors".
  const one = scoreCandidate({ ...base, sectors_focus: ["Sector agnostic"], countries_focus: ["KE"], port_total: 1, deals_total: 0, port_africa: 1, near_n: 1, peers: [sendy] }, lg, NOW)!;
  assertEquals(one.tier, 3);
  assertEquals(one.strength, "possible");
  assert(one.stated.includes("Only one investment on record"));
});

Deno.test("in your country beats elsewhere in Africa", () => {
  const ng: Criteria = { ...lg, sector: "Fintech", country: "NG" };
  const here = scoreCandidate({ ...base, id: "h", port_total: 5, port_africa: 3, peer_n: 1, peer_recent: 1, peer_local: 1,
    peers: [{ ...lori, name: "Pay Lagos", country: "NG" }] }, ng, NOW)!;
  const there = scoreCandidate({ ...base, id: "t", port_total: 5, port_africa: 3, peer_n: 2, peer_recent: 2, peer_local: 0,
    peers: [{ ...lori, name: "Pay Khartoum", country: "SD" }, { ...lori, name: "Pay Cape", country: "ZA" }] }, ng, NOW)!;
  assertEquals([there, here].sort(byTier).map((x) => x.id), ["h", "t"]);
});

Deno.test("a recent round elsewhere in Africa is the second tier when you picked a country", () => {
  const egypt = scoreCandidate({ ...base, port_total: 4, port_africa: 3, peer_n: 1, peer_recent: 1, peer_local: 0, peer_recent_local: 0,
    peers: [{ ...lori, name: "Turuq", country: "EG" }] }, lg, NOW)!;
  const kenya = scoreCandidate({ ...base, port_total: 4, port_africa: 3, peer_n: 1, peer_recent: 1, peer_local: 1, peer_recent_local: 1, peers: [lori] }, lg, NOW)!;
  const old = scoreCandidate({ ...base, port_total: 4, port_africa: 3, peer_n: 1, peer_recent: 0, peer_local: 1, peer_recent_local: 0, peers: [{ ...lori, date: "2019-01-01" }] }, lg, NOW)!;
  assertEquals([egypt.tier, kenya.tier, old.tier], [2, 1, 2]);
  assertEquals(scoreCandidate({ ...base, port_total: 4, port_africa: 3, peer_n: 1, peer_recent: 1, peers: [{ ...lori, country: "EG" }] }, { ...lg, country: "" }, NOW)!.tier, 1);
});

Deno.test("a sector tag ending in 'tech' is not sector-agnostic", () => {
  assertEquals(scoreCandidate({ ...base, sectors_focus: ["Healthtech"], countries_focus: ["KE"] }, cr, NOW), null);
  const tech = scoreCandidate({ ...base, sectors_focus: ["Technology"], countries_focus: ["KE"] }, cr, NOW);
  assert(tech?.stated.includes("Says it invests across sectors"));
  const agn = scoreCandidate({ ...base, sectors_focus: ["Sector agnostic"], countries_focus: ["KE"] }, cr, NOW);
  assert(agn !== null);
});
