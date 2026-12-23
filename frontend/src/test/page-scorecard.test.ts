// Every page has a row in config/page-scorecard.ts; old addresses that only forward don't.
import { describe, expect, it } from "vitest";
import app from "@/App.tsx?raw";
import { PAGES } from "@/config/page-scorecard";
import { PARKED } from "@/lib/mvp";

const routes = [...app.matchAll(/<Route\s+path="([^"]+)"\s+element=\{(.*)\}\s*\/>/g)]
  .filter(([, path, el]) => !path.includes("*") && !(path in PARKED) && !/^<(Navigate|RedirectTo)/.test(el))
  .map(([, path]) => path);

describe("page scorecard", () => {
  it("finds the routes", () => expect(routes.length).toBeGreaterThan(40));
  it("has a row for every page", () => expect(routes.filter((r) => !PAGES.some((p) => p.path === r))).toEqual([]));
  it("has no rows for pages that are gone, and none twice", () => {
    expect(PAGES.filter((p) => !routes.includes(p.path)).map((p) => p.path)).toEqual([]);
    expect(new Set(PAGES.map((p) => p.path)).size).toBe(PAGES.length);
  });
});
