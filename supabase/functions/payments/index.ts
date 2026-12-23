// ── payments: Paystack (M-Pesa + card) for packages and advisor jobs ─────────
// Prices are always worked out here, never taken from the browser.
//   checkout {product_id | job_id, method: "mpesa" | "checkout", phone?, return_to?}
//     mpesa    → STK push to the founder's phone; the app then polls `status`.
//     checkout → Paystack hosted page (card or M-Pesa); the founder comes back to return_to.
//   status {reference} → our record; if still pending, asks Paystack and fulfils on success.
//   Paystack webhook (x-paystack-signature) → charge.success fulfils the payment.
// Fulfilment (pass for a package; held money + advisor split for a job) happens in
// the database function billing_fulfil, which is idempotent.
import { serve } from "../_shared/trace.ts";
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";
import { advisorPriceUsd, kenyanPhone, KES_PER_USD, TIER, reversalFrom, validSignature } from "../_shared/payments-core.ts";
import { receiptEmail } from "../_shared/email.ts";
import { sendLogged } from "../_shared/mailer.ts";
import { logError } from "../_shared/error-log.ts";
import { allow, daily } from "../_shared/rate-limit.ts";
import { BodyError, readJson } from "../_shared/body.ts";

import { withErrorCode } from "../_shared/respond.ts";
import { setAiAgent } from "../_shared/ai-usage.ts";
setAiAgent("payments");
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-region",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(withErrorCode(body, status)), { status, headers: { ...CORS, "Content-Type": "application/json" } });
class HttpError extends Error { constructor(public status: number, message: string, public code?: string) { super(message); } }

const PAYSTACK = "https://api.paystack.co";

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const secret = Deno.env.get("PAYSTACK_SECRET_KEY") ?? "";

  // Paystack webhook: signed with our secret key. 200 once handled; 500 on failure so Paystack retries.
  const signature = req.headers.get("x-paystack-signature");
  if (signature) {
    const declared = Number(req.headers.get("content-length") ?? NaN);
    if (Number.isFinite(declared) && declared > 262_144) return json({ error: "webhook too large" }, 413);
    const raw = await req.text();
    if (raw.length > 262_144) return json({ error: "webhook too large" }, 413);
    if (!secret || !(await validSignature(raw, signature, secret))) return json({ error: "bad signature" }, 401);
    // deno-lint-ignore no-explicit-any
    let evt: any = null;
    try {
      evt = JSON.parse(raw);
      if (evt?.event === "charge.success" && evt.data?.reference) {
        const r = await fulfil(admin, evt.data);
        console.log("payments webhook", evt.data.reference, JSON.stringify(r));
      }
      const rev = reversalFrom(evt);
      if (rev) {
        const { data, error } = await admin.rpc("billing_reverse", { _reference: rev.reference, _kind: rev.kind, _data: { event: evt.event, id: evt.data?.id ?? null } });
        if (error) throw new Error(`billing_reverse: ${error.message}`);
        console.log("payments webhook", evt.event, rev.reference, JSON.stringify(data));
      }
    } catch (e) {
      // Tell Paystack it failed so it retries later (fulfil and reverse are idempotent).
      console.error("payments webhook", e);
      await logError("payments-webhook", (e as Error)?.message ?? String(e), { event: evt?.event, reference: evt?.data?.reference });
      return json({ error: "webhook failed" }, 500);
    }
    return json({ ok: true });
  }

  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return json({ error: "Sign in to pay", code: "auth_required" }, 401);
  const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: authHeader } } });
  const { data: { user } } = await userClient.auth.getUser();
  if (!user) return json({ error: "Your session has ended — sign in again", code: "auth_required" }, 401);
  try {
    if (!secret) throw new HttpError(503, "Payments are not switched on yet. Please try again later.", "payments_off");
    const body = await readJson<{ action?: string; [k: string]: unknown }>(req, 32_000);
    if (body.action === "checkout") {
      // Starting a checkout creates a pending payment and calls Paystack; cap how
      // many a single account can open (Audit 01, B5).
      if (!(await allow(admin, { key: `pay:checkout:${user.id}`, limit: 12, windowS: 3600 }, daily("pay-checkout", user.id, 40)))) {
        throw new HttpError(429, "Too many payment attempts. Please wait a little and try again.", "rate_limited");
      }
      return json(await checkout(admin, secret, user, body, req));
    }
    if (body.action === "status") return json(await status(admin, secret, user.id, body));
    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message, code: e.code }, e.status);
    if (e instanceof BodyError) return json({ error: e.message, code: e.code }, e.status);
    console.error("payments", e);
    await logError("payments", (e as Error)?.message ?? String(e), null, user.id);
    return json({ error: "Payment could not start. You have not been charged." }, 500);
  }
});

/** Admin-set exchange rate (app_settings.kes_per_usd), else the default in payments-core. */
async function kesPerUsd(admin: SupabaseClient): Promise<number> {
  const { data } = await admin.from("app_settings").select("value").eq("key", "kes_per_usd").maybeSingle();
  const n = Number(data?.value);
  return Number.isFinite(n) && n >= 50 && n <= 500 ? n : KES_PER_USD;
}

const reference = () => `vp_${Date.now().toString(36)}_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`;

async function paystack(secret: string, path: string, init: RequestInit = {}) {
  const res = await fetch(`${PAYSTACK}${path}`, {
    ...init,
    signal: init.signal ?? AbortSignal.timeout(15_000),
    headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
  const body = await res.json().catch(() => ({}));
  return { ok: res.ok && body?.status !== false, body };
}

function safeReturn(req: Request, returnTo: unknown): string {
  const site = (Deno.env.get("SITE_URL") ?? req.headers.get("origin") ?? "").replace(/\/+$/, "");
  const path = typeof returnTo === "string" && returnTo.startsWith("/") && !returnTo.startsWith("//") ? returnTo : "/credits";
  return `${site}${path}`;
}

// ── checkout ───────────────────────────────────────────────────────────────
async function checkout(admin: SupabaseClient, secret: string, user: { id: string; email?: string }, b: any, req: Request) {
  const method = b.method === "mpesa" ? "mpesa" : "checkout";
  let row: Record<string, unknown>;
  let label: string;

  if (typeof b.product_id === "string") {
    const { data: prod } = await admin.from("billing_products").select("id, name, price_kes, public, active").eq("id", b.product_id).maybeSingle();
    if (!prod || !prod.active || !prod.public || prod.price_kes <= 0) throw new HttpError(404, "That package isn't available.");
    row = { kind: "package", product_id: prod.id, amount_kes: prod.price_kes };
    label = prod.name;
  } else if (typeof b.job_id === "string") {
    const { data: job } = await admin.from("advisor_requests")
      .select("id, founder_id, user_id, advisor_id, service_type, turnaround_tier, payment_status, status, price_usd").eq("id", b.job_id).maybeSingle();
    let mine = !!job && job.user_id === user.id;
    if (job && !mine && job.founder_id) {
      const { data: fp } = await admin.from("founder_profiles").select("id").eq("id", job.founder_id).eq("user_id", user.id).maybeSingle();
      mine = !!fp;
    }
    if (!job || !mine) throw new HttpError(404, "We couldn't find that request.");
    if (["held", "released", "transferred"].includes(job.payment_status ?? "")) throw new HttpError(409, "This request is already paid.", "already_paid");
    // Founders pay once the advisor has said yes, so a request nobody answers never holds their money.
    if (!["accepted", "review_accepted", "in_progress", "revision_requested", "delivered"].includes(job.status ?? "")) {
      throw new HttpError(409, "Your advisor hasn't accepted this request, so there's nothing to pay yet.", "not_accepted");
    }
    const { data: profile } = await admin.from("advisor_profiles").select("id, pricing, packages").eq("id", job.advisor_id).maybeSingle();
    if (!profile) throw new HttpError(404, "That advisor is no longer taking requests.");
    const tier = TIER[job.turnaround_tier] ? job.turnaround_tier : "standard";
    const usd = advisorPriceUsd(profile, job.service_type ?? "", tier);
    if (!(usd > 0)) throw new HttpError(409, "This advisor hasn't set a fee yet. You haven't been charged.", "no_price");
    await admin.from("advisor_requests").update({ price_usd: usd, tier_multiplier: TIER[tier] }).eq("id", job.id);
    // Never charge an amount the founder hasn't seen: show the new fee first, charge on the next try.
    if (Number(job.price_usd) !== usd) throw new HttpError(409, "The fee has changed since you asked. Check the new amount, then pay if you're happy with it.", "fee_changed");
    row = { kind: "advisor", advisor_job_id: job.id, advisor_id: String(job.advisor_id), amount_kes: Math.round(usd * (await kesPerUsd(admin))) };
    label = `Advisor: ${job.service_type ?? "review"}`;
  } else {
    throw new HttpError(400, "Choose a package or an advisor request to pay for.");
  }

  const phone = method === "mpesa" ? kenyanPhone(b.phone) : null;
  if (method === "mpesa" && !phone) throw new HttpError(400, "Enter your M-Pesa number, e.g. 0712 345 678.", "bad_phone");
  const email = user.email || `${user.id}@users.ventureprep.app`;
  const ref = reference();
  const { data: pay, error } = await admin.from("billing_payments")
    .insert({ ...row, user_id: user.id, reference: ref, status: "pending", method, phone })
    .select("id, amount_kes").single();
  if (error || !pay) throw new Error(`insert payment: ${error?.message}`);
  const metadata = { payment_id: pay.id, user_id: user.id, kind: row.kind, label };

  if (method === "mpesa") {
    const r = await paystack(secret, "/charge", {
      method: "POST",
      body: JSON.stringify({ email, amount: pay.amount_kes * 100, currency: "KES", reference: ref, mobile_money: { phone, provider: "mpesa" }, metadata }),
    });
    if (!r.ok) {
      await admin.from("billing_payments").update({ status: "failed", paystack: r.body }).eq("id", pay.id);
      throw new HttpError(502, r.body?.data?.message || r.body?.message || "M-Pesa didn't accept the request. Check the number and try again.", "paystack_error");
    }
    return {
      reference: ref, amount_kes: pay.amount_kes, method, status: "pending",
      message: r.body?.data?.display_text || `Check your phone (${phone}) and enter your M-Pesa PIN to pay KES ${pay.amount_kes}.`,
    };
  }

  const r = await paystack(secret, "/transaction/initialize", {
    method: "POST",
    body: JSON.stringify({
      email, amount: pay.amount_kes * 100, currency: "KES", reference: ref,
      callback_url: safeReturn(req, b.return_to), channels: ["mobile_money", "card"], metadata,
    }),
  });
  if (!r.ok || !r.body?.data?.authorization_url) {
    await admin.from("billing_payments").update({ status: "failed", paystack: r.body }).eq("id", pay.id);
    throw new HttpError(502, r.body?.message || "Checkout could not start. You have not been charged.", "paystack_error");
  }
  return { reference: ref, amount_kes: pay.amount_kes, method, status: "pending", authorization_url: r.body.data.authorization_url };
}

// ── status ─────────────────────────────────────────────────────────────────
async function status(admin: SupabaseClient, secret: string, uid: string, b: any) {
  const ref = String(b.reference ?? "");
  const { data: pay } = await admin.from("billing_payments")
    .select("id, user_id, kind, product_id, advisor_job_id, amount_kes, status, created_at").eq("reference", ref).maybeSingle();
  if (!pay || pay.user_id !== uid) throw new HttpError(404, "We couldn't find that payment.");
  if (pay.status === "pending") {
    const r = await paystack(secret, `/transaction/verify/${encodeURIComponent(ref)}`);
    const d = r.body?.data;
    if (r.ok && d?.status === "success") {
      await fulfil(admin, d);
    } else if (r.ok && (d?.status === "failed" || d?.status === "abandoned" || d?.status === "reversed")) {
      await admin.from("billing_payments").update({ status: d.status === "abandoned" ? "abandoned" : "failed", paystack: d }).eq("id", pay.id).eq("status", "pending");
    } else if (Date.now() - new Date(pay.created_at).getTime() > 30 * 60_000) {
      await admin.from("billing_payments").update({ status: "abandoned" }).eq("id", pay.id).eq("status", "pending");
    }
  }
  const { data: now } = await admin.from("billing_payments").select("status, kind, product_id, advisor_job_id, amount_kes").eq("id", pay.id).single();
  const message = now?.status === "success" ? "Paid — thank you." : now?.status === "pending" ? "Waiting for your payment…"
    : failMsg(now?.status);
  return { reference: ref, ...now, message };
}
const failMsg = (s?: string) => s === "abandoned" ? "The payment wasn't completed. You can try again." : "The payment didn't go through. You have not been charged.";

async function fulfil(admin: SupabaseClient, d: any) {
  const { data, error } = await admin.rpc("billing_fulfil", {
    _reference: String(d.reference), _amount: Math.round(Number(d.amount) || 0), _currency: String(d.currency ?? ""),
    _channel: String(d.channel ?? ""), _data: { id: d.id, status: d.status, channel: d.channel, paid_at: d.paid_at, gateway_response: d.gateway_response, customer: d.customer?.email ?? null },
  });
  if (error) throw new Error(`billing_fulfil: ${error.message}`);
  // Receipt email, once: only when this call did the fulfilment.
  if (data?.ok && !data?.already) {
    try { await sendReceipt(admin, String(d.reference), String(d.channel ?? ""), d.paid_at); } catch (e) { console.error("receipt email:", (e as Error).message); }
  }
  return data;
}

async function sendReceipt(admin: SupabaseClient, reference: string, channel: string, paidAt?: string) {
  const { data: pay } = await admin.from("billing_payments")
    .select("id, user_id, kind, product_id, amount_kes").eq("reference", reference).maybeSingle();
  if (!pay) return;
  const { data: u } = await admin.auth.admin.getUserById(pay.user_id);
  const to = u?.user?.email;
  if (!to) return;
  let item = "Advisor session";
  let endsAt: Date | null = null;
  if (pay.kind === "package" && pay.product_id) {
    const { data: prod } = await admin.from("billing_products").select("name").eq("id", pay.product_id).maybeSingle();
    item = prod?.name ?? pay.product_id;
    const { data: pass } = await admin.from("billing_passes").select("ends_at").eq("payment_id", pay.id).maybeSingle();
    endsAt = pass?.ends_at ? new Date(pass.ends_at) : null;
  }
  await sendLogged(admin, {
    to, userId: pay.user_id, template: "receipt", category: "essential", dedupeKey: `receipt:${pay.id}`,
    email: receiptEmail({ item, amountKes: pay.amount_kes, reference, paidAt: paidAt ? new Date(paidAt) : new Date(), endsAt, channel }),
  });
}
