// ── Calendar file (.ics) for an all-day deadline ──────────────────────────────
// Works with Google, Apple and Outlook calendars on phones and computers.

const esc = (t: string) => t.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const ymd = (d: string) => d.slice(0, 10).replace(/-/g, "");

/** An all-day event on `date` (yyyy-mm-dd), with alarms 7 days and 1 day before. */
export function deadlineIcs({ uid, title, date, url, details }: { uid: string; title: string; date: string; url?: string; details?: string }, now = new Date()): string {
  const next = new Date(date.slice(0, 10) + "T00:00:00Z");
  next.setUTCDate(next.getUTCDate() + 1);
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const desc = [details, url].filter(Boolean).join("\n");
  const alarm = (days: number) => ["BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${esc(title)} closes in ${days} day${days === 1 ? "" : "s"}`, `TRIGGER:-P${days}D`, "END:VALARM"];
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//VenturePrep//Deadlines//EN", "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:${uid}@ventureprep`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${ymd(date)}`,
    `DTEND;VALUE=DATE:${ymd(next.toISOString())}`,
    `SUMMARY:${esc(`Deadline: ${title}`)}`,
    ...(desc ? [`DESCRIPTION:${esc(desc)}`] : []),
    ...(url ? [`URL:${url}`] : []),
    ...alarm(7), ...alarm(1),
    "END:VEVENT", "END:VCALENDAR", "",
  ].join("\r\n");
}

export function downloadIcs(filename: string, ics: string) {
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename.endsWith(".ics") ? filename : `${filename}.ics`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 0);
}
