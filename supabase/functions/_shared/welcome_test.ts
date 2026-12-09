import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { allowanceItems } from "./welcome.ts";
import { decisionEmail, welcomeEmail } from "./email.ts";

Deno.test("allowance items in order, singular and plural", () => {
  assertEquals(allowanceItems({ investor: 2, deck: 1, meeting: 1 }), ["1 deck review", "1 investor meeting", "2 investor profiles"]);
  assertEquals(allowanceItems(null), []);
});

Deno.test("founder welcome shows the gift and first step; advisor welcome explains review", () => {
  const f = welcomeEmail("Amina", "founder", { items: ["1 deck review"], endsAt: new Date("2026-12-25T10:00:00Z") });
  assertStringIncludes(f.subject, "free starter package");
  assertStringIncludes(f.html, "1 deck review");
  assertStringIncludes(f.text, "Founder DNA");
  const a = welcomeEmail("Joe", "advisor");
  assertStringIncludes(a.text, "within 48 hours");
  assertStringIncludes(decisionEmail("Joe", "advisor", true).subject, "approved");
});
