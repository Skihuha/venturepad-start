import { assertEquals } from "jsr:@std/assert@1";
import { advisorPriceUsd, kenyanPhone, reversalFrom, validSignature } from "./payments-core.ts";

Deno.test("kenyan phone normalises", () => {
  assertEquals(kenyanPhone("0712 345 678"), "+254712345678");
  assertEquals(kenyanPhone("+254 712-345-678"), "+254712345678");
  assertEquals(kenyanPhone("254112345678"), "+254112345678");
  assertEquals(kenyanPhone("712345678"), "+254712345678");
  assertEquals(kenyanPhone("0812345678"), null);
  assertEquals(kenyanPhone("12345"), null);
  assertEquals(kenyanPhone(undefined), null);
});

Deno.test("advisor price comes from the profile, not the browser", () => {
  const p = { pricing: { standard_usd: 100 }, packages: [{ name: "Deck teardown", price_usd: 60 }] };
  assertEquals(advisorPriceUsd(p, "Pitch Deck Audit", "standard"), 100);
  assertEquals(advisorPriceUsd(p, "Deck teardown", "fast"), 90);
  assertEquals(advisorPriceUsd(p, "Deck teardown", "express"), 150);
  assertEquals(advisorPriceUsd({ pricing: {}, packages: [] }, "x", "standard"), 150);
  assertEquals(advisorPriceUsd(p, "x", "bogus"), 100);
});

Deno.test("paystack signature", async () => {
  const raw = '{"event":"charge.success"}';
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode("sk_test_x"), { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
  const sig = Array.from(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw))), (b) => b.toString(16).padStart(2, "0")).join("");
  assertEquals(await validSignature(raw, sig, "sk_test_x"), true);
  assertEquals(await validSignature(raw + " ", sig, "sk_test_x"), false);
  assertEquals(await validSignature(raw, sig, "sk_test_y"), false);
  assertEquals(await validSignature(raw, "abc", "sk_test_x"), false);
});

Deno.test("reversalFrom maps refund and dispute webhooks", () => {
  assertEquals(reversalFrom({ event: "refund.processed", data: { transaction: { reference: "vp_1" } } }), { reference: "vp_1", kind: "refund" });
  assertEquals(reversalFrom({ event: "charge.dispute.create", data: { transaction: { reference: "vp_2" } } }), { reference: "vp_2", kind: "dispute" });
  assertEquals(reversalFrom({ event: "charge.dispute.resolve", data: { transaction: { reference: "vp_3" }, resolution: "declined" } })?.kind, "dispute_won");
  assertEquals(reversalFrom({ event: "charge.dispute.resolve", data: { transaction: { reference: "vp_3" }, resolution: "merchant-accepted" } })?.kind, "dispute_lost");
  assertEquals(reversalFrom({ event: "charge.success", data: { reference: "vp_4" } }), null);
  assertEquals(reversalFrom({ event: "refund.processed", data: {} }), null);
});
