// ── App email via Resend ─────────────────────────────────────────────────────
// TypeScript port of backend/app/services/resend_service.py (same branded layout).
// Secrets (Supabase → Edge Functions → Secrets):
//   RESEND_API_KEY   required
//   EMAIL_FROM       sender address on a domain VERIFIED in Resend, e.g. vee@ventureprep.com.
//                    Unset = Resend's sandbox sender (onboarding@resend.dev), which only
//                    delivers to the Resend account owner's own inbox.
//   EMAIL_FROM_NAME  display name (default "MyGee from VenturePrep")
//   EMAIL_REPLY_TO   optional reply-to
//   SITE_URL         app URL used in links

// RESEND_API_BASE: only the local test stack sets it, to a stand-in that sends nothing.
const RESEND_API = Deno.env.get("RESEND_API_BASE") || "https://api.resend.com";
// Brand: navy and green (same as the app).
export const BRAND_NAVY = "#0F1419";
export const BRAND_GREEN = "#7ED957";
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
  return `${Deno.env.get("EMAIL_FROM_NAME") || "MyGee from VenturePrep"} <${email}>`;
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}

/** The logo on a dark background, served by the web app (frontend/public). */
export function logoUrl(): string {
  return `${siteUrl()}/ventureprep-logo-dark.png`;
}

/**
 * The frame every email uses: navy header with the logo and a green rule, an
 * optional navy hero under it, the white body, and the footer. Tables and inline
 * styles only, so it holds up in Gmail, Outlook and phone mail apps.
 */
export function baseHtml(body: string, preheader = "", hero = ""): string {
  const site = siteUrl();
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1.0"/><meta name="color-scheme" content="light only"/><meta name="supported-color-schemes" content="light"/><title>VenturePrep</title>
<style>@media (max-width:600px){.vp-pad{padding-left:22px!important;padding-right:22px!important}.vp-h1{font-size:26px!important}.vp-btn{display:block!important;text-align:center!important}}</style></head>
<body style="margin:0;padding:0;background:#e9eeeb;font-family:Arial,Helvetica,sans-serif;-webkit-text-size-adjust:100%;">
${preheader ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader)}&#8199;&#65279;&#847;&#8199;&#65279;&#847;&#8199;&#65279;&#847;</div>` : ""}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#e9eeeb;"><tr><td align="center" style="padding:28px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 2px 12px rgba(15,20,25,0.08);">
<tr><td align="center" bgcolor="${BRAND_NAVY}" style="background:${BRAND_NAVY};padding:26px 28px 20px;">
  <a href="${site}" style="text-decoration:none;"><img src="${logoUrl()}" width="150" height="91" alt="VenturePrep" style="display:block;border:0;width:150px;height:auto;max-width:150px;color:${BRAND_GREEN};font-family:Arial,sans-serif;font-size:24px;font-weight:700;"/></a>
</td></tr>
${hero ? `<tr><td bgcolor="${BRAND_NAVY}" class="vp-pad" style="background:${BRAND_NAVY};padding:4px 40px 36px;">${hero}</td></tr>` : ""}
<tr><td height="5" bgcolor="${BRAND_GREEN}" style="background:${BRAND_GREEN};height:5px;line-height:5px;font-size:0;">&nbsp;</td></tr>
<tr><td class="vp-pad" style="padding:36px 40px 32px;">${body}</td></tr>
<tr><td class="vp-pad" bgcolor="#f5f7f6" style="background:#f5f7f6;padding:22px 40px;border-top:1px solid #e6ebe8;font-family:Arial,sans-serif;font-size:12px;color:#7a837f;line-height:1.7;">
  ${FOOTER_SLOT}
  <a href="${site}" style="color:#7a837f;text-decoration:underline;">${site.replace(/^https?:\/\//, "")}</a> &middot; MyGee, your co-founder
</td></tr>
</table></td></tr></table></body></html>`;
}

/** The main call to action: green with navy text, big enough to tap. */
export function button(href: string, label: string): string {
  return `<a href="${href}" class="vp-btn" style="display:inline-block;background:${BRAND_GREEN};color:${BRAND_NAVY};text-decoration:none;padding:15px 30px;border-radius:10px;font-size:16px;font-weight:700;font-family:Arial,sans-serif;mso-padding-alt:0;">${escapeHtml(label)} &rarr;</a>`;
}
export const P_STYLE = "margin:0 0 16px;font-family:Arial,sans-serif;font-size:16px;color:#3a4340;line-height:1.65;";
export const H_STYLE = `margin:0 0 14px;font-size:24px;line-height:1.25;font-weight:700;font-family:Arial,sans-serif;color:${BRAND_NAVY};`;

export interface RenderedEmail { subject: string; html: string; text: string; attachments?: Array<{ filename: string; content: string }> }

export interface WelcomeGift { items: string[]; endsAt: Date | null }

/** Welcome, by role. Founders see MyGee's gift and one first step. */
export function welcomeEmail(firstName: string, role = "founder", gift?: WelcomeGift | null): RenderedEmail {
  const name = escapeHtml(firstName || "there");
  const plain = firstName || "there";
  if (role === "advisor" || role === "investor") {
    const isAdv = role === "advisor";
    const lines = isAdv
      ? ["Thanks for applying to advise founders on VenturePrep.", "We review every application by hand, usually within 48 hours. We'll email you as soon as you're approved."]
      : ["Thanks for joining VenturePrep as an investor.", "We check every investor account by hand, usually within 48 hours. We'll email you as soon as you're approved."];
    const href = appLink(isAdv ? "/advisor/panel" : "/investor/dashboard");
    const hero = `<h1 class="vp-h1" style="margin:0 0 12px;font-family:Arial,sans-serif;font-size:30px;line-height:1.2;font-weight:700;color:#ffffff;">Welcome, ${name}.<br/><span style="color:${BRAND_GREEN};">${isAdv ? "Founders need you." : "Meet Africa's next raises."}</span></h1>
      <p style="margin:0;font-family:Arial,sans-serif;font-size:16px;line-height:1.6;color:#c9d2ce;">${isAdv ? "Your application to advise founders is in." : "Your investor account is in."}</p>`;
    const html = baseHtml(`
      ${lines.slice(1).map((l) => `<p style="${P_STYLE}">${escapeHtml(l)}</p>`).join("")}
      <p style="${P_STYLE}">${isAdv ? "Meanwhile, you can finish your profile: a photo, a short bio and your areas of expertise help founders choose you." : "Meanwhile, you can look at this week's market signals."}</p>
      <p style="margin:26px 0 0;">${button(href, isAdv ? "Finish your profile" : "Open VenturePrep")}</p>`, "Your application is in. Here's what happens next.", hero);
    const text = `Hi ${plain}, welcome.\n\n${lines.join("\n")}\n\n${href}\n\n— VenturePrep`;
    return { subject: isAdv ? "Your advisor application is in" : "Welcome to VenturePrep", html, text };
  }
  const until = gift?.endsAt ? gift.endsAt.toLocaleDateString("en-KE", { day: "numeric", month: "long", timeZone: "Africa/Nairobi" }) : null;
  const hasGift = !!gift?.items.length;
  const hero = `
    ${hasGift ? `<p style="margin:0 0 14px;"><span style="display:inline-block;background:${BRAND_GREEN};color:${BRAND_NAVY};font-family:Arial,sans-serif;font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;padding:6px 12px;border-radius:999px;">My gift to you</span></p>` : ""}
    <h1 class="vp-h1" style="margin:0 0 12px;font-family:Arial,sans-serif;font-size:30px;line-height:1.2;font-weight:700;color:#ffffff;">Welcome, ${name}.<br/><span style="color:${BRAND_GREEN};">Let's get you investor-ready.</span></h1>
    <p style="margin:0;font-family:Arial,sans-serif;font-size:16px;line-height:1.6;color:#c9d2ce;">I'm MyGee, your co-founder. We'll see where you stand, go through your deck, practise the hard questions and look for investors who fit.</p>`;
  const tick = `<td width="30" valign="top" style="padding:3px 10px 0 0;"><div style="width:22px;height:22px;line-height:22px;border-radius:11px;background:${BRAND_GREEN};color:${BRAND_NAVY};font-family:Arial,sans-serif;font-size:13px;font-weight:700;text-align:center;">&#10003;</div></td>`;
  const giftBlock = hasGift ? `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 28px;border:2px solid ${BRAND_GREEN};border-radius:14px;background:#f4fbf0;">
      <tr><td style="padding:20px 22px 8px;">
        <p style="margin:0 0 4px;font-family:Arial,sans-serif;font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#4a8a2e;">My gift to you</p>
        <p style="margin:0 0 14px;font-family:Arial,sans-serif;font-size:19px;font-weight:700;color:${BRAND_NAVY};">${until ? `Free until ${escapeHtml(until)}.` : "Yours until you use it."} No payment needed.</p>
      </td></tr>
      ${gift!.items.map((it) => `<tr><td style="padding:0 22px 12px;"><table role="presentation" cellpadding="0" cellspacing="0"><tr>${tick}<td style="font-family:Arial,sans-serif;font-size:16px;color:${BRAND_NAVY};font-weight:600;line-height:1.5;">${escapeHtml(it)}</td></tr></table></td></tr>`).join("")}
      <tr><td style="padding:0 0 10px;"></td></tr>
    </table>` : "";
  const steps: Array<[string, string, string]> = [
    ["Founder DNA", "12 questions, about 6 minutes, free. Your founder type and readiness score; every other tool uses it.", "Start here"],
    ["Deck Doctor", "Slide-by-slide fixes, the way an investor reads your deck.", ""],
    ["Pitch Simulator", "Pitch to a tough practice investor and get a scored debrief.", ""],
  ];
  const stepRows = steps.map(([t, d, tag], k) => `
    <tr><td style="padding:0 0 ${k < steps.length - 1 ? 16 : 0}px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
      <td width="44" valign="top"><div style="width:34px;height:34px;line-height:34px;border-radius:17px;background:${k === 0 ? BRAND_NAVY : "#eef2ef"};color:${k === 0 ? BRAND_GREEN : "#6b7470"};font-family:Arial,sans-serif;font-size:15px;font-weight:700;text-align:center;">${k + 1}</div></td>
      <td valign="top" style="font-family:Arial,sans-serif;">
        <p style="margin:0 0 2px;font-size:16px;font-weight:700;color:${BRAND_NAVY};">${t}${tag ? ` <span style="display:inline-block;margin-left:6px;background:#e6f6dd;color:#3f7a25;font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;padding:3px 8px;border-radius:999px;vertical-align:2px;">${tag}</span>` : ""}</p>
        <p style="margin:0;font-size:14px;line-height:1.55;color:#5b6561;">${d}</p>
      </td></tr></table></td></tr>`).join("");
  const start = appLink("/agent0");
  const html = baseHtml(`
    ${giftBlock}
    <p style="margin:0 0 16px;font-family:Arial,sans-serif;font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#7a837f;">Your path to investor-ready</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 30px;">${stepRows}</table>
    <p style="margin:0 0 30px;">${button(start, "Start Founder DNA")}</p>
    <p style="margin:0;font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#3a4340;">See you inside,<br/><strong style="color:${BRAND_NAVY};">MyGee</strong> <span style="color:#7a837f;">· your co-founder at VenturePrep</span></p>
    <p style="margin:14px 0 0;font-family:Arial,sans-serif;font-size:13px;line-height:1.6;color:#7a837f;">Questions? Just reply to this email.</p>`,
    hasGift ? `I put a gift in your account${until ? `, until ${until}` : ""}. First step: Founder DNA, 6 minutes.` : "Your first step takes about 6 minutes.", hero);
  const text = `Welcome, ${plain}. Let's get you investor-ready.\n\nI'm MyGee, your co-founder. We'll see where you stand, go through your deck, practise the hard questions and look for investors who fit.\n\n` +
    (hasGift ? `MY GIFT TO YOU, ${until ? `free until ${until}` : "yours until you use it"}:\n${gift!.items.map((x) => `- ${x}`).join("\n")}\n\n` : "") +
    `YOUR PATH\n1. Founder DNA (start here): 12 questions, about 6 minutes, free.\n2. Deck Doctor: slide-by-slide fixes.\n3. Pitch Simulator: practise your pitch.\n\nStart Founder DNA: ${start}\n\nSee you inside,\nMyGee, your co-founder at VenturePrep\n\nQuestions? Just reply to this email.`;
  return { subject: hasGift ? `Welcome, ${plain}: a gift from MyGee, your co-founder` : `Welcome to VenturePrep, ${plain}`, html, text };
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
    <h2 style="${H_STYLE}">Payment received</h2>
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
    signal: AbortSignal.timeout(20_000),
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
  const res = await fetch(`${RESEND_API}/domains`, { signal: AbortSignal.timeout(15_000), headers: { Authorization: `Bearer ${key}` } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new EmailError(body?.message || `Resend returned ${res.status}`, res.status);
  return (body?.data ?? []).map((d: { name: string; status: string; region: string }) => ({ name: d.name, status: d.status, region: d.region }));
}
