import { assertEquals } from "jsr:@std/assert@1";
import { ownVaultPath } from "./vault-path.ts";

Deno.test("only paths in the owner's own folder pass", () => {
  const a = "11111111-1111-1111-1111-111111111111", b = "22222222-2222-2222-2222-222222222222";
  assertEquals(ownVaultPath(a, `${a}/deck.pdf`), true);
  assertEquals(ownVaultPath(a, `${a}/renders/f/v1/p1-lg`), true);
  for (const p of [`${b}/deck.pdf`, `${a}/../${b}/deck.pdf`, `${a}/x/../../${b}/d`, `${a}//x`, `${a}/%2e%2e/${b}/x`, `${a}\\..\\${b}`, `${a}`, `${a}x/deck.pdf`, "", null, undefined, 4]) {
    assertEquals(ownVaultPath(a, p), false, String(p));
  }
  assertEquals(ownVaultPath("", "/x"), false);
  assertEquals(ownVaultPath(null, "null/x"), false);
});
