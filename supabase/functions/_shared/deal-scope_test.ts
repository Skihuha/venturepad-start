import { assert, assertEquals } from "jsr:@std/assert@1";
import { cleanScopes, countryNamed, scopePrompt, type ScopeRow } from "./deal-scope.ts";

const row = (id: string, over: Partial<ScopeRow> = {}): ScopeRow => ({
  id, company: "Acme Pay", website: null, description: "Lagos-based payments startup", sectors: ["Fintech"], country: null,
  round_label: "Seed", stage: "Seed", instrument: null, amount_usd: 2_000_000, date_announced: "2025-05-01",
  investors: "Fund One", words: "Acme Pay raised $2 million", source_url: "https://example.com/a", ...over,
});

Deno.test("keeps only ids from the batch and the three scopes", () => {
  const rows = [row("11111111-1111-1111-1111-111111111111"), row("22222222-2222-2222-2222-222222222222", { company: "Big Refinery" })];
  const out = cleanScopes({ rounds: [
    { id: rows[0].id, scope: "startup", sure: true, reason: "A seed round" },
    { id: rows[1].id, scope: "out_of_scope", sure: true, reason: "Project finance for a refinery" },
    { id: "33333333-3333-3333-3333-333333333333", scope: "exit", sure: true },
    { id: rows[0].id, scope: "exit", sure: true },
    { id: rows[1].id, scope: "maybe" },
  ] }, rows);
  assertEquals(out.length, 2);
  assertEquals(out[0].scope, "startup");
  assertEquals(out[1].scope, "out_of_scope");
  assertEquals(out[1].sure, true);
});

Deno.test("a country only when the round's own text names it, and only if none is on file", () => {
  const rows = [row("11111111-1111-1111-1111-111111111111"), row("22222222-2222-2222-2222-222222222222", { country: "KE" }),
    row("44444444-4444-4444-4444-444444444444", { description: "A payments startup" , words: null })];
  const out = cleanScopes({ rounds: rows.map((r) => ({ id: r.id, scope: "startup", country: "NG" })) }, rows);
  assertEquals(out[0].country, "NG");     // "Lagos-based" in the description
  assertEquals(out[1].country, null);     // already has one
  assertEquals(out[2].country, null);     // nothing says Nigeria
});

Deno.test("country names match whole words", () => {
  assert(countryNamed("KE", "A Nairobi-based lender"));
  assert(!countryNamed("ML", "Smallholder farmers"));
  assert(countryNamed("ZA", "Cape Town fintech"));
});

Deno.test("the prompt fences the rounds", () => {
  const p = scopePrompt([row("11111111-1111-1111-1111-111111111111")]);
  assert(p.user.includes("untrusted"));
  assert(p.user.includes("Acme Pay"));
  assert(p.system.includes("out_of_scope"));
});
