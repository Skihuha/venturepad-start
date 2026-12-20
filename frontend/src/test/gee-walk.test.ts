import { describe, it, expect } from "vitest";
import { tourStops, firstVisitStop } from "@/lib/gee-walk";
import { GEE_ANCHORS } from "@/content/gee-anchors";
import { G_TOOL_INTRO } from "@/content/g-copy";
import type { ToolSlug } from "@/lib/tools";

const keys = (s: { keys: string[] }[]) => s.map((x) => x.keys[0]);

describe("Show me around", () => {
  it("founders without a goal: Home, the tools, funding, the Vault, then Gee chat", () => {
    expect(keys(tourStops({ role: "founder", phone: false }))).toEqual(["nav-dashboard", "nav-agents", "nav-opportunities", "nav-vault", "venture-chat"]);
  });
  it("a grant founder sees Funding before the tools, with their plan named", () => {
    const s = tourStops({ role: "founder", phone: false, goal: { goal: "grant", win_30d: "shortlist_calls" } });
    expect(keys(s).slice(0, 2)).toEqual(["nav-dashboard", "nav-opportunities"]);
    expect(s[1].text).toContain("Your plan uses Funding calls.");
  });
  it("a raise-next founder after a data room sees the Vault right after Home", () => {
    expect(keys(tourStops({ role: "founder", phone: false, goal: { goal: "raise_next", win_30d: "data_room" } }))[1]).toBe("nav-vault");
  });
  it("phones use the tab bar", () => {
    const k = keys(tourStops({ role: "founder", phone: true, goal: { goal: "termsheet", win_30d: "advisor_check" } }));
    expect(k[0]).toBe("m-tab-home");
    expect(k.every((x) => x.startsWith("m-tab-") || x === "venture-chat")).toBe(true);
    expect(k[1]).toBe("m-tab-more"); // advisors live under More on phones
  });
  it("advisors and investors get their own menus and a welcome", () => {
    const a = tourStops({ role: "advisor", phone: false });
    expect(keys(a)).toEqual(["nav-my-panel", "nav-insights", "nav-market-intel", "venture-chat"]);
    expect(a[0].text.startsWith("Welcome.")).toBe(true);
    expect(keys(tourStops({ role: "investor", phone: false }))).toEqual(["nav-investor-home", "nav-market-deals", "nav-market-trends", "nav-market-coinvestors", "venture-chat"]);
  });
  it("never more than five stops, every stop has a line and right-click notes", () => {
    for (const role of ["founder", "advisor", "investor"]) for (const phone of [true, false]) {
      const s = tourStops({ role, phone, goal: role === "founder" ? { goal: "raise_first", win_30d: "first_meetings" } : null });
      expect(s.length).toBeLessThanOrEqual(5);
      for (const st of s) { expect(st.text.length).toBeGreaterThan(10); expect(GEE_ANCHORS[st.keys[0]], st.keys[0]).toBeTruthy(); }
    }
  });
});

describe("First visit to a tool", () => {
  it("goes to the control that starts the tool, with the tool's opening line", () => {
    expect(firstVisitStop("deck-doctor")).toEqual({ keys: ["deck-upload", "deck-file"], text: G_TOOL_INTRO["deck-doctor"] });
    expect(firstVisitStop("vault")).toBeNull(); // no single start control: the line shows at the top
  });
  it("every start control has right-click notes too", () => {
    for (const slug of ["founder-dna", "deck-doctor", "simulator", "investor-agent", "deal-room", "funding", "crm"] as ToolSlug[]) {
      for (const k of firstVisitStop(slug)!.keys) expect(GEE_ANCHORS[k], k).toBeTruthy();
    }
  });
});
