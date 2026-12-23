// ── A weekly slot in the user's calendar ─────────────────────────────────────
// After onboarding, MyGee offers to put a recurring slot in the calendar: founders
// a Pitch Simulator practice (3 times a week by default), investors a deal
// review, accelerators a cohort check-in, advisors office hours. Times are
// Nairobi time (East Africa Time, UTC+3 all year); Google Calendar and the .ics
// file both carry the zone, so each calendar shows the user's own clock.

export const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const BYDAY = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

export interface Slot { title: string; details: string; url: string; days: number[]; time: string; minutes: number }

const pad = (n: number) => String(n).padStart(2, "0");

/** Pure: the first slot from `now` on (Nairobi), as yyyymmdd + hhmm local strings. */
export function firstOccurrence(days: number[], time: string, now = new Date()): { date: string; start: string; end: (minutes: number) => string } {
  const [h, m] = time.split(":").map(Number);
  const nairobiNow = new Date(now.getTime() + 3 * 3600_000); // read with getUTC* = Nairobi wall clock
  const sorted = [...new Set(days)].sort();
  for (let add = 0; add < 8; add++) {
    const d = new Date(Date.UTC(nairobiNow.getUTCFullYear(), nairobiNow.getUTCMonth(), nairobiNow.getUTCDate() + add, h, m));
    if (!sorted.includes(d.getUTCDay())) continue;
    if (add === 0 && d.getTime() <= nairobiNow.getTime()) continue;
    const date = `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
    return {
      date,
      start: `${date}T${pad(h)}${pad(m)}00`,
      end: (minutes) => { const e = new Date(d.getTime() + minutes * 60_000); return `${e.getUTCFullYear()}${pad(e.getUTCMonth() + 1)}${pad(e.getUTCDate())}T${pad(e.getUTCHours())}${pad(e.getUTCMinutes())}00`; },
    };
  }
  throw new Error("no days chosen");
}

export function rrule(days: number[]): string {
  return `RRULE:FREQ=WEEKLY;BYDAY=${[...new Set(days)].sort().map((d) => BYDAY[d]).join(",")}`;
}

/** Pure: a Google Calendar "add event" link for the weekly slot. */
export function googleSlotUrl(s: Slot, now = new Date()): string {
  const f = firstOccurrence(s.days, s.time, now);
  const q = new URLSearchParams({
    action: "TEMPLATE", text: s.title, dates: `${f.start}/${f.end(s.minutes)}`, ctz: "Africa/Nairobi",
    details: `${s.details}\n${s.url}`, recur: rrule(s.days),
  });
  return `https://calendar.google.com/calendar/render?${q.toString()}`;
}

const esc = (t: string) => t.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** Pure: the same slot as an .ics file for Apple, Outlook and other calendars. */
export function slotIcs(s: Slot, uid: string, now = new Date()): string {
  const f = firstOccurrence(s.days, s.time, now);
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//VenturePrep//Practice//EN", "CALSCALE:GREGORIAN",
    "BEGIN:VTIMEZONE", "TZID:Africa/Nairobi", "BEGIN:STANDARD", "DTSTART:19700101T000000", "TZOFFSETFROM:+0300", "TZOFFSETTO:+0300", "TZNAME:EAT", "END:STANDARD", "END:VTIMEZONE",
    "BEGIN:VEVENT",
    `UID:${uid}@ventureprep`,
    `DTSTAMP:${stamp}`,
    `DTSTART;TZID=Africa/Nairobi:${f.start}`,
    `DTEND;TZID=Africa/Nairobi:${f.end(s.minutes)}`,
    rrule(s.days),
    `SUMMARY:${esc(s.title)}`,
    `DESCRIPTION:${esc(`${s.details}\n${s.url}`)}`,
    `URL:${s.url}`,
    "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${esc(s.title)}`, "TRIGGER:-PT15M", "END:VALARM",
    "END:VEVENT", "END:VCALENDAR", "",
  ].join("\r\n");
}

/** Pure: "Mon, Wed and Fri at 19:00". */
export function slotText(days: number[] | null | undefined, time: string | null | undefined): string | null {
  if (!days?.length || !time) return null;
  const names = [...new Set(days)].sort().map((d) => DAY_SHORT[d]);
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `${list} at ${time}`;
}
