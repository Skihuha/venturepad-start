import { assert, assertEquals } from "jsr:@std/assert@1";
import { pickRequestId, requestId, traced } from "./trace.ts";

/** Runs fn with console output captured. */
async function captured(fn: () => Promise<unknown>): Promise<Array<Record<string, unknown>>> {
  const lines: string[] = [];
  const keep = { log: console.log, warn: console.warn, error: console.error };
  console.log = console.warn = console.error = (m: string) => { lines.push(m); };
  try { await fn(); } finally { Object.assign(console, keep); }
  return lines.map((l) => JSON.parse(l));
}
const req = (h: Record<string, string> = {}) => new Request("https://x.test/functions/v1/a?token=secret", { headers: h });

Deno.test("the gateway's id wins, a malformed caller id is replaced", () => {
  assertEquals(pickRequestId(new Headers({ "sb-request-id": "01a29bcd-4bd0", "x-request-id": "caller-id-1" })), "01a29bcd-4bd0");
  assertEquals(pickRequestId(new Headers({ "x-request-id": "caller-id-1" })), "caller-id-1");
  assert(/^[0-9a-f-]{36}$/.test(pickRequestId(new Headers({ "x-request-id": "bad id {}" }))));
});

Deno.test("two requests at once keep their own ids", async () => {
  const h = traced(async () => { await new Promise((r) => setTimeout(r, 5)); return new Response(requestId()); });
  const [a, b] = await Promise.all([h(req({ "x-request-id": "request-aaa" })), h(req({ "x-request-id": "request-bbb" }))]);
  assertEquals([await a.text(), await b.text()], ["request-aaa", "request-bbb"]);
  assertEquals(a.headers.get("x-request-id"), "request-aaa");
  assertEquals(requestId(), null);
});

Deno.test("a throw becomes a JSON 500 with the id, and the log leaves out the query string", async () => {
  let res!: Response;
  const lines = await captured(async () => { res = await traced(() => { throw new Error("boom"); })(req({ "x-request-id": "request-ccc" })); });
  assertEquals(res.status, 500);
  assertEquals((await res.json()).request_id, "request-ccc");
  assertEquals(lines.map((l) => l.event), ["unhandled", "request_failed"]);
  assert(lines.every((l) => l.request_id === "request-ccc") && !JSON.stringify(lines).includes("secret"));
});

Deno.test("a healthy fast request logs nothing; a slow one logs a warning", async () => {
  assertEquals((await captured(async () => { await traced(() => new Response("ok"))(req()); })).length, 0);
  assertEquals((await captured(async () => { await traced(() => new Response("ok"), 0)(req()); }))[0].event, "request_slow");
});

Deno.test("streams, redirects and a function's own id pass through", async () => {
  assertEquals((await traced(() => Response.redirect("https://x.test/", 302))(req())).status, 302);
  assertEquals((await traced(() => new Response(null, { headers: { "x-request-id": "own" } }))(req())).headers.get("x-request-id"), "own");
});

Deno.test("every Edge Function is served through the tracer", async () => {
  const root = new URL("../", import.meta.url);
  const bare: string[] = [];
  for await (const e of Deno.readDir(root)) {
    if (!e.isDirectory || e.name.startsWith("_")) continue;
    let src = "";
    try { src = await Deno.readTextFile(new URL(`${e.name}/index.ts`, root)); } catch { continue; }
    if (/\bDeno\.serve\(/.test(src)) bare.push(e.name);
  }
  assertEquals(bare, []);
});
