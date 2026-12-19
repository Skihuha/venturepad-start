import { describe, expect, it } from "vitest";
import { rate, usd } from "@/lib/investor-insights";

describe("insight formatting", () => {
  it("rates always carry n", () => {
    expect(rate(3, 7)).toBe("3 of 7 (43%)");
    expect(rate(0, 0)).toBeNull();
  });
  it("dollar amounts", () => {
    expect(usd(1500000)).toBe("$1.5M");
    expect(usd(2000000000)).toBe("$2B");
    expect(usd(25000)).toBe("$25K");
    expect(usd(null)).toBe("undisclosed");
  });
});
