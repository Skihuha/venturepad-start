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
// Brand: navy and green (same as the app).
export const BRAND_NAVY = "#0F1419";
export const BRAND_GREEN = "#7ED957";
const BRAND_BLACK = BRAND_NAVY;
/** Replaced by the mailer with the unsubscribe / settings footer for that email. */
export const FOOTER_SLOT = "<!--VP_FOOTER-->";

export const SANDBOX_FROM = "onboarding@resend.dev";

export function siteUrl(): string {
  return (Deno.env.get("SITE_URL") || "https://ventureprepservices.com").replace(/\/$/, "");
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
<html lang="en"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1.0"/><meta name="color-scheme" content="light"/><title>VenturePrep</title></head>
<body style="margin:0;padding:0;background:#f2f4f3;font-family:Arial,sans-serif;">
${preheader ? `<div style="display:none;max-height:0;overflow:hidden;">${escapeHtml(preheader)}</div>` : ""}
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f2f4f3;padding:24px 12px;"><tr><td align="center">
<table width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden;">
<tr><td style="background:${BRAND_NAVY};padding:20px 28px;">
  <span style="font-family:Arial,sans-serif;font-size:18px;font-weight:700;color:${BRAND_GREEN};letter-spacing:0.02em;">VenturePrep</span>
</td></tr>
<tr><td style="padding:32px 28px;">${body}</td></tr>
<tr><td style="padding:18px 28px;background:#f7f8f7;font-family:Arial,sans-serif;font-size:12px;color:#777;line-height:1.6;">
  ${FOOTER_SLOT}
  <a href="${siteUrl()}" style="color:#777;">${siteUrl().replace(/^https?:\/\//, "")}</a>
</td></tr>
</table></td></tr></table></body></html>`;
}

/** A navy button with white text, readable in every mail app. */
export function button(href: string, label: string): string {
  return `<a href="${href}" style="display:inline-block;background:${BRAND_NAVY};color:#ffffff;text-decoration:none;padding:13px 26px;border-radius:8px;font-size:15px;font-weight:700;font-family:Arial,sans-serif;">${escapeHtml(label)}</a>`;
}
export const P_STYLE = "margin:0 0 14px;font-family:Arial,sans-serif;font-size:15px;color:#333;line-height:1.6;";
export const H_STYLE = `margin:0 0 12px;font-size:22px;font-weight:700;font-family:Arial,sans-serif;color:${BRAND_NAVY};`;

export interface RenderedEmail { subject: string; html: string; text: string; attachments?: Array<{ filename: string; content: string }> }

export interface WelcomeGift { items: string[]; endsAt: Date | null }

/** Welcome, by role. Founders see their free starter package and one first step. */
export function welcomeEmail(firstName: string, role = "founder", gift?: WelcomeGift | null): RenderedEmail {
  const name = escapeHtml(firstName || "there");
  const plain = firstName || "there";
  if (role === "advisor" || role === "investor") {
    const isAdv = role === "advisor";
    const lines = isAdv
      ? ["Thanks for applying to advise founders on VenturePrep.", "We review every application by hand, usually within 48 hours. We'll email you as soon as you're approved."]
      : ["Thanks for joining VenturePrep as an investor.", "We check every investor account by hand, usually within 48 hours. We'll email you as soon as you're approved."];
    const href = appLink(isAdv ? "/advisor/panel" : "/investor/dashboard");
    const html = baseHtml(`
      <h2 style="${H_STYLE}">Hi ${name}, welcome.</h2>
      ${lines.map((l) => `<p style="${P_STYLE}">${escapeHtml(l)}</p>`).join("")}
      <p style="${P_STYLE}">${isAdv ? "Meanwhile, you can finish your profile: a photo, a short bio and your areas of expertise help founders choose you." : "Meanwhile, you can look at this week's market signals."}</p>
      <p style="margin:22px 0 0;">${button(href, isAdv ? "Finish your profile" : "Open VenturePrep")}</p>`, "Your application is in. Here's what happens next.");
    const text = `Hi ${plain}, welcome.\n\n${lines.join("\n")}\n\n${href}\n\n— VenturePrep`;
    return { subject: isAdv ? "Your advisor application is in" : "Welcome to VenturePrep", html, text };
  }
  const until = gift?.endsAt ? gift.endsAt.toLocaleDateString("en-KE", { day: "numeric", month: "long", timeZone: "Africa/Nairobi" }) : null;
  const giftBlock = gift?.items.length
    ? `<div style="background:#f1faec;border-left:4px solid ${BRAND_GREEN};padding:16px 18px;border-radius:0 8px 8px 0;margin:0 0 20px;">
        <p style="margin:0 0 6px;font-family:Arial,sans-serif;font-size:15px;font-weight:700;color:${BRAND_NAVY};">Your free starter package${until ? `, until ${escapeHtml(until)}` : ""}</p>
        <p style="margin:0;font-family:Arial,sans-serif;font-size:14px;color:#333;line-height:1.6;">${gift.items.map(escapeHtml).join(" · ")}</p>
      </div>` : "";
  const start = appLink("/agent0");
  const html = baseHtml(`
    <h2 style="${H_STYLE}">Hi ${name}, welcome to VenturePrep.</h2>
    <p style="${P_STYLE}">I'm Vee. I'll help you get ready to raise: know where you stand, fix your deck, practise the hard questions, and find investors who fit.</p>
    ${giftBlock}
    <p style="${P_STYLE}"><strong>Your first step: Founder DNA.</strong> 12 questions, about 6 minutes, free. Every other tool uses it to tailor its advice to you.</p>
    <p style="margin:22px 0 0;">${button(start, "Start Founder DNA")}</p>`, gift?.items.length ? "Your free starter package is ready." : "Your first step takes about 6 minutes.");
  const text = `Hi ${plain}, welcome to VenturePrep.\n\n` +
    (gift?.items.length ? `Your free starter package${until ? `, until ${until}` : ""}: ${gift.items.join(", ")}\n\n` : "") +
    `Your first step: Founder DNA. 12 questions, about 6 minutes, free.\n${start}\n\n— Vee, VenturePrep`;
  return { subject: gift?.items.length ? `Welcome, ${plain}: your free starter package is ready` : `Welcome to VenturePrep, ${plain}`, html, text };
}

/** Advisor or investor application decision. */
export function decisionEmail(firstName: string, role: "advisor" | "investor", approved: boolean, note?: string | null): RenderedEmail {
  const name = escapeHtml(firstName || "there");
  const what = role === "advisor" ? "advisor application" : "investor account";
  const href = appLink(role === "advisor" ? "/advisor/panel" : "/investor/dashboard");
  const subject = approved ? `You're approved on VenturePrep` : `About your ${what}`;
  const body = approved
    ? `<p style="${P_STYLE}">Good news: your ${what} is approved. ${role === "advisor" ? "Founders can now find and book you." : "You can now see investor-ready founders and market signals."}</p><p style="margin:22px 0 0;">${button(href, "Open VenturePrep")}</p>`
    : `<p style="${P_STYLE}">Thank you for applying. We can't approve your ${what} right now.</p>${note ? `<p style="${P_STYLE}">${escapeHtml(note)}</p>` : ""}<p style="${P_STYLE}">You're welcome to reply to this email with more about your background.</p>`;
  const html = baseHtml(`<h2 style="${H_STYLE}">Hi ${name},</h2>${body}`, subject);
  const text = approved
    ? `Hi ${firstName || "there"},\n\nYour ${what} is approved.\n${href}\n\n— VenturePrep`
    : `Hi ${firstName || "there"},\n\nThank you for applying. We can't approve your ${what} right now.${note ? `\n\n${note}` : ""}\n\nYou're welcome to reply with more about your background.\n\n— VenturePrep`;
  return { subject, html, text };
}

export function receiptEmail(opts: { item: string; amountKes: number; reference: string; paidAt: Date; endsAt?: Date | null; channel?: string }): RenderedEmail {
  const when = opts.paidAt.toLocaleString("en-KE", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Nairobi" });
  const until = opts.endsAt ? opts.endsAt.toLocaleString("en-KE", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Nairobi" }) : null;
  const amount = `KES ${Math.round(opts.amountKes).toLocaleString("en-KE")}`;
  const rows: Array<[string, string]> = [
    ["Item", opts.item], ["Amount", amount], ["Paid", `${when} (Nairobi)`],
    ...(opts.channel ? [["Method", opts.channel === "mobile_money" ? "M-Pesa" : opts.channel === "card" ? "Card" : opts.channel] as [string, string]] : []),
    ...(until ? [["Active until", `${until} (Nairobi)`] as [string, string]] : []),
    ["Reference", opts.reference],
  ];
  const html = baseHtml(`
    <h2 style="margin:0 0 16px;font-size:22px;font-weight:700;color:${BRAND_BLACK};font-family:Georgia,serif;">Payment received</h2>
    <table cellpadding="0" cellspacing="0" style="width:100%;font-family:Arial,sans-serif;font-size:14px;color:#333;">
      ${rows.map(([k, v]) => `<tr><td style="padding:6px 0;color:#888;width:40%;">${escapeHtml(k)}</td><td style="padding:6px 0;font-weight:600;">${escapeHtml(v)}</td></tr>`).join("")}
    </table>
    <p style="margin:24px 0 0;font-size:13px;color:#666;font-family:Arial,sans-serif;">Prices include VAT. Keep this email as your receipt.</p>
    <div style="text-align:center;margin-top:24px;">${button(appLink("/credits"), "See your package")}</div>`,
    `Receipt: ${opts.item}, ${amount}`);
  const text = `Payment received\n\n${rows.map(([k, v]) => `${k}: ${v}`).join("\n")}\n\nPrices include VAT. Keep this email as your receipt.`;
  return { subject: `Receipt: ${opts.item} (${amount})`, html, text };
}

export class EmailError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

/** Sends through Resend. Returns Resend's email id. */
export async function sendEmail(to: string, email: RenderedEmail, headers?: Record<string, string>): Promise<string> {
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) throw new EmailError("RESEND_API_KEY is not set", 503);
  const replyTo = Deno.env.get("EMAIL_REPLY_TO");
  const res = await fetch(`${RESEND_API}/emails`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: fromHeader(), to: [to], subject: email.subject, html: email.html, text: email.text,
      ...(replyTo ? { reply_to: replyTo } : {}),
      ...(headers && Object.keys(headers).length ? { headers } : {}),
      ...(email.attachments?.length ? { attachments: email.attachments } : {}),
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
