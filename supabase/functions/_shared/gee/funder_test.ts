import { assertEquals } from "jsr:@std/assert@1";
import { checkFunder, isFormHost } from "./funder.ts";

const rows = [
  { kind: "opportunity" as const, name: "Savanna Grant", urls: ["https://savannafund.org/grants", "https://airtable.com/appX/shrREAL"] },
  { kind: "investor" as const, name: "Lake Capital", urls: ["https://www.lakecap.africa"] },
  { kind: "analysed" as const, name: "Acme Prize", urls: ["https://acmeprize.com/apply"] },
];

Deno.test("form builder hosts", () => {
  assertEquals(isFormHost("airtable.com"), true);
  assertEquals(isFormHost("acme.typeform.com"), true);
  assertEquals(isFormHost("savannafund.org"), false);
});

Deno.test("the exact apply link on a form builder is known; another form there isn't", () => {
  assertEquals(checkFunder("https://airtable.com/appX/shrREAL?prefill=1", null, rows).status, "known");
  const fake = checkFunder("https://airtable.com/appEvil/shrFAKE", null, rows);
  assertEquals(fake.status, "unknown");
  assertEquals(fake.note.includes("Anyone can make a form on airtable.com"), true);
});

Deno.test("a funder's own site, and a form embedded in it, are known", () => {
  assertEquals(checkFunder("https://savannafund.org/apply", null, rows).name, "Savanna Grant");
  const emb = checkFunder("https://airtable.com/appY/shrOther", "https://savannafund.org/apply", rows);
  assertEquals(emb.status, "known");
  assertEquals(emb.destination, "airtable.com (a form inside savannafund.org)");
  assertEquals(checkFunder("https://apply.lakecap.africa/form", null, rows).name, "Lake Capital");
});

Deno.test("a page analysed before is 'seen', anything else unknown", () => {
  assertEquals(checkFunder("https://acmeprize.com/apply/step-2", null, rows).status, "seen");
  assertEquals(checkFunder("https://random-grant.example/apply", null, rows).status, "unknown");
});
