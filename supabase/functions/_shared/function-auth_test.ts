import { assert } from "jsr:@std/assert@1";

// Every Edge Function runs with verify_jwt = false (user tokens are ES256), so each one must
// check its caller itself (review 2026-12, B7). A new function fails this test until it
// checks a user, an admin, the cron secret, or is listed below with what it checks instead.
const OTHER_CHECKS: Record<string, string> = {
  "data-api": "data licence API keys (data_api_resolve)",
  "email-prefs": "the signed unsubscribe token in the link",
};
const MARKERS = /auth\.getUser|authenticateScheduledRequest|isAdminSession/;

Deno.test("every Edge Function checks who is calling", async () => {
  const root = new URL("../", import.meta.url);
  const missing: string[] = [];
  for await (const e of Deno.readDir(root)) {
    if (!e.isDirectory || e.name.startsWith("_")) continue;
    let src = "";
    try { src = await Deno.readTextFile(new URL(`${e.name}/index.ts`, root)); } catch { continue; }
    // A function may check in a helper file of its own folder.
    for await (const f of Deno.readDir(new URL(`${e.name}/`, root))) {
      if (f.isFile && f.name.endsWith(".ts") && f.name !== "index.ts") src += await Deno.readTextFile(new URL(`${e.name}/${f.name}`, root));
    }
    if (!MARKERS.test(src) && !OTHER_CHECKS[e.name]) missing.push(e.name);
  }
  assert(missing.length === 0, `no caller check in: ${missing.join(", ")}`);
});

Deno.test("functions listed as checking something else really do", async () => {
  const root = new URL("../", import.meta.url);
  assert(/data_api_resolve/.test(await Deno.readTextFile(new URL("data-api/index.ts", root))));
  assert(/token/i.test(await Deno.readTextFile(new URL("email-prefs/index.ts", root))));
});
