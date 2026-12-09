import { describe, it, expect } from "vitest";
import { deadlineIcs } from "@/lib/ics";

describe("deadlineIcs", () => {
  it("makes an all-day event with two alarms and escapes text", () => {
    const ics = deadlineIcs({ uid: "abc", title: "Fund, Round; 1", date: "2026-12-31", url: "https://example.org" }, new Date("2026-12-01T10:00:00Z"));
    expect(ics).toContain("DTSTART;VALUE=DATE:20261231");
    expect(ics).toContain("DTEND;VALUE=DATE:20270101");
    expect(ics).toContain("SUMMARY:Deadline: Fund\\, Round\; 1");
    expect(ics.match(/BEGIN:VALARM/g)).toHaveLength(2);
    expect(ics).toContain("DTSTAMP:20261201T100000Z");
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });
});
