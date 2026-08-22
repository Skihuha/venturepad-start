"""
Webhook handlers for third-party services.
Currently: Paystack charge.success and transfer.success events.
"""

import json
import logging
import uuid

from fastapi import APIRouter, Request, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from fastapi import Depends
from app.models.advisor import AdvisorTransaction, AdvisorRequest
from app.models.users import AdvisorProfile, FounderProfile
from app.models.subscriptions import Subscription
from app.services import paystack_service, notification_service

router = APIRouter()
logger = logging.getLogger(__name__)

PLATFORM_FEE_PCT = 0.15   # 15% platform fee; 85% to advisor


@router.post("/paystack")
async def paystack_webhook(
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """
    Receives and validates Paystack webhook events.
    Processes: charge.success, transfer.success, transfer.failed
    """
    payload = await request.body()
    signature = request.headers.get("x-paystack-signature", "")

    if not paystack_service.verify_webhook_signature(payload, signature):
        logger.warning("[Webhook] Invalid Paystack signature — request rejected")
        raise HTTPException(status_code=400, detail="Invalid signature")

    try:
        event = json.loads(payload)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid JSON payload")

    event_type = event.get("event")
    data = event.get("data", {})

    logger.info(f"[Webhook] Received event: {event_type}")

    if event_type == "charge.success":
        # Subscription checkouts and advisor job payments share this one event type --
        # dispatch on the reference prefix so the correct, already-working receiver
        # stays the single source of truth (the reliable fallback if a user closes
        # their browser before the frontend's own /verify call fires).
        reference = data.get("reference", "")
        if reference.startswith("vp-mi-sub-"):
            await _handle_subscription_charge_success(db, data)
        else:
            await _handle_charge_success(db, data)
    elif event_type == "transfer.success":
        await _handle_transfer_success(db, data)
    elif event_type == "transfer.failed":
        await _handle_transfer_failed(db, data)

    return {"status": "ok"}


async def _handle_charge_success(db: AsyncSession, data: dict) -> None:
    """Founder payment confirmed — mark transaction as held (funds in escrow)."""
    reference = data.get("reference")
    if not reference:
        return

    result = await db.execute(
        select(AdvisorTransaction).where(AdvisorTransaction.paystack_reference == reference)
    )
    tx = result.scalar_one_or_none()
    if not tx:
        logger.warning(f"[Webhook] charge.success — no transaction found for ref {reference}")
        return

    tx.status = "held"

    # Also update the job payment status if we have a request
    job_result = await db.execute(
        select(AdvisorRequest).where(AdvisorRequest.id == tx.request_id)
    )
    job = job_result.scalar_one_or_none()

    # Notify founder of payment confirmation
    try:
        if job:
            founder_result = await db.execute(
                select(FounderProfile).where(FounderProfile.id == job.founder_id)
            )
            fp = founder_result.scalar_one_or_none()
            if fp:
                adv_result = await db.execute(
                    select(AdvisorProfile).where(AdvisorProfile.id == job.advisor_id)
                )
                adv = adv_result.scalar_one_or_none()
                adv_name = adv.full_name if adv else "Advisor"
                await notification_service.notify_payment_confirmed(
                    db, str(fp.user_id), adv_name, tx.amount_usd, str(tx.request_id)
                )
    except Exception as e:
        logger.warning(f"[Webhook] Notification failed after charge.success: {e}")

    await db.commit()
    logger.info(f"[Webhook] charge.success processed for ref {reference}")


async def _handle_subscription_charge_success(db: AsyncSession, data: dict) -> None:
    """Fallback for Market Intelligence Pro checkouts and billing-cron renewals --
    the frontend's own POST /subscriptions/market-intel/verify call is the primary
    path for a fresh checkout; the recurring cron applies its own charge_authorization
    response directly. This exists for the case where a user closes their browser
    before /verify fires, same reasoning as _handle_charge_success above."""
    from app.routers.subscriptions import _activate_subscription

    reference = data.get("reference")
    if not reference:
        return

    result = await db.execute(select(Subscription).where(Subscription.last_charge_reference == reference))
    sub = result.scalar_one_or_none()
    if not sub:
        logger.warning(f"[Webhook] subscription charge.success — no subscription found for ref {reference}")
        return

    if sub.status == "active":
        logger.info(f"[Webhook] subscription charge.success for ref {reference} already applied")
        return

    _activate_subscription(sub, data)
    await db.commit()

    try:
        await notification_service.notify(
            db,
            user_id=sub.user_id,
            title="Market Intelligence Pro Activated",
            message="You now have full access to the deal database and company directory.",
            type="success",
            link="/market-intelligence",
        )
    except Exception as e:
        logger.warning(f"[Webhook] Notification failed after subscription charge.success: {e}")

    logger.info(f"[Webhook] subscription charge.success processed for ref {reference}")


async def _handle_transfer_success(db: AsyncSession, data: dict) -> None:
    """Advisor payout transfer confirmed."""
    transfer_code = data.get("transfer_code")
    if not transfer_code:
        return

    result = await db.execute(
        select(AdvisorTransaction).where(
            AdvisorTransaction.paystack_transfer_code == transfer_code
        )
    )
    tx = result.scalar_one_or_none()
    if not tx:
        logger.warning(f"[Webhook] transfer.success — no transaction found for code {transfer_code}")
        return

    tx.status = "transferred"
    tx.payout_status = "confirmed"
    await db.commit()
    logger.info(f"[Webhook] transfer.success processed for code {transfer_code}")


async def _handle_transfer_failed(db: AsyncSession, data: dict) -> None:
    """Advisor payout transfer failed."""
    transfer_code = data.get("transfer_code")
    if not transfer_code:
        return

    result = await db.execute(
        select(AdvisorTransaction).where(
            AdvisorTransaction.paystack_transfer_code == transfer_code
        )
    )
    tx = result.scalar_one_or_none()
    if not tx:
        return

    tx.payout_status = "failed"
    await db.commit()
    logger.warning(f"[Webhook] transfer.failed for code {transfer_code}")
