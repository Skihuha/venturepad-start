// ── MyGee draws it: hand-drawn shapes for the side panel ───────────────────────
// Pure (tested in tests/unit/sketch.test.ts). Same seeded wobble as the web
// app's lib/sketch.ts, so the panel's drawings look like MyGee's on VenturePrep.
// Every number drawn comes from the founder's own rows or VenturePrep's rounds.
import { nairobiToday, remindDay } from "./remind";

export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const r1 = (n: number) => Math.round(n * 10) / 10;

export function roughLine(x1: number, y1: number, x2: number, y2: number, seed: number, wobble = 1.6): string {
  const rnd = seeded(seed);
  const j = () => (rnd() - 0.5) * 2 * wobble;
  const mx = (x1 + x2) / 2 + j(), my = (y1 + y2) / 2 + j();
  return `M${r1(x1 + j() / 2)},${r1(y1 + j() / 2)} Q${r1(mx)},${r1(my)} ${r1(x2 + j() / 2)},${r1(y2 + j() / 2)}`;
}

export function roughRect(x: number, y: number, w: number, h: number, seed: number): string {
  return [
    roughLine(x - 1, y, x + w + 1, y, seed),
    roughLine(x + w, y - 1, x + w, y + h + 1, seed + 1),
    roughLine(x + w + 1, y + h, x - 1, y + h, seed + 2),
    roughLine(x, y + h + 1, x, y - 1, seed + 3),
  ].join(" ");
}

/** "$1.3M", "$350K", "$900". */
export function money(usd: number): string {
  if (!Number.isFinite(usd)) return "";
  if (usd >= 1e9) return `$${r1(usd / 1e9)}B`;
  if (usd >= 1e6) return `$${r1(usd / 1e6)}M`;
  if (usd >= 1e3) return `$${Math.round(usd / 1e3)}K`;
  return `$${Math.round(usd)}`;
}

const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

export interface DeadlinePoint { key: "today" | "remind" | "deadline"; day: string; at: number }
/** Today → reminder day → deadline, placed on a 0..1 line. Null once the deadline has passed. */
export function deadlineLine(deadline: string | null | undefined, today = nairobiToday()): { points: DeadlinePoint[]; days: number } | null {
  if (!deadline || !/^\d{4}-\d{2}-\d{2}$/.test(deadline) || deadline < today) return null;
  const days = daysBetween(today, deadline);
  const remind = remindDay(deadline, today);
  const at = (d: string) => (days === 0 ? 1 : daysBetween(today, d) / days);
  const points: DeadlinePoint[] = [{ key: "today", day: today, at: 0 }];
  if (remind && remind !== today && remind !== deadline) points.push({ key: "remind", day: remind, at: at(remind) });
  points.push({ key: "deadline", day: deadline, at: 1 });
  return { points, days };
}

/** The founder's applications as a funnel: checked → working on → submitted → successful. */
export interface AppFunnel { checked: number; working: number; submitted: number; successful: number }
const WORKING = new Set(["considering", "in_progress", "awaiting_documents", "submitted", "successful", "unsuccessful"]);
const SUBMITTED = new Set(["submitted", "successful", "unsuccessful"]);
export function appFunnel(rows: Array<{ status: string; submitted_at?: string | null }>): AppFunnel {
  const f = { checked: rows.length, working: 0, submitted: 0, successful: 0 };
  for (const r of rows) {
    const sub = SUBMITTED.has(r.status) || (!!r.submitted_at && r.status !== "withdrawn");
    if (WORKING.has(r.status) || sub) f.working++;
    if (sub) f.submitted++;
    if (r.status === "successful") f.successful++;
  }
  return f;
}

/** Bar widths for counts against the largest; a count of 0 draws nothing. */
export function barWidths(counts: number[], max: number): number[] {
  const top = Math.max(1, ...counts);
  return counts.map((c) => (c > 0 ? Math.max(6, Math.round((c / top) * max)) : 0));
}
