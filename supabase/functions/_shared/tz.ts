// ── The app's time zone ──────────────────────────────────────────────────────
// Deadlines, "today" and event days are Nairobi days (UTC+3, no daylight saving).
// Use these instead of new Date().toISOString().slice(0, 10), which is the UTC
// day and is "yesterday" in Nairobi between midnight and 03:00.
export const TZ = "Africa/Nairobi";
const OFFSET_MS = 3 * 3600_000;

/** YYYY-MM-DD in Nairobi, `days` from now. */
export function nairobiDay(days = 0, now = Date.now()): string {
  return new Date(now + OFFSET_MS + days * 86_400_000).toISOString().slice(0, 10);
}

/** The Nairobi day of an instant. */
export function nairobiDayOf(iso: string | Date): string {
  return new Date(new Date(iso).getTime() + OFFSET_MS).toISOString().slice(0, 10);
}
