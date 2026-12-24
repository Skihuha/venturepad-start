import { beforeEach, describe, expect, it } from "vitest";
import { agoWords, currentCohort, forgetJoin, joinPath, localInput, milestoneLink, type MyCohort, parseInvites, rememberJoin, type Report, reportCsv, tokenIn } from "@/lib/cohort";
import { mailto, needs, type GeeTask } from "@/lib/gee-tasks";
import { portalNav } from "@/lib/portal-nav";
import { sortStartups } from "@/pages/portal/Startups";

const T = "a".repeat(64);
describe("invite link", () => {
  beforeEach(() => localStorage.clear());
  it("only takes a full token from the address", () => { expect(tokenIn(`#${T}`)).toBe(T); expect(tokenIn("#abc")).toBeNull(); expect(tokenIn(`#${T}/../x`)).toBeNull(); });
  it("waits on the device until answered, a week at most", () => {
    rememberJoin(T); expect(joinPath()).toBe(`/join#${T}`); expect(joinPath()).toBe(`/join#${T}`);
    forgetJoin(); expect(joinPath()).toBeNull();
    localStorage.setItem("vp-join", JSON.stringify({ token: T, at: Date.now() - 8 * 86_400_000 })); expect(joinPath()).toBeNull();
    localStorage.setItem("vp-join", JSON.stringify({ token: "../evil", at: Date.now() })); expect(joinPath()).toBeNull();
  });
});
describe("pasted invites", () => {
  it("reads commas, tabs and semicolons, skips a header, finds the email anywhere", () => {
    expect(parseInvites("Email, Startup, Name\na@b.co, PesaFlow, Amina Yusuf\n\nKilimo\tc@d.co\tBrian O\ne@f.co;Solar;"))
      .toEqual([{ email: "a@b.co", startup: "PesaFlow", name: "Amina Yusuf" }, { email: "c@d.co", startup: "Kilimo", name: "Brian O" }, { email: "e@f.co", startup: "Solar", name: "" }]);
  });
  it("keeps a bad line so it can be shown, instead of dropping it", () => expect(parseInvites("not-an-email, X")[0].email).toBe("not-an-email"));
});
describe("which cohort", () => {
  const c = (id: string, role: string, status: string) => ({ id, role, status, start_date: "2026-10-01" }) as MyCohort;
  it("prefers a running one, and keeps founder and team roles apart", () => {
    const l = [c("old", "founder", "ended"), c("now", "founder", "live"), c("hub", "admin", "live"), c("gone", "founder", "archived")];
    expect(currentCohort(l)?.id).toBe("now"); expect(currentCohort(l, true)?.id).toBe("hub"); expect(currentCohort([c("gone", "founder", "archived")])).toBeNull();
  });
  it("mentors get no People or Report", () => { const s = portalNav("x", "mentor").map((n) => n.section); expect(s).not.toContain("people"); expect(s).not.toContain("report"); });
});
describe("words, dates and files", () => {
  it("shows a session in the programme's own time", () => expect(localInput("2026-12-24T21:30:00Z", "Africa/Lagos")).toBe("2026-12-24T22:30"));
  it("says how long ago in days", () => { expect(agoWords(null, "2026-12-24")).toBe("No work yet"); expect(agoWords("2026-12-23T10:00:00Z", "2026-12-24")).toBe("Yesterday"); });
  it("sends each milestone to the tool that does it", () => { expect(milestoneLink({ kind: "checkpoint", checkpoint_id: "c1" })).toBe("/simulation?checkpoint=c1"); expect(milestoneLink({ kind: "manual", checkpoint_id: null })).toBeNull(); });
  it("a startup's name can't run a formula in the hub's spreadsheet", () => {
    const csv = reportCsv({ startups: [{ name: "=HYPERLINK(\"http://x\")", shares: true, milestones: 1, numbers: null }] } as unknown as Report);
    expect(csv.split("\r\n")[1]).not.toMatch(/^"?=/);
  });
  it("sorts without changing the list it was given", () => {
    const rows = [{ name: "B", done: 1 }, { name: "A", done: 3 }] as never[]; expect(sortStartups(rows, "name").map((r) => r.name)).toEqual(["A", "B"]); expect((rows[0] as { name: string }).name).toBe("B");
  });
});
describe("MyGee's tasks", () => {
  const t = (action: object) => ({ id: "1", kind: "follow_up", draft: "Hello & hi", action }) as unknown as GeeTask;
  it("asks for only what the task needs", () => { expect(needs(t({ type: "open", link: "/deck/review" })).text).toBe(false); expect(needs(t({ type: "follow_up_sent" })).text).toBe(true); });
  it("writes a safe mail link", () => expect(mailto(t({ type: "follow_up_sent", email: "a@b.co", subject: "Re: us" }), "Hello & hi")).toContain("Hello%20%26%20hi"));
});
