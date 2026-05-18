"""
Unified Notification Service
Writes in-app notifications and optionally fires transactional emails.
All functions are fire-and-forget — they never raise exceptions to callers.
"""

import asyncio
import logging
from typing import Optional
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.models.notifications import Notification
from app.models.users import User
from app.services import resend_service

logger = logging.getLogger(__name__)


async def notify(
    db: AsyncSession,
    user_id: str | UUID,
    title: str,
    message: str,
    type: str = "info",
    link: Optional[str] = None,
    entity_type: Optional[str] = None,
    entity_id: Optional[str] = None,
    send_email: bool = False,
    email_subject: Optional[str] = None,
    email_html: Optional[str] = None,
) -> None:
    """
    Core notification writer.
    Creates an in-app notification row; optionally sends email.
    Never raises — exceptions are logged silently.
    """
    try:
        notif = Notification(
            user_id=str(user_id),
            title=title,
            message=message,
            type=type,
            link=link,
            entity_type=entity_type,
            entity_id=str(entity_id) if entity_id else None,
        )
        db.add(notif)
        await db.flush()  # Don't commit — caller owns the transaction

        if send_email and email_subject and email_html:
            # Fetch the user's email
            result = await db.execute(select(User).where(User.id == str(user_id)))
            user = result.scalar_one_or_none()
            if user and user.email:
                sent = await resend_service.send_email(user.email, email_subject, email_html)
                if sent:
                    notif.email_sent = True
    except Exception as e:
        logger.warning(f"[notify] Failed to create notification for user {user_id}: {e}")


# ── Domain-specific helpers ────────────────────────────────────────────────────

async def notify_job_accepted(db: AsyncSession, founder_id: str, advisor_name: str, request_id: str) -> None:
    await notify(
        db,
        user_id=founder_id,
        title="Request Accepted",
        message=f"{advisor_name} has accepted your request and is now working on it.",
        type="success",
        link=f"/advisor/dashboard",
        entity_type="advisor_request",
        entity_id=request_id,
    )


async def notify_job_declined(db: AsyncSession, founder_id: str, advisor_name: str, request_id: str) -> None:
    await notify(
        db,
        user_id=founder_id,
        title="Request Declined",
        message=f"{advisor_name} was unable to take your request at this time.",
        type="warning",
        link=f"/advisors",
        entity_type="advisor_request",
        entity_id=request_id,
    )


async def notify_new_message(
    db: AsyncSession,
    recipient_id: str,
    sender_name: str,
    request_id: str,
    is_advisor_recipient: bool = False,
) -> None:
    link = "/advisor/panel" if is_advisor_recipient else "/advisor/dashboard"
    await notify(
        db,
        user_id=recipient_id,
        title="New Message",
        message=f"{sender_name} sent you a message.",
        type="info",
        link=link,
        entity_type="message",
        entity_id=request_id,
    )


async def notify_deliverable_submitted(db: AsyncSession, founder_id: str, advisor_name: str, request_id: str) -> None:
    await notify(
        db,
        user_id=founder_id,
        title="Deliverable Ready",
        message=f"{advisor_name} has submitted your deliverable. Review and accept it.",
        type="success",
        link=f"/advisor/dashboard",
        entity_type="deliverable",
        entity_id=request_id,
    )


async def notify_revision_requested(db: AsyncSession, advisor_id: str, founder_name: str, request_id: str) -> None:
    await notify(
        db,
        user_id=advisor_id,
        title="Revision Requested",
        message=f"{founder_name} has requested a revision on the deliverable.",
        type="warning",
        link="/advisor/panel",
        entity_type="deliverable",
        entity_id=request_id,
    )


async def notify_delivery_accepted(db: AsyncSession, advisor_id: str, founder_name: str, request_id: str) -> None:
    await notify(
        db,
        user_id=advisor_id,
        title="Deliverable Accepted",
        message=f"{founder_name} accepted your deliverable. Payment will be released shortly.",
        type="success",
        link="/advisor/panel",
        entity_type="deliverable",
        entity_id=request_id,
    )


async def notify_payment_confirmed(db: AsyncSession, founder_id: str, advisor_name: str, amount_usd: float, request_id: str) -> None:
    await notify(
        db,
        user_id=founder_id,
        title="Payment Confirmed",
        message=f"Your payment of ${amount_usd:.2f} to {advisor_name} was successful.",
        type="success",
        link="/advisor/dashboard",
        entity_type="advisor_request",
        entity_id=request_id,
    )


async def notify_session_joined(db: AsyncSession, advisor_id: str, founder_name: str, session_id: str, session_title: str) -> None:
    await notify(
        db,
        user_id=advisor_id,
        title="New Session Registration",
        message=f"{founder_name} registered for your session: {session_title}.",
        type="info",
        link="/advisor/panel",
        entity_type="session",
        entity_id=session_id,
    )


async def notify_referral_credited(db: AsyncSession, referrer_id: str, referred_name: str, credits: int) -> None:
    await notify(
        db,
        user_id=referrer_id,
        title="Referral Bonus",
        message=f"{referred_name} joined VenturePrep with your referral link. You earned {credits} credits!",
        type="success",
        link="/credits",
        entity_type="referral",
    )


async def notify_vault_access_granted(db: AsyncSession, advisor_id: str, founder_name: str, filename: str, request_id: str) -> None:
    await notify(
        db,
        user_id=advisor_id,
        title="Vault Access Granted",
        message=f"{founder_name} shared \"{filename}\" with you from their vault.",
        type="info",
        link="/advisor/panel",
        entity_type="advisor_request",
        entity_id=request_id,
    )
