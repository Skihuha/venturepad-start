import { describe, it, expect } from "vitest";
import { nearestRoute } from "@/pages/NotFound";

const routes = ["/", "/dashboard", "/market-intelligence", "/market-intelligence/graph", "/admin/dashboard", "/prompts"];

describe("404 → nearest existing page", () => {
  it("trims the path back to the closest real route", () => {
    expect(nearestRoute("/market-intelligence/foo/bar", true, routes)).toBe("/market-intelligence");
    expect(nearestRoute("/admin/dashboard/oops", true, routes)).toBe("/admin/dashboard");
  });
  it("falls back to the dashboard when signed in, home when not", () => {
    expect(nearestRoute("/no-such-page", true, routes)).toBe("/dashboard");
    expect(nearestRoute("/no-such-page", false, routes)).toBe("/");
  });
});
