import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { footerFor } from "./mailer.ts";

Deno.test("essential emails have no unsubscribe header", () => {
  const f = footerFor("essential", "tok");
  assertEquals(f.headers, {});
  assert(!f.html.includes("Stop"));
});

Deno.test("switchable emails carry one-click unsubscribe for their kind", () => {
  Deno.env.set("SUPABASE_URL", "https://x.supabase.co");
  const f = footerFor("weekly", "11111111-1111-1111-1111-111111111111");
  assertEquals(f.headers["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click");
  assertStringIncludes(f.headers["List-Unsubscribe"], "https://x.supabase.co/functions/v1/email-prefs?t=11111111-1111-1111-1111-111111111111&c=weekly");
  assertStringIncludes(f.html, "Stop the weekly market email");
  assertStringIncludes(f.text, "Email settings:");
});
