import { describe, expect, it } from "vitest";
import { freshLoadUrl, mayReloadForChunk } from "@/lib/app-version";

describe("reload after a release", () => {
  it("goes through /?to= for any page but home", () => {
    expect(freshLoadUrl("/")).toBe("/");
    expect(freshLoadUrl("/?d=abc")).toBe("/?d=abc");
    expect(freshLoadUrl("/simulation")).toBe("/?to=%2Fsimulation");
    expect(freshLoadUrl("/deck/review?x=1")).toBe("/?to=%2Fdeck%2Freview%3Fx%3D1");
  });
  it("reloads at most once every 30 seconds, so a real outage can't loop", () => {
    expect(mayReloadForChunk(100_000, null)).toBe(true);
    expect(mayReloadForChunk(100_000, 90_000)).toBe(false);
    expect(mayReloadForChunk(100_000, 60_000)).toBe(true);
  });
});
