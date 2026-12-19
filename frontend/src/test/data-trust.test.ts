import { describe, expect, it } from "vitest";
import { checkReport } from "@/lib/data-trust";

describe("report an error", () => {
  it("needs a message of 3 to 1,000 characters", () => {
    expect(checkReport("  ", "")).toBe("Say what is wrong.");
    expect(checkReport("x".repeat(1001), "")).toMatch(/1,000/);
    expect(checkReport("The amount was $2M", "")).toBeNull();
  });
  it("takes only web links as sources", () => {
    expect(checkReport("Wrong lead", "javascript:alert(1)")).toMatch(/web link/);
    expect(checkReport("Wrong lead", "https://fund.example/news")).toBeNull();
  });
});
