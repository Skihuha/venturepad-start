import { describe, expect, it } from "vitest";
import { fromPriceUsd, isWaiting, needsPayment } from "@/lib/advisor-price";

describe("advisor fees", () => {
  it("shows only a price the advisor set", () => {
    expect(fromPriceUsd({ pricing: {}, packages: [] })).toBeNull();
    expect(fromPriceUsd({ pricing: { standard_usd: 0 }, packages: null })).toBeNull();
    expect(fromPriceUsd({ pricing: { standard_usd: 100 }, packages: [{ name: "Deck", price_usd: 60 }] })).toBe(60);
  });
  it("asks for money only after the advisor accepts", () => {
    expect(needsPayment({ status: "pending", price_usd: 100 })).toBe(false);
    expect(needsPayment({ status: "accepted", price_usd: 100, payment_status: "unpaid" })).toBe(true);
    expect(needsPayment({ status: "accepted", price_usd: 0 })).toBe(false);
    expect(needsPayment({ status: "accepted", price_usd: 100, payment_status: "held" })).toBe(false);
  });
  it("can be withdrawn only while waiting and unpaid", () => {
    expect(isWaiting({ status: "pending" })).toBe(true);
    expect(isWaiting({ status: "accepted" })).toBe(false);
    expect(isWaiting({ status: "pending", payment_status: "held" })).toBe(false);
  });
});
