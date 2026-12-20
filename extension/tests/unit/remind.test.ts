import { describe, expect, it } from "vitest";
import { googleReminderUrl, nairobiToday, reminderIcs, remindDay } from "../../src/lib/remind";

describe("remindDay", () => {
  it("is three days before the deadline", () => expect(remindDay("2027-03-30", "2027-03-01")).toBe("2027-03-27"));
  it("is tomorrow when the deadline is close", () => expect(remindDay("2027-03-03", "2027-03-01")).toBe("2027-03-02"));
  it("is today on the deadline day, and nothing after", () => {
    expect(remindDay("2027-03-01", "2027-03-01")).toBe("2027-03-01");
    expect(remindDay("2027-02-28", "2027-03-01")).toBeNull();
    expect(remindDay("soon", "2027-03-01")).toBeNull();
  });
  it("uses the Nairobi day", () => expect(nairobiToday(new Date("2027-03-01T22:30:00Z"))).toBe("2027-03-02"));
});

describe("calendar entries", () => {
  const call = { name: "Agri Challenge", organisation: "Fund X", deadline: "2027-03-30", url: "https://example.org/apply" };
  it("makes a Google Calendar link for an all-day reminder", () => {
    const u = new URL(googleReminderUrl(call, "2027-03-01")!);
    expect(u.searchParams.get("dates")).toBe("20270327/20270328");
    expect(u.searchParams.get("text")).toContain("Agri Challenge");
    expect(u.searchParams.get("details")).toContain("https://example.org/apply");
  });
  it("makes an .ics file with an alarm", () => {
    const ics = reminderIcs(call, "2027-03-01", "x@y")!;
    expect(ics).toContain("DTSTART;VALUE=DATE:20270327");
    expect(ics).toContain("BEGIN:VALARM");
    expect(ics).toContain("\r\n");
  });
  it("makes nothing once the deadline has passed", () => expect(googleReminderUrl(call, "2027-04-01")).toBeNull());
});
