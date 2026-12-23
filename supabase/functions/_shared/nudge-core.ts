// ── Founder nudges (pure logic, tested) ──────────────────────────────────────
// One daily run decides who gets which email:
//   followup  investors in the tracker whose follow-up date has come (once per date)
//   day2      signed up 2–4 days ago and hasn't finished Founder DNA (once ever)
//   dormant   last seen 14–60 days ago (at most once every 30 days)
// Everyone can turn nudges off in Account settings (email_prefs.nudges).
import { appLink, baseHtml, escapeHtml, type RenderedEmail } from "./email.ts";

export type NudgeKind = "day2" | "dormant";
const DAY = 86_400_000;

export interface FounderState {
  created_at: string;
  last_seen: string | null;
  dna_done: boolean;
  last_nudges: Partial<Record<NudgeKind, string>>;
}

/** Which lifecycle nudge (if any) is due today. day2 wins over dormant. */
export function dueNudge(f: FounderState, now: Date): NudgeKind | null {
  const age = (now.getTime() - new Date(f.created_at).getTime()) / DAY;
  if (!f.dna_done && age >= 2 && age < 4 && !f.last_nudges.day2) return "day2";
  const seen = f.last_seen ?? f.created_at;
  const idle = (now.getTime() - new Date(seen).getTime()) / DAY;
  const lastDormant = f.last_nudges.dormant ? (now.getTime() - new Date(f.last_nudges.dormant).getTime()) / DAY : Infinity;
  if (idle >= 14 && idle < 60 && lastDormant >= 30) return "dormant";
  return null;
}

/** Follow-up due: the date has come and we haven't reminded for this date. */
export function followUpDue(next: string | null, remindedOn: string | null, today: string): boolean {
  return !!next && next <= today && (!remindedOn || remindedOn < next);
}

const P = "font-family:Arial,sans-serif;font-size:15px;color:#333;line-height:1.6;";
const H = "margin:0 0 12px;font-size:22px;font-family:Arial,sans-serif;font-weight:700;color:#0F1419;";
const BTN = "display:inline-block;background:#0F1419;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-family:Arial,sans-serif;font-weight:bold;";
// The "stop these" footer is added by sendLogged (mailer.ts).

export function nudgeEmail(firstName: string, kind: NudgeKind, next: { label: string; href: string }): RenderedEmail {
  const name = escapeHtml(firstName || "there");
  const link = appLink(next.href);
  const subject = kind === "day2" ? "Your first step: Founder DNA (free, about 6 minutes)" : `Pick up where you left off: ${next.label}`;
  const lead = kind === "day2"
    ? "You joined VenturePrep a couple of days ago. The best first step is Founder DNA: 12 questions, about 6 minutes, free. Every other tool uses it to tailor its advice to you."
    : "It's been a couple of weeks. Here's the next step on your path to investor-ready.";
  const html = baseHtml(`
    <h2 style="${H}">Hi ${name},</h2>
    <p style="${P}">${escapeHtml(lead)}</p>
    <p style="${P}"><strong>Next: ${escapeHtml(next.label)}</strong></p>
    <p><a href="${link}" style="${BTN}">${kind === "day2" ? "Start Founder DNA" : "Open VenturePrep"}</a></p>`, subject);
  const text = `Hi ${firstName || "there"},\n\n${lead}\n\nNext: ${next.label}\n${link}\n\n— MyGee, VenturePrep`;
  return { subject, html, text };
}

export function followUpEmail(firstName: string, investors: { name: string; organization: string; due: string }[]): RenderedEmail {
  const name = escapeHtml(firstName || "there");
  const subject = investors.length === 1
    ? `Follow up with ${investors[0].organization || investors[0].name} today`
    : `${investors.length} investors to follow up with`;
  const items = investors.map((i) => `<li style="margin:0 0 8px;"><strong>${escapeHtml(i.organization || i.name)}</strong>${i.organization && i.name !== i.organization ? ` · ${escapeHtml(i.name)}` : ""}</li>`).join("");
  const link = appLink("/crm");
  const html = baseHtml(`
    <h2 style="${H}">Hi ${name}, time to follow up.</h2>
    <p style="${P}">You set a follow-up date for:</p>
    <ul style="padding-left:18px;${P}">${items}</ul>
    <p><a href="${link}" style="${BTN}">Open your investor tracker</a></p>
    <p style="${P}font-size:13px;color:#555;">Open an investor there to draft the email.</p>`, subject);
  const text = `Hi ${firstName || "there"}, you set a follow-up date for:\n\n` +
    investors.map((i) => `- ${i.organization || i.name}`).join("\n") + `\n\nYour investor tracker: ${link}\n\n— MyGee, VenturePrep`;
  return { subject, html, text };
}

/** "Did they reply?" — a week after the founder marked investors as contacted. One tap
 *  on the list records the answer; pooled (anonymously) it tells other founders who replies. */
export function replyCheckEmail(firstName: string, investors: { name: string; run_id: string | null }[]): RenderedEmail {
  const name = escapeHtml(firstName || "there");
  const subject = investors.length === 1 ? `Did ${investors[0].name} reply?` : `Did these ${investors.length} investors reply?`;
  const runId = investors.find((i) => i.run_id)?.run_id ?? null;
  const link = appLink(runId ? `/investor-agent?run=${encodeURIComponent(runId)}` : "/investor-agent");
  const items = investors.map((i) => `<li style="margin:0 0 8px;"><strong>${escapeHtml(i.name)}</strong></li>`).join("");
  const html = baseHtml(`
    <h2 style="${H}">Hi ${name}, did they reply?</h2>
    <p style="${P}">A week ago you marked these investors as contacted:</p>
    <ul style="padding-left:18px;${P}">${items}</ul>
    <p style="${P}">Tap <strong>Replied</strong>, <strong>Meeting</strong> or <strong>Passed</strong> on each one. If there's no answer yet, a short, polite follow-up now is normal.</p>
    <p><a href="${link}" style="${BTN}">Update your list</a></p>
    <p style="${P}font-size:13px;color:#555;">Answers are pooled without names, so founders can see which investors reply. Your startup is never shown.</p>`, subject);
  const text = `Hi ${firstName || "there"}, a week ago you marked these investors as contacted:\n\n` +
    investors.map((i) => `- ${i.name}`).join("\n") + `\n\nDid they reply? Update your list: ${link}\n\n— MyGee, VenturePrep`;
  return { subject, html, text };
}
