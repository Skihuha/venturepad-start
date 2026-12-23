import { beforeEach, describe, expect, it } from "vitest";
import { rememberMatchStart, takeMatchStart } from "@/lib/match-start";

describe("homepage button → sign up or log in → Investor Match", () => {
  beforeEach(() => localStorage.clear());
  it("opens Investor Match once", () => {
    expect(takeMatchStart()).toBeNull();
    rememberMatchStart();
    expect(takeMatchStart()).toBe("/investor-agent");
    expect(takeMatchStart()).toBeNull();
  });
  it("forgets after a week", () => {
    localStorage.setItem("vp-start-match", String(Date.now() - 8 * 86_400_000));
    expect(takeMatchStart()).toBeNull();
  });
});
