// ── Emails: preferences, "Email me this", unsubscribe, admin health ──────────
// Server side: supabase/functions/{send-email,email-report,email-prefs,email-sweep},
// shared code in _shared/mailer.ts. Every email is logged in email_log.
import { supabase } from "@/lib/supabase";
import { functionRegionHeaders } from "@/lib/backend-config";

export type PrefKey = "reports_auto" | "nudges" | "advisor_updates" | "score_changes" | "account_updates" | "weekly_market" | "market_alerts";
export type EmailPrefRow = Record<PrefKey, boolean>;
/** Same defaults as the database (a missing row means these). */
export const PREF_DEFAULTS: EmailPrefRow = {
  reports_auto: false, nudges: true, advisor_updates: true, score_changes: true, account_updates: true, weekly_market: false, market_alerts: true,
};
export const PREF_LIST: Array<{ key: PrefKey; label: string; help: string; roles?: Array<"founder" | "advisor" | "investor"> }> = [
  { key: "weekly_market", label: "Weekly market email", help: "Monday morning: new funding calls that fit you, recent deals, active investors and next week's events. Only what's on VenturePrep that week." },
  { key: "reports_auto", label: "Email me my reports", help: "A short summary of each finished report (Founder DNA, Pitch Simulator, Deck Doctor, Investor Match, Deal Room), with a link back to it.", roles: ["founder"] },
  { key: "nudges", label: "Reminders and funding calls", help: "Investor follow-ups that are due, deadlines for calls you saved, new calls that fit your startup, and a nudge with your next step if you've been away.", roles: ["founder"] },
  { key: "advisor_updates", label: "Advisor updates", help: "When an advisor accepts, delivers or replies to your request (or, for advisors, when a founder responds)." },
  { key: "score_changes", label: "Readiness score changes", help: "When your readiness score moves by 5 points or more.", roles: ["founder"] },
  { key: "market_alerts", label: "Market alerts", help: "A daily email when a new funding round matches an alert you set up in Market › Patterns. Nothing is sent without an alert." },
  { key: "account_updates", label: "Package and account", help: "When your package is about to end or is used up, and decisions on advisor or investor applications." },
];

async function invoke<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { headers: functionRegionHeaders(), body });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    let msg = "";
    try { msg = ctx ? (await ctx.clone().json())?.error ?? "" : ""; } catch { /* not JSON */ }
    throw new Error(msg || "That didn't work. Check your connection and try again.");
  }
  return data as T;
}

export async function loadEmailPrefs(): Promise<EmailPrefRow> {
  const { data } = await supabase.from("email_prefs" as never).select("reports_auto, nudges, advisor_updates, score_changes, account_updates, weekly_market, market_alerts").maybeSingle();
  return { ...PREF_DEFAULTS, ...((data ?? {}) as Partial<EmailPrefRow>) };
}
export async function saveEmailPref(key: PrefKey, on: boolean): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Sign in again to change this.");
  const row: Record<string, unknown> = { user_id: user.id, [key]: on, updated_at: new Date().toISOString() };
  if (key === "weekly_market" && on) row.weekly_market_at = new Date().toISOString();
  const { error } = await supabase.from("email_prefs" as never).upsert(row as never, { onConflict: "user_id" });
  if (error) throw new Error("Couldn't save that. Try again.");
}

export type ReportKind = "dna" | "sim" | "deck" | "agent" | "deal";
/** Email a finished report to yourself, or (with `to`) to a co-founder or advisor: 3 a day. */
export const emailReport = (kind: ReportKind, id?: string | null, to?: string) =>
  invoke<{ ok: true; to: string }>("email-report", { kind, ...(id ? { id } : {}), ...(to ? { to } : {}) });

// ── Unsubscribe links (no sign-in: the token in the email is the key) ────────
export const UNSUB_LABEL: Record<string, string> = {
  reports: "report emails", reminders: "reminders", advisor: "advisor updates", score: "score change emails",
  account: "package and account emails", weekly: "the weekly market email", all: "all optional emails",
};
export const unsubscribe = (t: string, c: string, on = false) => invoke<{ ok: true }>("email-prefs", { t, c, ...(on ? { on: true } : {}) });

// ── Admin: email health ──────────────────────────────────────────────────────
export interface EmailStatus {
  resend_key: boolean; email_from: string | null; using_sandbox: boolean; sandbox_from: string; from_name: string;
  reply_to: string | null; site_url: string; domains: Array<{ name: string; status: string; region: string }>;
  domains_error: string | null; from_domain_verified: boolean;
}
export interface EmailLogRow { created_at: string; template: string; category: string | null; status: string; error: string | null; recipient: string; subject: string | null }
export const emailStatus = () => invoke<EmailStatus>("send-email", { action: "status" });
export const emailTest = () => invoke<{ status: string; reason?: string; to: string; from: string }>("send-email", { action: "test" });
export const welcomeMissed = () => invoke<{ missed: number; capped: boolean }>("send-email", { action: "missed" });
export const welcomeCatchUp = () => invoke<{ sent: number; failed: number; skipped: number; left: number; errors: string[] }>("send-email", { action: "catch_up" });
export async function emailLog(limit = 200): Promise<EmailLogRow[]> {
  const { data, error } = await supabase.rpc("admin_email_log" as never, { _limit: limit } as never);
  if (error) throw new Error(error.message);
  return (data ?? []) as EmailLogRow[];
}
