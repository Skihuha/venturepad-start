import { assert, assertEquals } from "jsr:@std/assert@1";
import { cleanCohort, isCohortHeadline } from "./cohorts.ts";

const text = `Lagos Startup Studio today announced that it has selected 3 startups for its third cohort. The Seed Lab Accelerator, run by
Lagos Startup Studio, picked FarmTrack, a Nigerian agritech helping farmers sell produce, PayLite from Ghana and MediKit. Each startup
receives $20,000 in equity-free funding. Judges included Jane Doe of Acme Ventures.`;

Deno.test("cohort headlines: programmes naming startups, not funding headlines", () => {
  assert(isCohortHeadline("Seed Lab selects 12 startups for its third cohort", true));
  assert(isCohortHeadline("Kenyan startups among winners of pan-African competition", false));
  assert(!isCohortHeadline("FarmTrack raises $2M seed round", true));
  assert(!isCohortHeadline("Ten startups selected for Berlin accelerator", false));   // no Africa word on a global site
  assert(!isCohortHeadline("Government announces new accelerator policy", true));    // no startups named
});

Deno.test("cleanCohort keeps named companies with their words", () => {
  const c = cleanCohort({
    is_cohort: true, programme: "Seed Lab Accelerator", organiser: "Lagos Startup Studio", kind: "accelerator", date: "2026-11-02",
    per_company_usd: 20000, evidence: "Each startup receives $20,000 in equity-free funding",
    companies: [
      { name: "FarmTrack", country: "ng", sector: "Agritech", one_liner: "helps farmers sell produce", result: "selected", quote: "FarmTrack, a Nigerian agritech helping farmers sell produce" },
      { name: "PayLite", country: "GH", result: "selected", quote: "words that are not there" },
      { name: "MediKit", result: "champion" },
      { name: "Ghost Co", result: "selected" },
      { name: "Acme Ventures", result: "selected" },
      { name: "Lagos Startup Studio", result: "selected" },
    ],
  }, text, null, "2026-12-20")!;
  assertEquals(c.programme, "Seed Lab Accelerator");
  assertEquals(c.per_company_usd, 20000);
  assertEquals(c.companies.map((x) => x.name), ["FarmTrack", "PayLite", "MediKit"]);
  assertEquals(c.companies[0].country, "NG");
  assertEquals(c.companies[1].quote, null);           // quote not in the article
  assertEquals(c.companies[2].result, "selected");    // unknown result
});

Deno.test("cleanCohort: no money without its words, nothing when not a cohort", () => {
  const c = cleanCohort({ is_cohort: true, programme: "Seed Lab Accelerator", per_company_usd: 50000, evidence: "each gets $50,000", companies: [{ name: "FarmTrack" }] }, text, "2026-11-01")!;
  assertEquals(c.per_company_usd, null);
  assertEquals(c.date, "2026-11-01");
  assertEquals(cleanCohort({ is_cohort: false, programme: "Seed Lab Accelerator", companies: [{ name: "FarmTrack" }] }, text, null), null);
  assertEquals(cleanCohort({ is_cohort: true, programme: "Made Up Programme", companies: [{ name: "FarmTrack" }] }, text, null), null);
});
