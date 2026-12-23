// ── Funding-call deadline reminders (pure logic, tested) ───────────────────
// A founder saves a call; we email them once 7 days before it closes and once
// the day before. Rolling calls and calls without a deadline get no reminder.
import { appLink, baseHtml, escapeHtml, type RenderedEmail } from "./email.ts";

export type Kind = "7d" | "1d";
export interface SavedCall {
  save_id: string; deadline: string | null; status: string;
  reminded_7d_at: string | null; reminded_1d_at: string | null;
}

/** Whole days from `today` (YYYY-MM-DD) to `deadline` (YYYY-MM-DD). */
export function daysLeft(deadline: string, today: string): number {
  return Math.round((Date.parse(`${deadline}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
}

/** Which reminder is due now, if any. The 1-day one wins when both are due. */
export function dueReminder(c: SavedCall, today: string): Kind | null {
  if (!c.deadline || (c.status !== "open" && c.status !== "upcoming")) return null;
  const d = daysLeft(c.deadline, today);
  if (d < 0) return null;
  if (d <= 1) return c.reminded_1d_at ? null : "1d";
  if (d <= 7) return c.reminded_7d_at ? null : "7d";
  return null;
}

export interface CallInfo { title: string; organization: string | null; deadline: string; link: string | null }

export function reminderEmail(firstName: string, kind: Kind, calls: CallInfo[]): RenderedEmail {
  const name = escapeHtml(firstName || "there");
  const when = kind === "1d" ? "close tomorrow or today" : "close within a week";
  const subject = calls.length === 1
    ? `${kind === "1d" ? "Last day" : "One week left"}: ${calls[0].title}`
    : `${calls.length} funding calls you saved ${when}`;
  const items = calls.map((c) => {
    const org = c.organization ? ` · ${escapeHtml(c.organization)}` : "";
    const link = c.link ? `<br/><a href="${escapeHtml(c.link)}" style="color:#0F1419;">Apply →</a>` : "";
    return `<li style="margin:0 0 14px;"><strong>${escapeHtml(c.title)}</strong>${org}<br/>Closes ${escapeHtml(c.deadline)}${link}</li>`;
  }).join("");
  const list = appLink("/opportunities?saved=1");
  const html = baseHtml(`
    <h2 style="margin:0 0 12px;font-size:22px;font-family:Arial,sans-serif;font-weight:700;color:#0F1419;">Hi ${name}, these ${when}.</h2>
    <ul style="padding-left:18px;font-family:Arial,sans-serif;font-size:15px;color:#333;line-height:1.6;">${items}</ul>
    <p style="font-family:Arial,sans-serif;font-size:14px;color:#555;">See everything you saved: <a href="${list}" style="color:#0F1419;">your saved calls</a>.</p>`,
    subject);
  const text = `Hi ${firstName || "there"}, these ${when}:\n\n` +
    calls.map((c) => `- ${c.title}${c.organization ? ` (${c.organization})` : ""}, closes ${c.deadline}${c.link ? `\n  ${c.link}` : ""}`).join("\n") +
    `\n\nYour saved calls: ${list}\n\n— MyGee, VenturePrep`;
  return { subject, html, text };
}
