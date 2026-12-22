// ── email-report ─────────────────────────────────────────────────────────────
// A signed-in founder emails a finished report: to themselves ("Email me this"),
// or to a co-founder or advisor (at most SHARES_PER_DAY a day, so it can't be
// used to send spam). Body: { kind: dna|sim|deck|agent|deal, id?, to? }
import { serviceKey as getServiceKey, anonKey as getAnonKey } from "../_shared/keys.ts";
import { serve } from "../_shared/trace.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { sendLogged } from "../_shared/mailer.ts";
import { allow, daily } from "../_shared/rate-limit.ts";
import { buildReport, REPORT_KINDS, REPORT_NAME, type ReportKind } from "../_shared/report-emails.ts";
import { createLink } from "../_shared/report-links.ts";
import { siteUrl } from "../_shared/email.ts";

import { withErrorCode } from "../_shared/respond.ts";
import { setAiAgent } from "../_shared/ai-usage.ts";
setAiAgent("email-report");
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-region",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(withErrorCode(body, status)), { status, headers: { ...CORS, "Content-Type": "application/json" } });

export const SHARES_PER_DAY = 3;
export const EMAILS_PER_HOUR = 10;
export const EMAILS_PER_DAY = 30;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;
  const userClient = createClient(url, getAnonKey(), {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  const { data: { user } } = await userClient.auth.getUser();
  if (!user?.email) return json({ error: "Sign in to email your reports", code: "auth_required" }, 401);
  const admin = createClient(url, getServiceKey(), { auth: { persistSession: false } });

  const b = await req.json().catch(() => ({}));
  const kind = String(b.kind ?? "") as ReportKind;
  if (!REPORT_KINDS.includes(kind)) return json({ error: "Unknown report" }, 400);
  const id = typeof b.id === "string" && UUID_RE.test(b.id) ? b.id : null;
  const to = typeof b.to === "string" ? b.to.trim().toLowerCase() : "";
  const sharing = !!to && to !== user.email.toLowerCase();
  // Every send, to oneself too, counts against 10 an hour and 30 a day (review 2026-12, B5).
  if (!(await allow(admin, { key: `email_report:${user.id}`, limit: EMAILS_PER_HOUR, windowS: 3600 }, daily("email_report", user.id, EMAILS_PER_DAY)))) {
    return json({ error: "You've sent a lot of reports today. Try again later.", code: "rate_limited" }, 429);
  }

  if (sharing) {
    if (!EMAIL_RE.test(to) || to.length > 254) return json({ error: "Enter a valid email address", code: "bad_email" }, 400);
    const since = new Date(Date.now() - 86_400_000).toISOString();
    const { count } = await admin.from("email_log").select("id", { count: "exact", head: true })
      .eq("sent_by", user.id).in("status", ["sending", "sent"]).gte("created_at", since);
    if ((count ?? 0) >= SHARES_PER_DAY) return json({ error: `You can share ${SHARES_PER_DAY} reports a day. Try again tomorrow.`, code: "limit" }, 429);
  }

  const { data: prof } = await admin.from("profiles").select("full_name").eq("id", user.id).maybeSingle();
  const sharedBy = sharing ? (String(prof?.full_name ?? "").trim() || user.email.split("@")[0]).slice(0, 60) : null;
  // A shared deck review gets its own link: the reader signs up there to download the PDF.
  let link: string | null = null;
  if (sharing && kind === "deck") {
    let reviewId = id;
    if (!reviewId) {
      const { data } = await admin.from("deck_reviews").select("id").eq("user_id", user.id).eq("status", "done").order("created_at", { ascending: false }).limit(1).maybeSingle();
      reviewId = data?.id ?? null;
    }
    const made = reviewId ? await createLink(admin, user.id, reviewId, to) : null;
    if (made) link = `${siteUrl()}/?to=${encodeURIComponent(`/r/${made.token}`)}`;
  }
  const email = await buildReport(admin, user.id, kind, id, { sharedBy, link });
  if (!email) return json({ error: `There's no finished ${REPORT_NAME[kind]} to send yet.`, code: "not_found" }, 404);

  const r = sharing
    ? await sendLogged(admin, { to, userId: null, sentBy: user.id, template: `share_${kind}`, category: "essential", email })
    : await sendLogged(admin, { to: user.email, userId: user.id, template: `report_${kind}`, category: "reports", email, requested: true });
  if (r.status === "sent") return json({ ok: true, to: sharing ? to : user.email });
  return json({ error: "The email couldn't be sent just now. Try again in a few minutes.", code: "send_failed" }, 502);
});
