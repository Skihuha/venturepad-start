// ── Home: one next step, one dated list ──────────────────────────────────────
// Pure choices over the founder's own rows (src/test/home-plan.test.ts).
//   homeNext: a gap that came up in both the deck and practice comes before
//   opening another tool, because an investor will meet it twice. Otherwise the
//   goal's next tool, and once every tool is used, the biggest gap left.
//   homeWeek: follow-ups, deadlines, practice and what MyGee found, by date.
import type { NextStep } from "@/lib/founder-path";
import type { FixItem } from "@/lib/fix-first";

export interface HomeNext { kind: "fix" | "tool"; title: string; why: string; detail?: string; href: string; cta: string; dnaId?: string; /** what waits behind it */ then?: { label: string; href: string } }

export function homeNext(next: NextStep | null | undefined, fixes: FixItem[]): HomeNext | null {
  const top = fixes[0];
  const fix = (f: FixItem): HomeNext => ({ kind: "fix", title: f.title, why: f.why, detail: f.detail || undefined, href: f.href, cta: f.cta, dnaId: f.dnaId, then: next ? { label: next.cta, href: next.href } : undefined });
  if (top && (top.sources.length > 1 || !next)) return fix(top);
  return next ? { kind: "tool", title: next.label, why: next.why, href: next.href, cta: next.cta } : null;
}

export type WeekKind = "followup" | "deadline" | "practice" | "check" | "open";
export interface WeekRow { id: string; kind: WeekKind; title: string; detail: string; href: string; /** YYYY-MM-DD, or null when it has no date */ date: string | null; when: string; urgent: boolean; group: "week" | "later" }
export interface WeekInput {
  today: string;
  followUps: { id: string; name: string; due: string }[];
  deadlines: { id: string; title: string; deadline: string | null; href: string }[];
  checks: { id: string; title: string; body: string; link: string; seen_at: string | null }[];
  open: { label: string; detail: string; href: string }[];
  practice: { date: string; time: string } | null;
}

const at = (d: string) => Date.parse(`${d}T12:00:00Z`);
export const daysBetween = (from: string, to: string) => Math.round((at(to) - at(from)) / 86_400_000);
const show = (d: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...o }).format(at(d));

/** "Today", "Tomorrow", "Thu 31 Dec", "14 Jan". */
export function whenText(today: string, date: string): string {
  const n = daysBetween(today, date);
  if (n === 0) return "Today";
  if (n === 1) return "Tomorrow";
  if (n < 0) return `Due ${show(date, { day: "numeric", month: "short" })}`;
  return show(date, n < 7 ? { weekday: "short", day: "numeric", month: "short" } : { day: "numeric", month: "short" }).replace(",", "");
}

export function homeWeek(i: WeekInput): WeekRow[] {
  const dated = (id: string, kind: WeekKind, title: string, detail: string, href: string, date: string): WeekRow => {
    const n = daysBetween(i.today, date);
    return { id, kind, title, detail, href, date, when: whenText(i.today, date), urgent: n < 0 || (kind === "deadline" && n <= 3), group: n < 7 ? "week" : "later" };
  };
  const rows: WeekRow[] = [
    ...i.followUps.map((f) => dated(`f-${f.id}`, "followup", `Follow up with ${f.name}`, "Investor tracker", "/crm", f.due)),
    ...i.deadlines.map((d): WeekRow => d.deadline
      ? dated(`d-${d.id}`, "deadline", d.title, "Funding deadline", d.href, d.deadline)
      : { id: `d-${d.id}`, kind: "deadline", title: d.title, detail: "Funding call", href: d.href, date: null, when: "No deadline", urgent: false, group: "later" }),
    ...(i.practice ? [dated("practice", "practice", "Pitch practice", `${i.practice.time} Nairobi time`, "/simulation", i.practice.date)] : []),
    ...i.checks.map((c): WeekRow => ({ id: c.id, kind: "check", title: c.title, detail: c.body, href: c.link, date: null, when: c.seen_at ? "" : "New", urgent: false, group: "week" })),
    ...i.open.map((o): WeekRow => ({ id: `o-${o.href}`, kind: "open", title: o.label, detail: o.detail, href: o.href, date: null, when: "Not finished", urgent: false, group: "week" })),
  ];
  // Overdue and today, then what has no date, then the days ahead; "later" last.
  const rank = (r: WeekRow) => (r.group === "later" ? 3 : r.date === null ? 1 : daysBetween(i.today, r.date) <= 0 ? 0 : 2);
  return rows.sort((a, b) => rank(a) - rank(b) || (a.date ?? "9999").localeCompare(b.date ?? "9999"));
}
