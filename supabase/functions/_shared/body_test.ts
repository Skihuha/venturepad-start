import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import { BodyError, readJson } from "./body.ts";

function req(body: string, headers: Record<string, string> = {}): Request {
  return new Request("http://x/", { method: "POST", body, headers });
}

Deno.test("parses a normal JSON body", async () => {
  const b = await readJson(req(JSON.stringify({ a: 1 })));
  assertEquals(b, { a: 1 });
});

Deno.test("empty body becomes {}", async () => {
  assertEquals(await readJson(req("")), {});
});

Deno.test("rejects a body over the cap (by bytes read)", async () => {
  const big = JSON.stringify({ s: "x".repeat(2000) });
  const e = await assertRejects(() => readJson(req(big), 1000), BodyError);
  assertEquals((e as BodyError).status, 413);
  assertEquals((e as BodyError).code, "too_large");
});

Deno.test("rejects early on a too-large content-length header", async () => {
  const e = await assertRejects(
    () => readJson(req("{}", { "content-length": "5000000" }), 1_000_000),
    BodyError,
  );
  assertEquals((e as BodyError).status, 413);
});

Deno.test("rejects invalid JSON with 400", async () => {
  const e = await assertRejects(() => readJson(req("{not json")), BodyError);
  assertEquals((e as BodyError).status, 400);
  assertEquals((e as BodyError).code, "invalid_json");
});
