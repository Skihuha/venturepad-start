// ── send-email ──────────────────────────────────────────────────────────────
// Two callers:
//   1. A signed-in user: { "template": "welcome" } → sends the welcome email to
//      THEIR OWN address only, at most once per account (email_log). Users can't
//      choose the recipient, so this can't be used to spam anyone.
//   2. Internal ops (Bearer CRON_SECRET):
//        { "action": "domains" }                   → Resend domains + status
//        { "action": "test", "to": "…@resend.dev" } → sends a welcome email to a
//          Resend test inbox (delivered@resend.dev etc.) to check the setup.
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { authenticateScheduledRequest } from "../_shared/cron-secret.ts";
import { EmailError, listDomains, sendEmail, welcomeEmail } from "../_shared/email.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-region",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { /* empty body */ }

  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

  // ── Ops mode ──────────────────────────────────────────────────────────────
  if (typeof body.action === "string") {
    const denied = authenticateScheduledRequest(req);
    if (denied) return denied;
    try {
      if (body.action === "domains") return json({ domains: await listDomains() });
      if (body.action === "test") {
        const to = String(body.to ?? "");
        if (!/^[a-z+.-]+@resend\.dev$/i.test(to)) return json({ error: "test sends only go to Resend test inboxes (…@resend.dev)" }, 400);
        const id = await sendEmail(to, welcomeEmail("Test Founder"));
        return json({ ok: true, id, from: Deno.env.get("EMAIL_FROM") || "onboarding@resend.dev (sandbox)" });
      }
      return json({ error: "unknown action" }, 400);
    } catch (e) {
      return json({ error: e instanceof Error ? e.message : String(e) }, e instanceof EmailError ? e.status : 500);
    }
  }

  // ── User mode: own welcome email, once ────────────────────────────────────
  const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  const { data: { user } } = await userClient.auth.getUser();
  if (!user?.email) return json({ error: "Sign in first" }, 401);
  if (body.template !== "welcome") return json({ error: "Unknown template" }, 400);

  // Claim the slot first so two parallel calls can't both send.
  const { error: claimErr } = await admin.from("email_log").insert({ user_id: user.id, template: "welcome", recipient: user.email });
  if (claimErr) {
    if (claimErr.code === "23505") return json({ ok: true, already_sent: true });
    console.error("email_log insert failed", claimErr.message);
    return json({ error: "Could not record the email" }, 500);
  }

  const [{ data: profile }, { data: role }] = await Promise.all([
    admin.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
    admin.rpc("current_app_role", { _user_id: user.id }),
  ]);
  const firstName = String(profile?.full_name || user.user_metadata?.full_name || user.user_metadata?.name || "").split(" ")[0];
  try {
    const id = await sendEmail(user.email, welcomeEmail(firstName, typeof role === "string" ? role : "founder"));
    await admin.from("email_log").update({ provider_id: id, sent_at: new Date().toISOString() })
      .eq("user_id", user.id).eq("template", "welcome");
    return json({ ok: true });
  } catch (e) {
    // Release the slot so a later sign-in can retry.
    await admin.from("email_log").delete().eq("user_id", user.id).eq("template", "welcome");
    const msg = e instanceof Error ? e.message : String(e);
    // Resend refuses everyone but the account owner until a sending domain is
    // verified. That's a setup gap, not a request failure: answer 200 so the
    // browser doesn't log an error on every sign-in. The slot was released
    // above, so the email goes out on a later sign-in once the domain is live.
    const status = e instanceof EmailError ? e.status : 0;
    if (status === 403 || /verify a domain|testing emails|domain is not verified/i.test(msg)) {
      console.warn("welcome email skipped: no verified sending domain yet");
      return json({ ok: false, skipped: "sending_domain_not_verified" });
    }
    console.error("welcome email failed", msg);
    return json({ error: "Email could not be sent" }, 502);
  }
});
