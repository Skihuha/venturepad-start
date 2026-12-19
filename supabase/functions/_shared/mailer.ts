// ── Mailer: every app email goes through here ────────────────────────────────
// 1. Checks the person's email preferences for this kind of email.
// 2. Claims a log row (dedupe: one welcome per account, one email per dedupe_key).
// 3. Adds the footer: why they got it, one-click unsubscribe for this kind, settings link.
// 4. Sends through Resend and records sent / failed (with the error) in email_log.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";
import { logError } from "./error-log.ts";
import { appLink, escapeHtml, FOOTER_SLOT, type RenderedEmail, sendEmail } from "./email.ts";

/** Kinds of email. "essential" (receipts, sign-in, things you asked for) can't be turned off. */
export type Category = "essential" | "reports" | "reminders" | "advisor" | "score" | "account" | "weekly" | "alerts";

/** email_prefs column behind each switchable kind. */
export const PREF_COLUMN: Record<Exclude<Category, "essential">, string> = {
  reports: "reports_auto", reminders: "nudges", advisor: "advisor_updates",
  score: "score_changes", account: "account_updates", weekly: "weekly_market", alerts: "market_alerts",
};
/** Defaults when there's no row yet (weekly is opt-in). */
const DEFAULTS: Record<string, boolean> = {
  reports_auto: false, nudges: true, advisor_updates: true, score_changes: true, account_updates: true, weekly_market: false, market_alerts: true,
};
const WHY: Record<Category, string> = {
  essential: "You're receiving this because of something you did on VenturePrep.",
  reports: "You asked us to email your reports.",
  reminders: "You're receiving reminders about your fundraising on VenturePrep.",
  advisor: "You're receiving updates about your advisor work on VenturePrep.",
  score: "You're receiving readiness score updates from VenturePrep.",
  account: "You're receiving updates about your VenturePrep package.",
  weekly: "You signed up for the weekly market email from VenturePrep.",
  alerts: "You set up market alerts on VenturePrep.",
};
const LABEL: Record<Category, string> = {
  essential: "", reports: "automatic report emails", reminders: "reminders", advisor: "advisor updates",
  score: "score updates", account: "package updates", weekly: "the weekly market email", alerts: "market alerts",
};

export function unsubscribeUrl(token: string, category: Category): string {
  const base = (Deno.env.get("SUPABASE_URL") || "").replace(/\/$/, "");
  return `${base}/functions/v1/email-prefs?t=${encodeURIComponent(token)}&c=${encodeURIComponent(category)}`;
}

/** Footer HTML/text for one email. Pure, tested. */
export function footerFor(category: Category, token: string | null): { html: string; text: string; headers: Record<string, string> } {
  const settings = appLink("/account/settings?tab=notifications");
  if (category === "essential" || !token) {
    return { html: `${escapeHtml(WHY[category])}<br/>`, text: `\n\n${WHY[category]}`, headers: {} };
  }
  const page = appLink(`/unsubscribe?t=${token}&c=${category}`);
  const oneClick = unsubscribeUrl(token, category);
  return {
    html: `${escapeHtml(WHY[category])} <a href="${page}" style="color:#777;">Stop ${escapeHtml(LABEL[category])}</a> · <a href="${settings}" style="color:#777;">Email settings</a><br/>`,
    text: `\n\n${WHY[category]}\nStop ${LABEL[category]}: ${page}\nEmail settings: ${settings}`,
    headers: { "List-Unsubscribe": `<${oneClick}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
  };
}

export interface SendArgs {
  to: string;
  userId?: string | null;
  template: string;
  category: Category;
  email: RenderedEmail;
  /** One email per key ever (e.g. "package_ending:<pass id>"). */
  dedupeKey?: string;
  /** Send even if the switch for this kind is off (the person just asked for it). */
  requested?: boolean;
  /** The member who asked to send this to someone else (shared reports). */
  sentBy?: string | null;
}
export type SendResult = { status: "sent" | "failed" | "skipped"; reason?: string; id?: string };

async function prefsFor(admin: SupabaseClient, userId: string): Promise<Record<string, unknown>> {
  const { data } = await admin.from("email_prefs").select("*").eq("user_id", userId).maybeSingle();
  if (data) return data;
  const { data: created } = await admin.from("email_prefs").upsert({ user_id: userId }, { onConflict: "user_id" }).select("*").maybeSingle();
  return created ?? {};
}

export async function sendLogged(admin: SupabaseClient, a: SendArgs): Promise<SendResult> {
  let token: string | null = null;
  if (a.userId) {
    const prefs = await prefsFor(admin, a.userId);
    token = (prefs.unsub_token as string) ?? null;
    if (a.category !== "essential" && !a.requested) {
      const col = PREF_COLUMN[a.category];
      const on = prefs[col] ?? DEFAULTS[col];
      if (on === false) return { status: "skipped", reason: "turned off" };
    }
  }
  // Claim the log row first so retries and parallel runs can't double-send.
  const { data: row, error: claimErr } = await admin.from("email_log").insert({
    user_id: a.userId ?? null, template: a.template, recipient: a.to, category: a.category,
    status: "sending", dedupe_key: a.dedupeKey ?? null, sent_by: a.sentBy ?? null, subject: a.email.subject.slice(0, 300),
  }).select("id").single();
  if (claimErr) {
    if (claimErr.code === "23505") return { status: "skipped", reason: "already sent" };
    console.error("mailer: log claim failed", claimErr.message);
    return { status: "failed", reason: claimErr.message };
  }
  const foot = footerFor(a.category, token);
  const email: RenderedEmail = {
    subject: a.email.subject,
    html: a.email.html.replace(FOOTER_SLOT, foot.html),
    text: a.email.text + foot.text,
    attachments: a.email.attachments,
  };
  try {
    const id = await sendEmail(a.to, email, foot.headers);
    await admin.from("email_log").update({ status: "sent", provider_id: id, sent_at: new Date().toISOString() }).eq("id", row.id);
    return { status: "sent", id };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    // A failed send frees the dedupe slot (status 'failed' isn't in the unique index), so a later run can retry.
    await admin.from("email_log").update({ status: "failed", error: msg.slice(0, 500) }).eq("id", row.id);
    console.error("mailer:", a.template, msg);
    await logError("email", `${a.template} not sent: ${msg}`.slice(0, 500), null, a.userId ?? null);
    return { status: "failed", reason: msg };
  }
}

/** Account emails for many users in one query (service role; RPC user_emails). */
export async function emailsOf(admin: SupabaseClient, ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const unique = [...new Set(ids.filter(Boolean))];
  for (let i = 0; i < unique.length; i += 500) {
    const { data, error } = await admin.rpc("user_emails", { _ids: unique.slice(i, i + 500) });
    if (error) { console.error("mailer: user_emails", error.message); continue; }
    for (const r of (data ?? []) as Array<{ id: string; email: string | null }>) if (r.email) out.set(r.id, r.email);
  }
  return out;
}

/** The account email for a user id (service role). */
export async function emailOfUser(admin: SupabaseClient, userId: string): Promise<string | null> {
  const { data } = await admin.auth.admin.getUserById(userId);
  return data?.user?.email ?? null;
}
