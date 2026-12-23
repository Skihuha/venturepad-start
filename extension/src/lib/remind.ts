// ── "Remind me before the deadline": a calendar entry for a funding call ────
// Pure (tested in tests/unit/remind.test.ts). The reminder day is 3 days before
// the deadline (Nairobi days; tomorrow when that has already passed), all day,
// so it lands in the founder's own calendar: a Google Calendar link or an .ics
// file with an alarm. Nothing is sent to VenturePrep.

export interface Call { name: string; organisation?: string | null; deadline: string; url?: string | null }

const day = (d: Date) => d.toISOString().slice(0, 10);
/** Today in Nairobi (UTC+3, no daylight saving). */
export const nairobiToday = (now = new Date()) => day(new Date(now.getTime() + 3 * 3600_000));
const addDays = (iso: string, n: number) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return day(d); };
const compact = (iso: string) => iso.replace(/-/g, "");

/** The day to be reminded, or null when the deadline has passed. */
export function remindDay(deadline: string, today = nairobiToday()): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(deadline) || deadline < today) return null;
  const d = addDays(deadline, -3);
  return d > today ? d : deadline > today ? addDays(today, 1) : today;
}

const human = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
export const reminderTitle = (c: Call) => `Finish ${c.name} application (closes ${human(c.deadline)})`;
const details = (c: Call) => [`${c.name}${c.organisation ? ` by ${c.organisation}` : ""} closes on ${human(c.deadline)}.`, c.url ? `Application: ${c.url}` : "", "Reminder from MyGee by VenturePrep."].filter(Boolean).join("\n");

export function googleReminderUrl(c: Call, today?: string): string | null {
  const d = remindDay(c.deadline, today);
  if (!d) return null;
  const q = new URLSearchParams({ action: "TEMPLATE", text: reminderTitle(c), dates: `${compact(d)}/${compact(addDays(d, 1))}`, details: details(c), ctz: "Africa/Nairobi" });
  return `https://calendar.google.com/calendar/render?${q}`;
}

const esc = (s: string) => s.replace(/[\\;,]/g, (m) => `\\${m}`).replace(/\n/g, "\\n");
export function reminderIcs(c: Call, today?: string, uid = `${Date.now()}@gee.ventureprep`): string | null {
  const d = remindDay(c.deadline, today);
  if (!d) return null;
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//VenturePrep//MyGee//EN", "CALSCALE:GREGORIAN", "BEGIN:VEVENT",
    `UID:${uid}`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`,
    `DTSTART;VALUE=DATE:${compact(d)}`, `DTEND;VALUE=DATE:${compact(addDays(d, 1))}`,
    `SUMMARY:${esc(reminderTitle(c))}`, `DESCRIPTION:${esc(details(c))}`, ...(c.url ? [`URL:${c.url}`] : []),
    "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${esc(reminderTitle(c))}`, "TRIGGER:PT9H", "END:VALARM",
    "END:VEVENT", "END:VCALENDAR", "",
  ].join("\r\n");
}
