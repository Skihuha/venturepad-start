import { assert, assertStringIncludes } from "jsr:@std/assert@1";
import { receiptEmail } from "./email.ts";

Deno.test("receipt email lists item, amount, reference and escapes", () => {
  const r = receiptEmail({ item: "Pitch <Pack>", amountKes: 300, reference: "vp_abc", paidAt: new Date("2026-12-09T10:00:00Z"), channel: "mobile_money" });
  assertStringIncludes(r.subject, "KES 300");
  assertStringIncludes(r.html, "Pitch &lt;Pack&gt;");
  assertStringIncludes(r.text, "Reference: vp_abc");
  assertStringIncludes(r.text, "Method: M-Pesa");
  assert(!r.html.includes("<Pack>"));
});
