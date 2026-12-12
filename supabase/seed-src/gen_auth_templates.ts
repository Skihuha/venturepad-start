// Builds the Supabase Auth emails (supabase/templates/*.html + subjects.json) from the same
// design as every other VenturePrep email (_shared/email.ts: logo header, navy hero, green
// rule and buttons), so the two can't drift apart. Supabase fills the {{ .X }} fields.
//   deno run --allow-read --allow-write --allow-env supabase/seed-src/gen_auth_templates.ts
// then push them: supabase/seed-src/push_email_templates.py (see its header).
import { baseHtml, button, BRAND_GREEN, BRAND_NAVY, FOOTER_SLOT, P_STYLE } from "../functions/_shared/email.ts";

const OUT = new URL("../templates/", import.meta.url);
const SMALL = "margin:0 0 6px;font-family:Arial,sans-serif;font-size:13px;color:#6b7470;line-height:1.6;";
const NOT_YOU = "You're getting this because this address was used on VenturePrep. If that wasn't you, ignore this email: nothing changes until the code or link is used.<br/>";

const hero = (title: string, sub: string) =>
  `<h1 class="vp-h1" style="margin:0 0 10px;font-family:Arial,sans-serif;font-size:28px;line-height:1.2;font-weight:700;color:#ffffff;">${title}</h1>
   <p style="margin:0;font-family:Arial,sans-serif;font-size:16px;line-height:1.6;color:#c9d2ce;">${sub}</p>`;

/** The code, big and spaced, easy to read and to copy on a phone. */
const codeBox = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 22px;"><tr>
  <td align="center" style="background:#f4fbf0;border:2px solid ${BRAND_GREEN};border-radius:14px;padding:18px 12px;">
    <p style="margin:0 0 6px;font-family:Arial,sans-serif;font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#4a8a2e;">Your code</p>
    <p style="margin:0;font-family:'Courier New',Courier,monospace;font-size:34px;line-height:1.2;font-weight:700;letter-spacing:0.18em;color:${BRAND_NAVY};">{{ .Token }}</p>
  </td></tr></table>`;

const linkFallback = `<p style="${SMALL}">Button not working? Copy this link into your browser:</p>
  <p style="margin:0;font-family:Arial,sans-serif;font-size:12px;word-break:break-all;"><a href="{{ .ConfirmationURL }}" style="color:#5b6561;">{{ .ConfirmationURL }}</a></p>`;

const page = (body: string, preheader: string, h: string) => baseHtml(body, preheader, h).replace(FOOTER_SLOT, NOT_YOU);

const T: Record<string, { subject: string; html: string }> = {
  magic_link: {
    subject: "Your VenturePrep sign-in code",
    html: page(`
      <p style="${P_STYLE}">Type this code where you're signing in to VenturePrep or Gee for Chrome, as <strong>{{ .Email }}</strong>.</p>
      ${codeBox}
      <p style="${SMALL}">It expires in 1 hour and works once. Never share it: VenturePrep will never ask you for it.</p>
      <p style="margin:26px 0 8px;font-family:Arial,sans-serif;font-size:15px;color:#3a4340;line-height:1.6;">Signing in to the website on this device? You can tap instead:</p>
      <p style="margin:0 0 22px;">${button("{{ .ConfirmationURL }}", "Sign in to VenturePrep")}</p>
      ${linkFallback}`, "Your sign-in code is inside. It works once, for 1 hour.", hero("Your sign-in code", "No password needed.")),
  },
  confirmation: {
    subject: "Confirm your email for VenturePrep",
    html: page(`
      <p style="${P_STYLE}">Confirm this email address to finish setting up your VenturePrep account.</p>
      <p style="margin:0 0 24px;">${button("{{ .ConfirmationURL }}", "Confirm my email")}</p>
      ${linkFallback}`, "One tap to finish setting up your account.", hero("Confirm your email", "Then you're in.")),
  },
  recovery: {
    subject: "Reset your VenturePrep password",
    html: page(`
      <p style="${P_STYLE}">Someone asked to reset the password for this account. If it was you, choose a new one below. The link works once, for 1 hour.</p>
      <p style="margin:0 0 24px;">${button("{{ .ConfirmationURL }}", "Choose a new password")}</p>
      ${linkFallback}`, "Choose a new password. The link works once, for 1 hour.", hero("Reset your password", "It takes a minute.")),
  },
  invite: {
    subject: "You've been invited to VenturePrep",
    html: page(`
      <p style="${P_STYLE}">You've been invited to join VenturePrep: fundraising preparation for African founders.</p>
      <p style="margin:0 0 24px;">${button("{{ .ConfirmationURL }}", "Accept the invitation")}</p>
      ${linkFallback}`, "Accept your invitation to VenturePrep.", hero("You're invited", "Join VenturePrep.")),
  },
  email_change: {
    subject: "Confirm your new email for VenturePrep",
    html: page(`
      <p style="${P_STYLE}">Confirm that you want to use <strong>{{ .NewEmail }}</strong> for your VenturePrep account instead of {{ .Email }}.</p>
      <p style="margin:0 0 24px;">${button("{{ .ConfirmationURL }}", "Confirm my new email")}</p>
      ${linkFallback}`, "Confirm the change to your account email.", hero("Confirm your new email", "One tap and it's done.")),
  },
  reauthentication: {
    subject: "Your VenturePrep verification code",
    html: page(`
      <p style="${P_STYLE}">Type this code to confirm it's you.</p>
      ${codeBox}
      <p style="${SMALL}">It expires soon and works once. Never share it: VenturePrep will never ask you for it.</p>`,
      "Your verification code is inside.", hero("Confirm it's you", "Your verification code.")),
  },
};

const subjects: Record<string, string> = {};
for (const [name, t] of Object.entries(T)) {
  await Deno.writeTextFile(new URL(`${name}.html`, OUT), t.html + "\n");
  subjects[name] = t.subject;
}
await Deno.writeTextFile(new URL("subjects.json", OUT), JSON.stringify(subjects, null, 2) + "\n");
console.log(`wrote ${Object.keys(T).length} templates`);
