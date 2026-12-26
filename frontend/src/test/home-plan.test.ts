import { describe, expect, it } from "vitest";
import { homeNext, homeWeek, whenText, type WeekInput } from "@/lib/home-plan";
import type { FixItem } from "@/lib/fix-first";
import { byJob } from "@/lib/nav-groups";
import { FEATURE_REGISTRY } from "@/lib/feature-registry";

const fix = (o: Partial<FixItem> = {}): FixItem => ({ id: "f", title: "Your market", detail: "Slide 4", why: "It came up twice.", sources: ["deck"], href: "/deck/review", cta: "Open Deck Doctor", points: 60, ...o });
const tool = { key: "investors", label: "Who do I start with?", why: "Investor Match", href: "/investor-agent", cta: "Open the Investor Match" };

describe("Home: do this next", () => {
  it("a gap found in both the deck and practice comes before another tool, which waits behind it", () => {
    const n = homeNext(tool, [fix({ sources: ["sim", "deck"] })]);
    expect(n).toMatchObject({ kind: "fix", title: "Your market", then: { label: tool.cta, href: tool.href } });
  });
  it("a gap found once doesn't: the plan's next tool does", () => expect(homeNext(tool, [fix()])).toMatchObject({ kind: "tool", title: tool.label }));
  it("with every tool used, the biggest gap; with nothing left, nothing", () => {
    expect(homeNext(null, [fix()])).toMatchObject({ kind: "fix", then: undefined });
    expect(homeNext(null, [])).toBeNull();
  });
});

const base: WeekInput = { today: "2026-12-26", followUps: [], deadlines: [], checks: [], open: [], practice: null };
describe("Home: this week", () => {
  it("says days the way people do, across a year end", () => {
    expect(whenText("2026-12-26", "2026-12-26")).toBe("Today");
    expect(whenText("2026-12-26", "2026-12-27")).toBe("Tomorrow");
    expect(whenText("2026-12-26", "2026-12-31")).toBe("Thu 31 Dec");
    expect(whenText("2026-12-26", "2027-01-14")).toBe("14 Jan");
    expect(whenText("2026-12-26", "2026-12-20")).toBe("Due 20 Dec");
  });
  it("overdue and today, then new and unfinished, then the days ahead, then later", () => {
    const rows = homeWeek({ ...base,
      followUps: [{ id: "1", name: "Late", due: "2026-12-20" }, { id: "2", name: "Now", due: "2026-12-26" }, { id: "3", name: "Soon", due: "2026-12-30" }],
      deadlines: [{ id: "a", title: "Grant", deadline: "2026-12-28", href: "https://x.org" }, { id: "b", title: "Far", deadline: "2027-02-01", href: "/opportunities" }, { id: "c", title: "Rolling", deadline: null, href: "/opportunities" }],
      checks: [{ id: "k", title: "2 new calls fit", body: "", link: "/opportunities", seen_at: null }],
      practice: { date: "2026-12-29", time: "19:00" } });
    expect(rows.map((r) => r.id)).toEqual(["f-1", "f-2", "k", "d-a", "practice", "f-3", "d-b", "d-c"]);
    expect(rows.filter((r) => r.urgent).map((r) => r.id)).toEqual(["f-1", "d-a"]);
    expect(rows.filter((r) => r.group === "later").map((r) => r.id)).toEqual(["d-b", "d-c"]);
  });
  it("is empty when nothing is due", () => expect(homeWeek(base)).toEqual([]));
});

describe("The menu by job", () => {
  it("places every founder tool once, none under Other", () => {
    const items = FEATURE_REGISTRY.filter((f) => f.href !== "/dashboard");
    const g = byJob(items);
    expect(g.flatMap((x) => x.items).length).toBe(items.length);
    expect(g.map((x) => x.title)).not.toContain("Other");
  });
});
