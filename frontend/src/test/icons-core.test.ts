// The homepage, sign-in, Home and the app shell must find all their icons in glyphs-core.ts;
// one missing name would make every visitor download the other 150 KB of icons too.
import { describe, it, expect } from "vitest";
import * as core from "@/components/icons/glyphs-core";
import * as rest from "@/components/icons/glyphs";

const files = import.meta.glob(
  ["/src/App.tsx", "/src/pages/Index.tsx", "/src/pages/AuthPage.tsx", "/src/pages/DashboardPage.tsx", "/src/lib/feature-registry.ts", "/src/lib/tools.ts",
    "/src/components/*.tsx", "/src/components/{landing,ui,auth,g,layout,onboarding,dashboard}/*.tsx"],
  { query: "?raw", import: "default", eager: true },
) as Record<string, string>;

describe("icons that load with the app", () => {
  it("covers the shell (add missing names to CORE in scripts/icons/map.py)", () => {
    const missing: string[] = [];
    for (const [f, s] of Object.entries(files)) {
      for (const m of s.matchAll(/import \{([^}]*)\} from "@\/components\/icons"/g)) {
        for (const n of m[1].split(",").map((x) => x.trim().split(" as ")[0])) if (n in rest) missing.push(`${n} (${f})`);
      }
    }
    expect(Object.keys(files).length).toBeGreaterThan(20);
    expect(missing).toEqual([]);
  });
  it("has no icon in both files", () => {
    expect(Object.keys(core).filter((n) => n in rest)).toEqual([]);
  });
});
