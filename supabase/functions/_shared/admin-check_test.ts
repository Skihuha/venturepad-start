import { assertEquals } from "jsr:@std/assert@1";
import { tokenAal } from "./admin-check.ts";

const tok = (payload: unknown) => `Bearer x.${btoa(JSON.stringify(payload)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_")}.sig`;

Deno.test("tokenAal reads the aal claim", () => {
  assertEquals(tokenAal(tok({ sub: "u", aal: "aal2" })), "aal2");
  assertEquals(tokenAal(tok({ sub: "u" })), "aal1");
  assertEquals(tokenAal("Bearer nonsense"), "aal1");
  assertEquals(tokenAal(null), "aal1");
});
