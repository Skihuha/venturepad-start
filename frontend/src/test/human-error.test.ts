import { describe, it, expect } from "vitest";
import { humanDetail, isNetworkError, messageForStatus } from "@/lib/human-error";

describe("human errors", () => {
  it("replaces technical text", () => {
    expect(humanDetail("Request failed with status 502", 502)).toBe(messageForStatus(502));
    expect(humanDetail("JWT expired", 401)).toBe("Your sign-in has expired. Please sign in again.");
    expect(humanDetail('new row violates row-level security policy', 403)).toBe("You don't have access to this.");
  });
  it("keeps a real message", () => {
    expect(humanDetail("No deck reviews left in your package.", 402)).toBe("No deck reviews left in your package.");
  });
  it("spots network errors", () => {
    expect(isNetworkError(new TypeError("Failed to fetch"))).toBe(true);
    expect(isNetworkError(new Error("Load failed"))).toBe(true);
    expect(isNetworkError(new Error("Bad input"))).toBe(false);
  });
});
