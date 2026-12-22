// ── health ──────────────────────────────────────────────────────────────────
//   GET /health            → { ok, checks: { database, scheduled_jobs, email, ai } }
//                            200 when all pass, 503 otherwise. Public (no details),
//                            for an uptime monitor such as UptimeRobot or Better Stack.
//                            Also capacity (database, files, connections under 90% of the plan)
//                            and background_calls (scheduled calls answered), from infra_snapshot().
//   GET /health?metrics=1  → with the cron secret: the raw numbers, for a monitoring tool.
//   GET /health?digest=1   → with the cron secret: emails every admin a summary of
//                            the last 24 hours if anything went wrong (cron
//                            'error-digest-daily', 08:41 Nairobi).
import { serviceKey as getServiceKey } from "../_shared/keys.ts";
import { serve } from "../_shared/trace.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { authenticateScheduledRequest } from "../_shared/cron-secret.ts";
import { appLink, baseHtml, escapeHtml, type RenderedEmail } from "../_shared/email.ts";
import { emailOfUser, sendLogged } from "../_shared/mailer.ts";
import { digestWorthSending, healthChecks, type Infra, infraChecks, infraWarnings, limitsFromEnv, type Snapshot } from "../_shared/health-core.ts";
import { nairobiDay } from "../_shared/tz.ts";
import { agentVerdicts, effectiveChains, probeGroqModel } from "../_shared/ai-probe.ts";

import { withErrorCode } from "../_shared/respond.ts";
import { setAiAgent } from "../_shared/ai-usage.ts";
setAiAgent("health");
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(withErrorCode(body, status)), { status, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  const url = new URL(req.url);
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, getServiceKey(), { auth: { persistSession: false } });

  // ?models=1 — live check of every Groq model the agents use (6 runs an hour, app-wide).
  if (url.searchParams.get("models") === "1") {
    const { data: allowed } = await admin.rpc("rl_hit", { _key: "health:models", _limit: 6, _window_seconds: 3600 });
    if (allowed === false) return json({ error: "Checked recently; try again within the hour.", code: "rate_limited" }, 429);
    const key = Deno.env.get("GROQ_API_KEY");
    if (!key) return json({ ok: false, error: "GROQ_API_KEY is not set" }, 503);
    const chains = effectiveChains((k) => Deno.env.get(k));
    const models = [...new Set(Object.values(chains).flat().filter((e) => e.startsWith("groq:")).map((e) => e.slice(5)))];
    const results = await Promise.all(models.map((m) => probeGroqModel(key, m)));
    const agents = agentVerdicts(chains, results);
    const allOk = Object.values(agents).every((a) => a.ok);
    return json({ ok: allOk, checked_at: new Date().toISOString(), agents, models: results }, allOk ? 200 : 503);
  }

  const [{ data, error }, infraRes] = await Promise.all([admin.rpc("health_snapshot"), admin.rpc("infra_snapshot")]);
  if (error) console.error("[health] snapshot:", error.message);
  const snap = (error ? null : data) as Snapshot | null;
  const aiLimit = Number(Deno.env.get("AI_DAILY_CALLS") ?? "3500") || 3500;
  if (infraRes.error) console.error("[health] infra:", infraRes.error.message);
  const infra = (infraRes.error ? null : infraRes.data) as Infra | null;
  const limits = limitsFromEnv((k) => Deno.env.get(k));
  const checks: Record<string, boolean> = { ...healthChecks(snap, { aiLimit, aiKey: !!Deno.env.get("GROQ_API_KEY") || !!Deno.env.get("ANTHROPIC_API_KEY") }), ...infraChecks(infra, limits) };
  const ok = Object.values(checks).every(Boolean);

  const wantsMetrics = url.searchParams.get("metrics") === "1";
  if (!wantsMetrics && url.searchParams.get("digest") !== "1") return json({ ok, checks }, ok ? 200 : 503);

  const denied = authenticateScheduledRequest(req);
  if (denied) return denied;
  if (wantsMetrics) return json({ ok, checks, limits, infra });
  if (!snap) return json({ ok: false, error: "database unreachable" }, 503);
  const warnings = infraWarnings(infra, limits);
  if (!digestWorthSending(snap, warnings)) return json({ ok: true, sent: 0, reason: "nothing to report" });

  const day = nairobiDay();
  const email = digestEmail(snap, checks, aiLimit, warnings);
  const { data: admins } = await admin.from("user_roles").select("user_id").eq("role", "admin");
  let sent = 0;
  for (const a of admins ?? []) {
    const to = await emailOfUser(admin, a.user_id);
    if (!to) continue;
    const r = await sendLogged(admin, {
      to, userId: a.user_id, template: "error_digest", category: "essential", email,
      dedupeKey: `error_digest:${day}:${a.user_id}`,
    });
    if (r.status === "sent") sent++;
  }
  return json({ ok: true, sent });
});

function digestEmail(s: Snapshot, checks: Record<string, boolean>, aiLimit: number, warnings: string[]): RenderedEmail {
  const html: string[] = [];
  const text: string[] = [];
  const bad = Object.entries(checks).filter(([, v]) => !v).map(([k]) => k.replaceAll("_", " "));
  if (bad.length) {
    html.push(`<p><b>Failing now:</b> ${escapeHtml(bad.join(", "))}</p>`);
    text.push(`Failing now: ${bad.join(", ")}`);
  }
  if (warnings.length) {
    html.push(`<p><b>Watch</b></p><ul>${warnings.map((w) => `<li>${escapeHtml(w)}</li>`).join("")}</ul>`);
    text.push("Watch:", ...warnings.map((w) => `- ${w}`));
  }
  if (s.failed_jobs.length) {
    html.push(`<p><b>Scheduled jobs whose last run failed</b></p><ul>${s.failed_jobs.map((j) => `<li>${escapeHtml(j.job)}: ${escapeHtml(j.message ?? "")}</li>`).join("")}</ul>`);
    text.push("Scheduled jobs whose last run failed:", ...s.failed_jobs.map((j) => `- ${j.job}: ${j.message ?? ""}`));
  }
  if (s.errors_by_feature.length) {
    html.push(`<p><b>Errors (${s.errors_24h})</b></p><ul>${s.errors_by_feature.map((e) => `<li>${escapeHtml(e.feature)} × ${e.count}: ${escapeHtml(e.last ?? "")}</li>`).join("")}</ul>`);
    text.push(`Errors (${s.errors_24h}):`, ...s.errors_by_feature.map((e) => `- ${e.feature} x ${e.count}: ${e.last ?? ""}`));
  }
  const line = `Emails: ${s.emails_sent_24h} sent, ${s.emails_failed_24h} failed. AI calls: ${s.ai_calls_24h} of ${aiLimit} a day.`;
  html.push(`<p>${escapeHtml(line)}</p>`);
  text.push(line);
  const link = appLink("/admin/dashboard");
  html.push(`<p><a href="${link}">Open Admin</a></p>`);
  text.push(`Open Admin: ${link}`);
  return {
    subject: `VenturePrep: ${bad.length ? "something is failing" : "errors in the last 24 hours"}`,
    html: baseHtml(
      `<div class="vp-pad" style="padding:28px 40px;font-size:15px;line-height:1.5;color:#0F1419;"><h1 style="font-size:20px;margin:0 0 12px;">Last 24 hours</h1>${html.join("")}</div>`,
      "What went wrong in the last 24 hours",
    ),
    text: `Last 24 hours\n\n${text.join("\n")}\n`,
  };
}
