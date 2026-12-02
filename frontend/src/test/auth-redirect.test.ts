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
