import { describe, expect, it } from "vitest";
import { audienceFor, guessRoleGoal, rolePlan, toUserGoalRow, ROLE_GOALS, ROLE_STEPS } from "@/lib/role-goals";
import { firstOccurrence, googleSlotUrl, rrule, slotIcs, slotText } from "@/lib/practice";

describe("who answers which questions", () => {
  it("routes roles to audiences", () => {
    expect(audienceFor("founder")).toBe("founder");
    expect(audienceFor("advisor")).toBe("advisor");
    expect(audienceFor("investor", "VC")).toBe("investor");
    expect(audienceFor("investor", "Accelerator")).toBe("accelerator");
    expect(audienceFor("admin")).toBeNull();
  });
});

describe("plans", () => {
  it("every goal's steps exist", () => {
    for (const list of Object.values(ROLE_GOALS)) for (const g of list) for (const s of g.steps) expect(ROLE_STEPS[s]).toBeTruthy();
  });
  it("a saved thesis moves 'Your thesis' to the end", () => {
    expect(rolePlan("investor", "find_deals")).toEqual(["thesis", "fits", "deals"]);
    expect(rolePlan("investor", "find_deals", true)).toEqual(["fits", "deals", "thesis"]);
    expect(rolePlan("advisor", "nope")[0]).toBe("advisor_profile");
  });
  it("typed goals land on the nearest choice", () => {
    expect(guessRoleGoal("investor", "find co-investors for our seed deals")).toBe("find_coinvestors");
    expect(guessRoleGoal("accelerator", "investors for demo day")).toBe("demo_day");
    expect(guessRoleGoal("advisor", "earn from booked sessions")).toBe("paid_sessions");
    expect(guessRoleGoal("investor", "something else")).toBe("find_deals");
  });
  it("rows are trimmed and checked", () => {
    const r = toUserGoalRow("u", { audience: "investor", goal: "Bad Key!", goal_text: " x ", stage: "vc", win: null, win_text: null,
      heard_from: "linkedin", heard_from_text: null, practice_days: [5, 1, 1, 9], practice_time: "7pm" });
    expect(r.goal).toBe("find_deals");
    expect(r.goal_text).toBe("x");
    expect(r.practice_days).toEqual([1, 5]);
    expect(r.practice_time).toBeNull();
  });
});

describe("the calendar slot", () => {
  // Tuesday 2026-12-22 10:00 Nairobi = 07:00 UTC
  const now = new Date("2026-12-22T07:00:00Z");
  it("finds the next practice day in Nairobi time", () => {
    expect(firstOccurrence([1, 3, 5], "19:00", now).start).toBe("20261223T190000");
    expect(firstOccurrence([2], "19:00", now).start).toBe("20261222T190000");
    expect(firstOccurrence([2], "09:00", now).start).toBe("20261229T090000");
  });
  it("repeats 3 times a week", () => {
    expect(rrule([5, 1, 3])).toBe("RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR");
  });
  it("builds a Google Calendar link and an .ics file", () => {
    const s = { title: "Pitch practice", details: "20 minutes", url: "https://x.test/simulation", days: [1, 3, 5], time: "19:00", minutes: 20 };
    const g = new URL(googleSlotUrl(s, now));
    expect(g.searchParams.get("dates")).toBe("20261223T190000/20261223T192000");
    expect(g.searchParams.get("ctz")).toBe("Africa/Nairobi");
    expect(g.searchParams.get("recur")).toBe("RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR");
    const ics = slotIcs(s, "p1", now);
    expect(ics).toContain("DTSTART;TZID=Africa/Nairobi:20261223T190000");
    expect(ics).toContain("RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR");
  });
  it("reads back as words", () => {
    expect(slotText([5, 1, 3], "19:00")).toBe("Mon, Wed and Fri at 19:00");
    expect(slotText([], "19:00")).toBeNull();
  });
});
