// ── send-email ──────────────────────────────────────────────────────────────
// Callers:
//   1. A signed-in user: { "template": "welcome" } → their own welcome email, once per account.
//      (The email-sweep cron also sends it to anyone missed, so this is just "sooner".)
//   2. Ops — Bearer CRON_SECRET, or a signed-in admin:
//        { "action": "status" }  → sender, Resend key present, domains and their status
//        { "action": "test" }    → admin: a test welcome email to the admin's own address
//                                  cron: { "action": "test", "to": "…@resend.dev" }
//        { "action": "missed" }  → how many accounts never got a welcome email
//        { "action": "catch_up" } → admin only: send it to up to 40 of them (Resend's free
//                                  plan allows 100 a day, so press again tomorrow for more)
import { serviceKey as getServiceKey, anonKey as getAnonKey } from "../_shared/keys.ts";
import { serve } from "../_shared/trace.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { authenticateScheduledRequest } from "../_shared/cron-secret.ts";
import { EmailError, listDomains, SANDBOX_FROM, siteUrl, welcomeEmail } from "../_shared/email.ts";
import { sendLogged } from "../_shared/mailer.ts";
import { sendWelcome } from "../_shared/welcome.ts";
import { isAdminSession } from "../_shared/admin-check.ts";

import { withErrorCode } from "../_shared/respond.ts";
import { setAiAgent } from "../_shared/ai-usage.ts";
setAiAgent("send-email");
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-region",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(withErrorCode(body, status)), { status, headers: { ...CORS, "Content-Type": "application/json" } });

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { /* empty body */ }

  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, getServiceKey(), { auth: { persistSession: false } });
  const userClient = createClient(url, getAnonKey(), {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });

  // ── Ops mode ──────────────────────────────────────────────────────────────
  if (typeof body.action === "string") {
    let adminUser: { id: string; email: string } | null = null;
    if (authenticateScheduledRequest(req)) {
      const { data: { user } } = await userClient.auth.getUser();
      const isAdmin = user ? await isAdminSession(admin, user.id, req.headers.get("Authorization")) : false;
      if (!user?.email || !isAdmin) return json({ error: "Admins only" }, 403);
      adminUser = { id: user.id, email: user.email };
    }
    try {
      if (body.action === "status") {
        const from = Deno.env.get("EMAIL_FROM") || null;
        let domains: Awaited<ReturnType<typeof listDomains>> = [];
        let domainsError: string | null = null;
        try { domains = await listDomains(); } catch (e) { domainsError = e instanceof Error ? e.message : String(e); }
        const fromDomain = from?.split("@")[1]?.toLowerCase() ?? null;
        const fromVerified = !!fromDomain && domains.some((d) => d.name.toLowerCase() === fromDomain && d.status === "verified");
        return json({
          resend_key: !!Deno.env.get("RESEND_API_KEY"),
          email_from: from, using_sandbox: !from, sandbox_from: SANDBOX_FROM,
          from_name: Deno.env.get("EMAIL_FROM_NAME") || "Gee from VenturePrep",
          reply_to: Deno.env.get("EMAIL_REPLY_TO") || null,
          site_url: siteUrl(), domains, domains_error: domainsError, from_domain_verified: fromVerified,
        });
      }
      if (body.action === "test") {
        const to = adminUser ? adminUser.email : String(body.to ?? "");
        if (!adminUser && !/^[a-z+.-]+@resend\.dev$/i.test(to)) return json({ error: "test sends only go to Resend test inboxes (…@resend.dev)" }, 400);
        const r = await sendLogged(admin, {
          to, userId: adminUser?.id ?? null, template: "test", category: "essential",
          email: welcomeEmail("Test", "founder", { items: ["1 deck review", "1 investor meeting", "2 investor profiles"], endsAt: new Date(Date.now() + 7 * 86_400_000) }),
        });
        return json({ ...r, to, from: Deno.env.get("EMAIL_FROM") || `${SANDBOX_FROM} (sandbox)` }, r.status === "failed" ? 502 : 200);
      }
      if (body.action === "missed" || body.action === "catch_up") {
        const { data, error } = await admin.rpc("email_welcome_due", { _days: 3650, _limit: 100 });
        if (error) throw new Error(error.message);
        const due = (data ?? []) as Array<{ user_id: string; email: string }>;
        if (body.action === "missed") return json({ missed: due.length, capped: due.length >= 100 });
        if (!adminUser) return json({ error: "Admins only" }, 403);
        const out = { sent: 0, failed: 0, skipped: 0, errors: [] as string[] };
        for (const u of due.slice(0, 40)) {
          const r = await sendWelcome(admin, u.user_id, u.email);
          out[r.status]++;
          if (r.status === "failed" && r.reason && out.errors.length < 3 && !out.errors.includes(r.reason)) out.errors.push(r.reason);
          if (r.status === "failed" && out.failed >= 3 && out.sent === 0) break; // the sender is broken: stop, don't burn the list
        }
        return json({ ...out, left: Math.max(due.length - out.sent - out.skipped, 0) });
      }
      return json({ error: "unknown action" }, 400);
    } catch (e) {
      return json({ error: e instanceof Error ? e.message : String(e) }, e instanceof EmailError ? e.status : 500);
    }
  }

  // ── User mode: own welcome email, once ────────────────────────────────────
  const { data: { user } } = await userClient.auth.getUser();
  if (!user?.email) return json({ error: "Sign in first" }, 401);
  if (body.template !== "welcome") return json({ error: "Unknown template" }, 400);
  const r = await sendWelcome(admin, user.id, user.email);
  if (r.status === "sent") return json({ ok: true });
  if (r.status === "skipped") return json({ ok: true, already_sent: true });
  // The failure is in email_log; the email-sweep cron retries.
  return json({ ok: false, error: "Email could not be sent right now" });
});
