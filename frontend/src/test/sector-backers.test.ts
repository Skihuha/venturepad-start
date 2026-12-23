import { beforeEach, describe, expect, it } from "vitest";
import { nameList, rememberMatchStart, roundWhen, takeMatchStart } from "@/lib/sector-backers";

describe("who funds startups like mine", () => {
  beforeEach(() => localStorage.clear());
  it("sends a founder who signed up from it to Investor Match, once", () => {
    expect(takeMatchStart()).toBeNull();
    rememberMatchStart();
    expect(takeMatchStart()).toBe("/investor-agent");
    expect(takeMatchStart()).toBeNull();
  });
  it("forgets after a day", () => {
    localStorage.setItem("vp-start-match", String(Date.now() - 2 * 86_400_000));
    expect(takeMatchStart()).toBeNull();
  });
  it("writes names and months plainly", () => {
    expect(nameList(["Djamo"])).toBe("Djamo");
    expect(nameList(["Djamo", "Happy Pay", "littlefish"])).toBe("Djamo, Happy Pay and littlefish");
    expect(roundWhen("2026-07")).toBe("Jul 2026");
  });
});
