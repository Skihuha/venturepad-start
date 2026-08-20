"""
VenturePrep Email Service — powered by Resend
Persona: Vee — the human face of VenturePrep
"""
import httpx
from tenacity import retry, retry_if_exception_type, stop_after_attempt, wait_exponential
from app.config import settings

RESEND_API = "https://api.resend.com/emails"

# Retry only network-level failures (Resend was down/unreachable) -- a 4xx
# (bad request, unverified domain) or 403 will just fail identically on
# every retry, so those still fall straight through to the SMTP fallback
# in send_email() instead of wasting three attempts on a guaranteed failure.
@retry(
    retry=retry_if_exception_type((httpx.ConnectError, httpx.ConnectTimeout, httpx.ReadTimeout)),
    stop=stop_after_attempt(3),
    wait=wait_exponential(multiplier=0.5, min=0.5, max=4),
    reraise=True,
)
async def _post_to_resend(payload: dict) -> httpx.Response:
    async with httpx.AsyncClient(timeout=15) as client:
        r = await client.post(
            RESEND_API,
            json=payload,
            headers={"Authorization": f"Bearer {settings.RESEND_API_KEY}"},
        )
        r.raise_for_status()
        return r

VEE_AVATAR = "https://ventureprep.ai/vee-avatar.png"
BRAND_GOLD = "#C9A84C"
BRAND_BLACK = "#0A0A0A"
BRAND_WHITE = "#FFFFFF"
FRONTEND_URL = settings.FRONTEND_URL


def _from() -> str:
    name = settings.RESEND_FROM_NAME or "Vee from VenturePrep"
    email = settings.RESEND_FROM_EMAIL or "onboarding@resend.dev"
    
    # If using the onboarding email, we must not use a custom name or it might be blocked
    if email == "onboarding@resend.dev":
        return "VenturePrep <onboarding@resend.dev>"
        
    return f"{name} <{email}>"


def _base_html(body: str, preheader: str = "") -> str:
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1.0"/>
<title>VenturePrep</title>
</head>
<body style="margin:0;padding:0;background:#f4f4f0;font-family:Georgia,serif;">
{f'<div style="display:none;max-height:0;overflow:hidden;">{preheader}</div>' if preheader else ""}
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f0;padding:32px 16px;">
<tr><td align="center">
<table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 4px 40px rgba(0,0,0,0.08);">

  <!-- HEADER -->
  <tr><td style="background:{BRAND_BLACK};padding:28px 40px;text-align:center;">
    <p style="margin:0;font-size:11px;letter-spacing:0.25em;text-transform:uppercase;color:{BRAND_GOLD};font-family:Arial,sans-serif;font-weight:700;">VenturePrep</p>
    <p style="margin:4px 0 0;font-size:11px;color:rgba(255,255,255,0.4);font-family:Arial,sans-serif;letter-spacing:0.1em;">FOUNDER INTELLIGENCE PLATFORM</p>
  </td></tr>

  <!-- VEE SIGNATURE STRIP -->
  <tr><td style="background:#fafaf8;padding:20px 40px;border-bottom:1px solid #efefef;">
    <table cellpadding="0" cellspacing="0"><tr>
      <td style="width:44px;height:44px;border-radius:50%;background:{BRAND_GOLD};text-align:center;vertical-align:middle;">
        <span style="font-size:20px;line-height:44px;">👋</span>
      </td>
      <td style="padding-left:14px;vertical-align:middle;">
        <p style="margin:0;font-size:14px;font-weight:700;color:{BRAND_BLACK};font-family:Arial,sans-serif;">Vee</p>
        <p style="margin:2px 0 0;font-size:12px;color:#888;font-family:Arial,sans-serif;">Your VenturePrep advisor · vee@ventureprep.ai</p>
      </td>
    </tr></table>
  </td></tr>

  <!-- BODY -->
  <tr><td style="padding:40px;">
    {body}
  </td></tr>

  <!-- FOOTER -->
  <tr><td style="background:#fafaf8;padding:24px 40px;border-top:1px solid #efefef;text-align:center;">
    <p style="margin:0;font-size:12px;color:#aaa;font-family:Arial,sans-serif;">
      VenturePrep · AI-powered fundraising readiness<br/>
      <a href="{FRONTEND_URL}" style="color:{BRAND_GOLD};text-decoration:none;">ventureprep.ai</a>
      &nbsp;·&nbsp;
      <a href="{FRONTEND_URL}/unsubscribe" style="color:#aaa;text-decoration:none;">unsubscribe</a>
    </p>
  </td></tr>

</table>
</td></tr>
</table>
</body>
</html>"""


async def send_smtp_email(to: str, subject: str, html: str, reply_to: str | None = None) -> bool:
    import smtplib
    import asyncio
    from email.mime.text import MIMEText
    from email.mime.multipart import MIMEMultipart

    def _send():
        try:
            if not settings.SMTP_USER or not settings.SMTP_PASS:
                print("[SMTP] Missing user or pass in config.")
                return False
            
            msg = MIMEMultipart("alternative")
            msg["Subject"] = subject
            from_name = settings.RESEND_FROM_NAME or "Vee from VenturePrep"
            msg["From"] = f"{from_name} <{settings.SMTP_USER}>"
            msg["To"] = to
            if reply_to:
                msg["Reply-To"] = reply_to
            
            part = MIMEText(html, "html")
            msg.attach(part)
            
            with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT) as server:
                server.starttls()
                server.login(settings.SMTP_USER, settings.SMTP_PASS)
                server.sendmail(settings.SMTP_USER, [to], msg.as_string())
            print(f"[SMTP SUCCESS] Email sent to {to} | Subject: {subject}")
            return True
        except Exception as e:
            print(f"[SMTP ERROR] Failed to send email to {to}: {e}")
            return False
            
    return await asyncio.to_thread(_send)


async def send_email(to: str, subject: str, html: str, reply_to: str | None = None) -> bool:
    # Resend first — it's the actively-maintained, properly-configured channel
    # (verified domain/API key). SMTP was previously tried first despite the
    # credentials in .env being stale (Gmail rejects them with "Bad
    # Credentials" on every single send), which meant every email in the app
    # paid for one guaranteed-failing SMTP round trip before reaching Resend.
    # SMTP is kept as a fallback in case Resend itself has an outage.
    if await _send_via_resend(to, subject, html, reply_to):
        return True
    print("[EMAIL] Resend failed or not configured. Falling back to SMTP...")

    if settings.SMTP_USER and settings.SMTP_PASS:
        return await send_smtp_email(to, subject, html, reply_to)

    print(f"[EMAIL STUB] To: {to} | Subject: {subject}")
    return True


async def _send_via_resend(to: str, subject: str, html: str, reply_to: str | None = None) -> bool:
    if not settings.RESEND_API_KEY or settings.RESEND_API_KEY in ("", "placeholder"):
        return False
    payload: dict = {
        "from": _from(),
        "to": [to],
        "subject": subject,
        "html": html,
    }
    effective_reply = (reply_to or "").strip() or (settings.RESEND_REPLY_TO_EMAIL or "").strip()
    if effective_reply:
        payload["reply_to"] = effective_reply
    try:
        await _post_to_resend(payload)
        return True
    except httpx.HTTPStatusError as e:
        if e.response.status_code == 403:
            from_hdr = _from()
            print("!!! [RESEND 403 FORBIDDEN] !!!")
            print(f"The API key is valid, but Resend rejected the 'From' address: {from_hdr}")
            domain = "your domain"
            if "<" in from_hdr and "@" in from_hdr:
                try:
                    addr = from_hdr.split("<", 1)[1].split(">", 1)[0].strip()
                    domain = addr.split("@", 1)[-1]
                except Exception:
                    pass
            print(
                f"ACTION REQUIRED: Verify the sender domain ({domain}) in Resend → Domains, "
                "or set RESEND_FROM_EMAIL=onboarding@resend.dev for local testing."
            )
            print(
                "Note: onboarding@resend.dev only delivers to the email on your Resend account; "
                "OTP to other addresses needs a verified domain (see server log OTP fallback)."
            )
        else:
            print(f"[RESEND HTTP ERROR] {e.response.status_code}: {e.response.text}")
        return False
    except Exception as e:
        print(f"[RESEND UNKNOWN ERROR] {e}")
        return False


# ── OTP / Login verification ──────────────────────────────────────────────────

async def send_login_otp_email(email: str, code: str) -> bool:
    body = f"""
    <h2 style="margin:0 0 8px;font-size:26px;font-weight:700;color:{BRAND_BLACK};font-family:Georgia,serif;">
      Your login code
    </h2>
    <p style="margin:0 0 28px;font-size:15px;color:#555;font-family:Arial,sans-serif;line-height:1.7;">
      Hi there — I'm Vee, your VenturePrep advisor. Use the code below to complete your sign-in.
      It expires in <strong>10 minutes</strong>.
    </p>
    <div style="background:{BRAND_BLACK};border-radius:12px;padding:32px;text-align:center;margin-bottom:28px;">
      <p style="margin:0 0 8px;font-size:11px;letter-spacing:0.2em;text-transform:uppercase;color:{BRAND_GOLD};font-family:Arial,sans-serif;">Verification Code</p>
      <p style="margin:0;font-size:48px;font-weight:900;letter-spacing:0.3em;color:#fff;font-family:'Courier New',monospace;">{code}</p>
    </div>
    <p style="margin:0;font-size:13px;color:#aaa;font-family:Arial,sans-serif;">
      If you didn't request this, just ignore this email — your account is safe.
    </p>"""
    return await send_email(
        to=email,
        subject=f"{code} — your VenturePrep login code",
        html=_base_html(body, preheader=f"Your login code is {code}. Expires in 10 minutes."),
    )


# ── Welcome email ─────────────────────────────────────────────────────────────

async def send_welcome_email(email: str, first_name: str, role: str = "founder") -> bool:
    role_copy = {
        "founder": ("Welcome to your fundraising command centre.", "I'll be walking alongside you as you prepare to raise. Think of me as your behind-the-scenes advisor — always on, always honest."),
        "advisor": ("Welcome to the Advisor Panel.", "You've joined a network of operators helping founders become fundable. Your panel is ready."),
    }
    headline, tagline = role_copy.get(role, role_copy["founder"])
    body = f"""
    <h2 style="margin:0 0 6px;font-size:26px;font-weight:700;color:{BRAND_BLACK};font-family:Georgia,serif;">
      Hi {first_name}, welcome aboard.
    </h2>
    <p style="margin:0 0 4px;font-size:13px;color:{BRAND_GOLD};font-family:Arial,sans-serif;font-weight:700;letter-spacing:0.05em;">— Vee, VenturePrep</p>
    <p style="margin:20px 0 28px;font-size:15px;color:#444;font-family:Arial,sans-serif;line-height:1.8;">{tagline}</p>
    <div style="background:#fafaf8;border-left:4px solid {BRAND_GOLD};padding:20px 24px;border-radius:0 8px 8px 0;margin-bottom:28px;">
      <p style="margin:0;font-size:15px;font-weight:700;color:{BRAND_BLACK};font-family:Arial,sans-serif;">{headline}</p>
    </div>
    <div style="text-align:center;">
      <a href="{FRONTEND_URL}/dashboard" style="display:inline-block;background:{BRAND_BLACK};color:{BRAND_GOLD};text-decoration:none;padding:14px 36px;border-radius:8px;font-size:14px;font-weight:700;font-family:Arial,sans-serif;letter-spacing:0.05em;">
        Open Your Dashboard →
      </a>
    </div>"""
    return await send_email(
        to=email,
        subject=f"Hi {first_name}, I'm Vee — let's get you investor-ready",
        html=_base_html(body, preheader=f"Welcome to VenturePrep, {first_name}."),
    )


# ── Email verification ────────────────────────────────────────────────────────

async def send_verification_email(email: str, first_name: str, verify_url: str) -> bool:
    body = f"""
    <h2 style="margin:0 0 6px;font-size:26px;font-weight:700;color:{BRAND_BLACK};font-family:Georgia,serif;">
      Confirm your email
    </h2>
    <p style="margin:0 0 4px;font-size:13px;color:{BRAND_GOLD};font-family:Arial,sans-serif;font-weight:700;">— Vee, VenturePrep</p>
    <p style="margin:20px 0 28px;font-size:15px;color:#444;font-family:Arial,sans-serif;line-height:1.8;">
      Hi {first_name} — one last step before we start. Click the button below to verify your email and unlock your dashboard.
    </p>
    <div style="text-align:center;margin-bottom:28px;">
      <a href="{verify_url}" style="display:inline-block;background:{BRAND_GOLD};color:{BRAND_BLACK};text-decoration:none;padding:16px 40px;border-radius:8px;font-size:15px;font-weight:800;font-family:Arial,sans-serif;letter-spacing:0.05em;">
        Verify My Email →
      </a>
    </div>
    <p style="margin:0;font-size:13px;color:#aaa;font-family:Arial,sans-serif;">
      Button not working? Copy this link:<br/>
      <a href="{verify_url}" style="color:{BRAND_GOLD};word-break:break-all;">{verify_url}</a>
    </p>"""
    return await send_email(
        to=email,
        subject="Verify your VenturePrep email — 1 click to get started",
        html=_base_html(body, preheader="Confirm your email to unlock your dashboard."),
    )


# ── Advisor request notification ──────────────────────────────────────────────

async def send_advisor_request_email(
    advisor_email: str,
    advisor_name: str,
    founder_name: str,
    founder_email: str,
    service_type: str,
    brief: str,
    price_usd: float,
    job_id: str,
) -> bool:
    brief_preview = (brief[:200] + "…") if len(brief) > 200 else brief
    body = f"""
    <h2 style="margin:0 0 6px;font-size:24px;font-weight:700;color:{BRAND_BLACK};font-family:Georgia,serif;">
      New request from {founder_name}
    </h2>
    <p style="margin:0 0 20px;font-size:13px;color:{BRAND_GOLD};font-family:Arial,sans-serif;font-weight:700;">— Vee, VenturePrep</p>
    <p style="margin:0 0 24px;font-size:15px;color:#444;font-family:Arial,sans-serif;line-height:1.8;">
      Hi {advisor_name} — a founder has just requested your help. Here are the details:
    </p>

    <div style="background:#fafaf8;border-radius:12px;padding:24px;margin-bottom:24px;border:1px solid #efefef;">
      <table width="100%" cellpadding="0" cellspacing="0">
        <tr>
          <td style="font-size:11px;color:#999;font-family:Arial,sans-serif;text-transform:uppercase;letter-spacing:0.1em;padding-bottom:4px;">Service</td>
          <td style="font-size:11px;color:#999;font-family:Arial,sans-serif;text-transform:uppercase;letter-spacing:0.1em;padding-bottom:4px;">Founder</td>
          <td style="font-size:11px;color:#999;font-family:Arial,sans-serif;text-transform:uppercase;letter-spacing:0.1em;padding-bottom:4px;">Value</td>
        </tr>
        <tr>
          <td style="font-size:15px;font-weight:700;color:{BRAND_BLACK};font-family:Arial,sans-serif;">{service_type}</td>
          <td style="font-size:15px;font-weight:700;color:{BRAND_BLACK};font-family:Arial,sans-serif;">{founder_name}</td>
          <td style="font-size:15px;font-weight:700;color:{BRAND_GOLD};font-family:Arial,sans-serif;">${price_usd:.0f}</td>
        </tr>
      </table>
    </div>

    <div style="background:#fff8e6;border-left:4px solid {BRAND_GOLD};padding:16px 20px;border-radius:0 8px 8px 0;margin-bottom:28px;">
      <p style="margin:0 0 6px;font-size:11px;color:#999;font-family:Arial,sans-serif;text-transform:uppercase;letter-spacing:0.1em;">Founder's Brief</p>
      <p style="margin:0;font-size:14px;color:#333;font-family:Arial,sans-serif;line-height:1.7;">{brief_preview}</p>
    </div>

    <p style="margin:0 0 20px;font-size:14px;color:#555;font-family:Arial,sans-serif;line-height:1.7;">
      You can reply directly to this email and your message will reach {founder_name}.
      Or log in to your panel to accept or decline.
    </p>

    <div style="text-align:center;">
      <a href="{FRONTEND_URL}/advisor/panel?job={job_id}" style="display:inline-block;background:{BRAND_BLACK};color:{BRAND_GOLD};text-decoration:none;padding:14px 36px;border-radius:8px;font-size:14px;font-weight:700;font-family:Arial,sans-serif;letter-spacing:0.05em;">
        Review Request →
      </a>
    </div>"""
    return await send_email(
        to=advisor_email,
        subject=f"[VenturePrep] New {service_type} request — {founder_name}",
        html=_base_html(body),
        reply_to=founder_email,
    )


# ── Advisor reply → founder ───────────────────────────────────────────────────

async def send_advisor_reply_to_founder(
    founder_email: str,
    founder_name: str,
    advisor_name: str,
    advisor_email: str,
    service_type: str,
    message: str,
    job_id: str,
) -> bool:
    body = f"""
    <h2 style="margin:0 0 6px;font-size:24px;font-weight:700;color:{BRAND_BLACK};font-family:Georgia,serif;">
      Message from {advisor_name}
    </h2>
    <p style="margin:0 0 20px;font-size:13px;color:{BRAND_GOLD};font-family:Arial,sans-serif;font-weight:700;">re: your {service_type} request</p>
    <p style="margin:0 0 24px;font-size:15px;color:#444;font-family:Arial,sans-serif;line-height:1.8;">
      Hi {founder_name} — your advisor has sent you a message:
    </p>
    <div style="background:#fafaf8;border-left:4px solid {BRAND_GOLD};padding:20px 24px;border-radius:0 12px 12px 0;margin-bottom:28px;">
      <p style="margin:0 0 8px;font-size:12px;color:#999;font-family:Arial,sans-serif;">{advisor_name}</p>
      <p style="margin:0;font-size:15px;color:#222;font-family:Georgia,serif;line-height:1.8;white-space:pre-wrap;">{message}</p>
    </div>
    <p style="margin:0 0 20px;font-size:14px;color:#555;font-family:Arial,sans-serif;">
      You can reply directly to this email — it'll go straight to {advisor_name}.
      Or continue the conversation in your workspace.
    </p>
    <div style="text-align:center;">
      <a href="{FRONTEND_URL}/advisors?job={job_id}" style="display:inline-block;background:{BRAND_BLACK};color:{BRAND_GOLD};text-decoration:none;padding:14px 36px;border-radius:8px;font-size:14px;font-weight:700;font-family:Arial,sans-serif;">
        Open Workspace →
      </a>
    </div>"""
    return await send_email(
        to=founder_email,
        subject=f"[VenturePrep] {advisor_name} replied to your {service_type} request",
        html=_base_html(body),
        reply_to=advisor_email,
    )


# ── Job status updates ────────────────────────────────────────────────────────

async def send_job_status_email(
    to_email: str,
    recipient_name: str,
    status: str,
    service_type: str,
    other_party_name: str,
    job_id: str,
) -> bool:
    status_copy = {
        "accepted":   (f"{other_party_name} accepted your request", f"Great news, {recipient_name} — your {service_type} request has been accepted. Work is now underway."),
        "declined":   (f"Request update: {service_type}", f"Hi {recipient_name} — {other_party_name} isn't available for this request. You can browse other advisors."),
        "completed":  (f"Your {service_type} is complete", f"Hi {recipient_name} — {other_party_name} has marked your {service_type} as complete. Please review the deliverables."),
        "in_review":  (f"{service_type} under review", f"Hi {recipient_name} — your {service_type} deliverable has been submitted and is awaiting your approval."),
    }
    headline, copy = status_copy.get(status, ("Workspace update", f"Hi {recipient_name} — there's an update on your {service_type} workspace."))
    body = f"""
    <h2 style="margin:0 0 6px;font-size:24px;font-weight:700;color:{BRAND_BLACK};font-family:Georgia,serif;">{headline}</h2>
    <p style="margin:0 0 24px;font-size:13px;color:{BRAND_GOLD};font-family:Arial,sans-serif;font-weight:700;">— Vee, VenturePrep</p>
    <p style="margin:0 0 28px;font-size:15px;color:#444;font-family:Arial,sans-serif;line-height:1.8;">{copy}</p>
    <div style="text-align:center;">
      <a href="{FRONTEND_URL}/advisors?job={job_id}" style="display:inline-block;background:{BRAND_BLACK};color:{BRAND_GOLD};text-decoration:none;padding:14px 36px;border-radius:8px;font-size:14px;font-weight:700;font-family:Arial,sans-serif;">
        Open Workspace →
      </a>
    </div>"""
    return await send_email(
        to=to_email,
        subject=f"[VenturePrep] {headline}",
        html=_base_html(body),
    )


# ── DNA report ────────────────────────────────────────────────────────────────

async def send_dna_report_email(email: str, report_data: dict) -> bool:
    archetype = report_data.get("archetype", "Founder")
    score = report_data.get("readiness_score", 0)
    strengths = report_data.get("strengths", [])
    blind_spots = report_data.get("blind_spots", [])
    strengths_html = "".join(f'<li style="font-size:14px;color:#333;font-family:Arial,sans-serif;margin-bottom:6px;">{s}</li>' for s in strengths[:3])
    blind_html = "".join(f'<li style="font-size:14px;color:#333;font-family:Arial,sans-serif;margin-bottom:6px;">{b}</li>' for b in blind_spots[:3])
    body = f"""
    <h2 style="margin:0 0 6px;font-size:26px;font-weight:700;color:{BRAND_BLACK};font-family:Georgia,serif;">
      Your Founder DNA: {archetype}
    </h2>
    <p style="margin:0 0 4px;font-size:13px;color:{BRAND_GOLD};font-family:Arial,sans-serif;font-weight:700;">— Vee, VenturePrep</p>
    <p style="margin:20px 0 24px;font-size:15px;color:#444;font-family:Arial,sans-serif;line-height:1.8;">
      Your assessment is complete. Here's your investor-readiness snapshot — the full report lives in your dashboard.
    </p>
    <div style="background:{BRAND_BLACK};border-radius:12px;padding:28px;text-align:center;margin-bottom:24px;">
      <p style="margin:0 0 6px;font-size:11px;letter-spacing:0.2em;text-transform:uppercase;color:{BRAND_GOLD};font-family:Arial,sans-serif;">Readiness Score</p>
      <p style="margin:0;font-size:64px;font-weight:900;color:#fff;font-family:Arial,sans-serif;line-height:1;">{int(score)}</p>
      <p style="margin:4px 0 0;font-size:13px;color:rgba(255,255,255,0.4);font-family:Arial,sans-serif;">out of 100</p>
    </div>
    <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:24px;">
      <tr>
        <td width="48%" valign="top" style="background:#f0fff4;border-radius:10px;padding:18px;">
          <p style="margin:0 0 10px;font-size:11px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#27ae60;font-family:Arial,sans-serif;">Strengths</p>
          <ul style="margin:0;padding-left:18px;">{strengths_html}</ul>
        </td>
        <td width="4%"></td>
        <td width="48%" valign="top" style="background:#fff5f5;border-radius:10px;padding:18px;">
          <p style="margin:0 0 10px;font-size:11px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#e74c3c;font-family:Arial,sans-serif;">Blind Spots</p>
          <ul style="margin:0;padding-left:18px;">{blind_html}</ul>
        </td>
      </tr>
    </table>
    <div style="text-align:center;">
      <a href="{FRONTEND_URL}/agent0" style="display:inline-block;background:{BRAND_GOLD};color:{BRAND_BLACK};text-decoration:none;padding:14px 36px;border-radius:8px;font-size:14px;font-weight:800;font-family:Arial,sans-serif;">
        View Full Report →
      </a>
    </div>"""
    return await send_email(
        to=email,
        subject=f"Your Founder DNA: {archetype} ({int(score)}/100) — VenturePrep",
        html=_base_html(body, preheader=f"Your readiness score is {int(score)}/100. Archetype: {archetype}."),
    )


# ── Advisor notification (backwards compat) ───────────────────────────────────

async def send_advisor_notification_email(
    advisor_email: str,
    founder_name: str,
    service_type: str,
) -> bool:
    """Legacy wrapper — use send_advisor_request_email for full context."""
    body = f"""
    <h2 style="margin:0 0 6px;font-size:24px;font-weight:700;color:{BRAND_BLACK};font-family:Georgia,serif;">
      New {service_type} request
    </h2>
    <p style="margin:0 0 24px;font-size:15px;color:#444;font-family:Arial,sans-serif;line-height:1.8;">
      Hi — <strong>{founder_name}</strong> has requested a <strong>{service_type}</strong> review.
      Log in to your panel to accept or decline.
    </p>
    <div style="text-align:center;">
      <a href="{FRONTEND_URL}/advisor/panel" style="display:inline-block;background:{BRAND_BLACK};color:{BRAND_GOLD};text-decoration:none;padding:14px 36px;border-radius:8px;font-size:14px;font-weight:700;font-family:Arial,sans-serif;">
        View Request →
      </a>
    </div>"""
    return await send_email(
        to=advisor_email,
        subject=f"[VenturePrep] New request: {service_type} from {founder_name}",
        html=_base_html(body),
    )


# ── Direct Payments & Review Workflows ────────────────────────────────────────

async def send_founder_review_accepted_email(
    founder_email: str,
    founder_name: str,
    advisor_name: str,
    service_type: str,
    job_id: str,
    price_usd: float,
) -> bool:
    body = f"""
    <h2 style="margin:0 0 6px;font-size:24px;font-weight:700;color:{BRAND_BLACK};font-family:Georgia,serif;">
      Review Accepted! 🎉
    </h2>
    <p style="margin:0 0 20px;font-size:13px;color:{BRAND_GOLD};font-family:Arial,sans-serif;font-weight:700;">— Vee, VenturePrep</p>
    <p style="margin:0 0 24px;font-size:15px;color:#444;font-family:Arial,sans-serif;line-height:1.8;">
      Hi {founder_name} — great news! <strong>{advisor_name}</strong> has reviewed and accepted your request to work on your <strong>{service_type}</strong>.
    </p>
    <div style="background:#fafaf8;border-radius:12px;padding:24px;margin-bottom:28px;border:1px solid #efefef;text-align:center;">
      <p style="margin:0 0 4px;font-size:11px;color:#999;font-family:Arial,sans-serif;text-transform:uppercase;letter-spacing:0.1em;">Service Charge</p>
      <p style="margin:0;font-size:36px;font-weight:900;color:{BRAND_BLACK};font-family:Georgia,serif;">${price_usd:.2f}</p>
      <p style="margin:6px 0 0;font-size:13px;color:#666;font-family:Arial,sans-serif;">Approved by advisor · Awaiting checkout</p>
    </div>
    <p style="margin:0 0 28px;font-size:15px;color:#444;font-family:Arial,sans-serif;line-height:1.8;">
      You can now log in to your dashboard to complete the payment via Card or M-Pesa STK Push. Once paid, the advisor will start work immediately!
    </p>
    <div style="text-align:center;">
      <a href="{FRONTEND_URL}/advisors?job={job_id}" style="display:inline-block;background:{BRAND_BLACK};color:{BRAND_GOLD};text-decoration:none;padding:14px 36px;border-radius:8px;font-size:14px;font-weight:700;font-family:Arial,sans-serif;letter-spacing:0.05em;">
        Complete Payment Now →
      </a>
    </div>"""
    return await send_email(
        to=founder_email,
        subject=f"[VenturePrep] Review Approved by {advisor_name} — Pay Now",
        html=_base_html(body),
    )


async def send_advisor_payment_confirmed_email(
    advisor_email: str,
    advisor_name: str,
    founder_name: str,
    service_type: str,
    job_id: str,
    price_usd: float,
) -> bool:
    body = f"""
    <h2 style="margin:0 0 6px;font-size:24px;font-weight:700;color:{BRAND_BLACK};font-family:Georgia,serif;">
      Payment Confirmed! 💳
    </h2>
    <p style="margin:0 0 20px;font-size:13px;color:{BRAND_GOLD};font-family:Arial,sans-serif;font-weight:700;">— Vee, VenturePrep</p>
    <p style="margin:0 0 24px;font-size:15px;color:#444;font-family:Arial,sans-serif;line-height:1.8;">
      Hi {advisor_name} — payment of <strong>${price_usd:.2f}</strong> has been successfully cleared for <strong>{founder_name}</strong>'s <strong>{service_type}</strong> request.
    </p>
    <div style="background:#f0fff4;border-left:4px solid #27ae60;padding:16px 20px;border-radius:0 8px 8px 0;margin-bottom:28px;">
      <p style="margin:0 0 4px;font-size:11px;color:#666;font-family:Arial,sans-serif;text-transform:uppercase;">Status</p>
      <p style="margin:0;font-size:15px;font-weight:700;color:#27ae60;font-family:Arial,sans-serif;">Payment Escrowed · Ready to Begin</p>
    </div>
    <p style="margin:0 0 28px;font-size:15px;color:#444;font-family:Arial,sans-serif;line-height:1.8;">
      You can now log in to your advisor panel to enter the workspace, download their Vault highlights, and deliver the review.
    </p>
    <div style="text-align:center;">
      <a href="{FRONTEND_URL}/advisor/panel?job={job_id}" style="display:inline-block;background:{BRAND_BLACK};color:{BRAND_GOLD};text-decoration:none;padding:14px 36px;border-radius:8px;font-size:14px;font-weight:700;font-family:Arial,sans-serif;letter-spacing:0.05em;">
        Open Advisor Workspace →
      </a>
    </div>"""
    return await send_email(
        to=advisor_email,
        subject=f"[VenturePrep] Payment Cleared: {founder_name}'s {service_type} review",
        html=_base_html(body),
    )

