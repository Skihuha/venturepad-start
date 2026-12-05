import { describe, expect, it } from "vitest";
import { rerouteAuthCallback } from "@/lib/auth-redirect";

function fake(href: string) {
  const u = new URL(href);
  const calls: string[] = [];
  const loc = { pathname: u.pathname, search: u.search, hash: u.hash } as Location;
  const hist = { state: null, replaceState: (_s: unknown, _t: string, url: string) => calls.push(url) } as unknown as History;
  return { loc, hist, calls };
}

describe("rerouteAuthCallback", () => {
  it("moves /?auth=callback#tokens to /auth/callback, keeping the token fragment", () => {
    const { loc, hist, calls } = fake("https://x.app/?auth=callback#access_token=abc&refresh_token=def&type=bearer");
    expect(rerouteAuthCallback(loc, hist)).toBe(true);
    expect(calls).toEqual(["/auth/callback#access_token=abc&refresh_token=def&type=bearer"]);
  });
  it("keeps other query params (e.g. PKCE ?code=, or provider errors)", () => {
    const { loc, hist, calls } = fake("https://x.app/?auth=callback&code=xyz");
    rerouteAuthCallback(loc, hist);
    expect(calls).toEqual(["/auth/callback?code=xyz"]);
  });
  it("leaves every other URL alone", () => {
    for (const href of ["https://x.app/", "https://x.app/?ref=abc", "https://x.app/dashboard?auth=callback"]) {
      const { loc, hist, calls } = fake(href);
      expect(rerouteAuthCallback(loc, hist)).toBe(false);
      expect(calls).toEqual([]);
    }
  });
});

import { appUrl, dataroomTokenFrom, dataroomUrl, rerouteDeepLink } from "@/lib/auth-redirect";

describe("deep links through the home page", () => {
  it("builds investor and app links on the home page", () => {
    expect(dataroomUrl("abc123DEF_-x", "https://x.app")).toBe("https://x.app/?d=abc123DEF_-x");
    expect(appUrl("/project?tab=activity&link=1", "https://x.app")).toBe("https://x.app/?to=%2Fproject%3Ftab%3Dactivity%26link%3D1");
  });
  it("reads a valid data room token only", () => {
    expect(dataroomTokenFrom("?d=899ed1aa00112233445566778899aabb")).toBe("899ed1aa00112233445566778899aabb");
    expect(dataroomTokenFrom("?d=<script>")).toBeNull();
    expect(dataroomTokenFrom("?x=1")).toBeNull();
  });
  it("moves /?to=/path to the path, keeping its query and other params", () => {
    const { loc, hist, calls } = fake("https://x.app/?to=%2Fproject%3Ftab%3Dactivity%26link%3D1&utm=mail");
    expect(rerouteDeepLink(loc, hist)).toBe(true);
    expect(calls).toEqual(["/project?tab=activity&link=1&utm=mail"]);
  });
  it("never leaves the site", () => {
    for (const to of ["//evil.com/x", "https://evil.com", "/\\evil.com", "javascript:alert(1)", "dashboard"]) {
      const { loc, hist, calls } = fake(`https://x.app/?to=${encodeURIComponent(to)}`);
      rerouteDeepLink(loc, hist);
      for (const c of calls) expect(c.startsWith("/") && !c.startsWith("//") && !c.startsWith("/\\")).toBe(true);
    }
  });
  it("leaves other URLs alone", () => {
    const { loc, hist, calls } = fake("https://x.app/dashboard?to=/x");
    expect(rerouteDeepLink(loc, hist)).toBe(false);
    expect(calls).toEqual([]);
  });
});
