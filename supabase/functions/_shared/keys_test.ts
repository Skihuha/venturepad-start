import { assertEquals } from "jsr:@std/assert@1";
import { anonKey, serviceKey } from "./keys.ts";

Deno.test("new keys when present, old ones otherwise, and a switch back", () => {
  const names = ["SUPABASE_SECRET_KEYS", "SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_ANON_KEY", "USE_LEGACY_KEYS"];
  const before = names.map((n) => Deno.env.get(n));
  const set = (v: Record<string, string>) => { names.forEach((n) => Deno.env.delete(n)); Object.entries(v).forEach(([k, x]) => Deno.env.set(k, x)); };
  try {
    const old = { SUPABASE_SERVICE_ROLE_KEY: "old-service", SUPABASE_ANON_KEY: "old-anon" };
    set({}); assertEquals([serviceKey(), anonKey()], ["", ""]);
    set(old); assertEquals([serviceKey(), anonKey()], ["old-service", "old-anon"]);
    const both = { ...old, SUPABASE_SECRET_KEYS: '{"ci":"sb_secret_b","default":"sb_secret_a"}', SUPABASE_PUBLISHABLE_KEYS: '{"web":"sb_publishable_w"}' };
    set(both); assertEquals([serviceKey(), anonKey()], ["sb_secret_a", "sb_publishable_w"]);
    set({ ...both, USE_LEGACY_KEYS: "1" }); assertEquals([serviceKey(), anonKey()], ["old-service", "old-anon"]);
    for (const bad of ["", "not json", "[]", "{}", '{"default":5}', '{"default":"something-else"}']) {
      set({ ...old, SUPABASE_SECRET_KEYS: bad }); assertEquals(serviceKey(), "old-service", bad);
    }
  } finally { names.forEach((n, i) => before[i] === undefined ? Deno.env.delete(n) : Deno.env.set(n, before[i]!)); }
});
