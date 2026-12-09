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

/** "YYYY-MM-DDTHH:mm" (an <input type="datetime-local"> value, read as Nairobi time) → ISO instant. */
export function fromNairobiInput(v: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) return null;
  const t = Date.parse(`${v}:00+03:00`);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

/** ISO instant → "YYYY-MM-DDTHH:mm" in Nairobi, for a datetime-local input. */
export function toNairobiInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const t = Date.parse(iso);
  return Number.isNaN(t) ? "" : new Date(t + OFFSET_MS).toISOString().slice(0, 16);
}
