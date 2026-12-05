// ── App email via Resend ─────────────────────────────────────────────────────
// TypeScript port of backend/app/services/resend_service.py (same branded layout).
// Secrets (Supabase → Edge Functions → Secrets):
//   RESEND_API_KEY   required
//   EMAIL_FROM       sender address on a domain VERIFIED in Resend, e.g. vee@ventureprep.com.
//                    Unset = Resend's sandbox sender (onboarding@resend.dev), which only
//                    delivers to the Resend account owner's own inbox.
//   EMAIL_FROM_NAME  display name (default "Vee from VenturePrep")
//   EMAIL_REPLY_TO   optional reply-to
//   SITE_URL         app URL used in links

const RESEND_API = "https://api.resend.com";
const BRAND_GOLD = "#C9A84C";
const BRAND_BLACK = "#0A0A0A";

export const SANDBOX_FROM = "onboarding@resend.dev";

export function siteUrl(): string {
  return (Deno.env.get("SITE_URL") || "https://venture-prep-start.lovable.app").replace(/\/$/, "");
}

// The published host answers deep links on a fresh load with "Not Found", so links in
// emails point at the home page and the app moves itself (frontend lib/auth-redirect.ts).
export function appLink(path: string): string {
  return `${siteUrl()}/?to=${encodeURIComponent(path)}`;
}
export function dataroomLink(token: string): string {
  return `${siteUrl()}/?d=${encodeURIComponent(token)}`;
}

function fromHeader(): string {
  const email = Deno.env.get("EMAIL_FROM") || SANDBOX_FROM;
  if (email === SANDBOX_FROM) return `VenturePrep <${SANDBOX_FROM}>`;
  return `${Deno.env.get("EMAIL_FROM_NAME") || "Vee from VenturePrep"} <${email}>`;
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}

export function baseHtml(body: string, preheader = ""): string {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1.0"/><title>VenturePrep</title></head>
<body style="margin:0;padding:0;background:#f4f4f0;font-family:Georgia,serif;">
${preheader ? `<div style="display:none;max-height:0;overflow:hidden;">${escapeHtml(preheader)}</div>` : ""}
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f0;padding:32px 16px;"><tr><td align="center">
<table width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden;">
<tr><td style="background:${BRAND_BLACK};padding:22px 32px;">
  <span style="font-family:Arial,sans-serif;font-size:18px;font-weight:700;color:${BRAND_GOLD};letter-spacing:0.04em;">VenturePrep</span>
</td></tr>
<tr><td style="padding:36px 32px;">${body}</td></tr>
<tr><td style="padding:20px 32px;background:#fafaf8;font-family:Arial,sans-serif;font-size:12px;color:#888;line-height:1.6;">
  You're receiving this because you have a VenturePrep account.<br/>
  <a href="${siteUrl()}" style="color:#888;">${siteUrl().replace(/^https?:\/\//, "")}</a>
</td></tr>
</table></td></tr></table></body></html>`;
}

export interface RenderedEmail { subject: string; html: string; text: string }

export function welcomeEmail(firstName: string, role = "founder"): RenderedEmail {
  const roleCopy: Record<string, [string, string]> = {
    founder: [
      "Welcome to your fundraising command centre.",
      "I'll be walking alongside you as you prepare to raise. Think of me as your behind-the-scenes advisor — always on, always honest.",
    ],
    advisor: [
      "Welcome to the Advisor Panel.",
      "You've joined a network of operators helping founders become fundable. Your panel is ready.",
    ],
    investor: [
      "Welcome to VenturePrep for investors.",
      "You'll see investor-ready founders with structured data on their traction, team and raise.",
    ],
  };
  const [headline, tagline] = roleCopy[role] ?? roleCopy.founder;
  const name = escapeHtml(firstName || "there");
  const dashboard = appLink(`/${role === "advisor" ? "advisor/dashboard" : role === "investor" ? "investor/dashboard" : "dashboard"}`);
  const html = baseHtml(`
    <h2 style="margin:0 0 6px;font-size:26px;font-weight:700;color:${BRAND_BLACK};font-family:Georgia,serif;">Hi ${name}, welcome aboard.</h2>
    <p style="margin:0 0 4px;font-size:13px;color:${BRAND_GOLD};font-family:Arial,sans-serif;font-weight:700;letter-spacing:0.05em;">— Vee, VenturePrep</p>
    <p style="margin:20px 0 28px;font-size:15px;color:#444;font-family:Arial,sans-serif;line-height:1.8;">${tagline}</p>
    <div style="background:#fafaf8;border-left:4px solid ${BRAND_GOLD};padding:20px 24px;border-radius:0 8px 8px 0;margin-bottom:28px;">
      <p style="margin:0;font-size:15px;font-weight:700;color:${BRAND_BLACK};font-family:Arial,sans-serif;">${headline}</p>
    </div>
    <div style="text-align:center;">
      <a href="${dashboard}" style="display:inline-block;background:${BRAND_BLACK};color:${BRAND_GOLD};text-decoration:none;padding:14px 36px;border-radius:8px;font-size:14px;font-weight:700;font-family:Arial,sans-serif;letter-spacing:0.05em;">Open Your Dashboard →</a>
    </div>`, `Welcome to VenturePrep, ${firstName || "founder"}.`);
  const text = `Hi ${firstName || "there"}, welcome aboard.\n\n${tagline}\n\n${headline}\n\nOpen your dashboard: ${dashboard}\n\n— Vee, VenturePrep`;
  return { subject: `Hi ${firstName || "there"}, I'm Vee — let's get you investor-ready`, html, text };
}

export class EmailError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

/** Sends through Resend. Returns Resend's email id. */
export async function sendEmail(to: string, email: RenderedEmail): Promise<string> {
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) throw new EmailError("RESEND_API_KEY is not set", 503);
  const replyTo = Deno.env.get("EMAIL_REPLY_TO");
  const res = await fetch(`${RESEND_API}/emails`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: fromHeader(), to: [to], subject: email.subject, html: email.html, text: email.text,
      ...(replyTo ? { reply_to: replyTo } : {}),
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new EmailError(body?.message || `Resend returned ${res.status}`, res.status);
  return String(body?.id ?? "");
}

/** Domains on the Resend account and their verification status (no secrets). */
export async function listDomains(): Promise<Array<{ name: string; status: string; region: string }>> {
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) throw new EmailError("RESEND_API_KEY is not set", 503);
  const res = await fetch(`${RESEND_API}/domains`, { headers: { Authorization: `Bearer ${key}` } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new EmailError(body?.message || `Resend returned ${res.status}`, res.status);
  return (body?.data ?? []).map((d: { name: string; status: string; region: string }) => ({ name: d.name, status: d.status, region: d.region }));
}
