"""
Subscription Billing Cron — recurring charges for Market Intelligence Pro (V2 pricing).

Finds active subscriptions past their current_period_end and either cancels them
(if cancel_at_period_end was set) or re-charges the saved card via Paystack's
charge_authorization -- no new checkout, no user action needed.
"""
import uuid
import logging
from datetime import datetime, timedelta

from sqlalchemy.future import select

from app.database import AsyncSessionLocal
from app.models.subscriptions import Subscription
from app.models.users import User
from app.services import paystack_service, notification_service

logger = logging.getLogger(__name__)


async def run_subscription_billing_cron() -> None:
    async with AsyncSessionLocal() as db:
        now = datetime.utcnow()
        result = await db.execute(
            select(Subscription).where(
                Subscription.status == "active",
                Subscription.current_period_end <= now,
            )
        )
        due = result.scalars().all()

        if not due:
            logger.info("[subscription_billing] No subscriptions due for renewal")
            return

        renewed, canceled, failed = 0, 0, 0
        for sub in due:
            if sub.cancel_at_period_end:
                sub.status = "canceled"
                canceled += 1
                await db.commit()
                logger.info(f"[subscription_billing] Canceled subscription {sub.id} (user requested)")
                continue

            if not sub.paystack_authorization_code:
                # Can't renew without a reusable card token -- mark past_due and let
                # the founder re-subscribe from the paywall.
                sub.status = "past_due"
                failed += 1
                await db.commit()
                logger.warning(f"[subscription_billing] Subscription {sub.id} has no saved card -- marked past_due")
                continue

            user_result = await db.execute(select(User).where(User.id == sub.user_id))
            user = user_result.scalars().first()
            if not user or not user.email:
                sub.status = "past_due"
                failed += 1
                await db.commit()
                continue

            reference = f"vp-mi-sub-renewal-{uuid.uuid4().hex[:12]}"
            sub.last_charge_reference = reference
            await db.commit()

            try:
                resp = await paystack_service.charge_authorization(
                    authorization_code=sub.paystack_authorization_code,
                    email=user.email,
                    amount_usd=sub.amount_usd,
                    reference=reference,
                )
                data = resp.get("data", {})
                if data.get("status") == "success":
                    sub.current_period_start = now
                    sub.current_period_end = now + timedelta(days=30)
                    renewed += 1
                    await db.commit()
                    logger.info(f"[subscription_billing] Renewed subscription {sub.id}")
                else:
                    sub.status = "past_due"
                    failed += 1
                    await db.commit()
                    await _notify_past_due(db, sub)
                    logger.warning(f"[subscription_billing] Renewal declined for subscription {sub.id}")
            except Exception as e:
                sub.status = "past_due"
                failed += 1
                await db.commit()
                await _notify_past_due(db, sub)
                logger.error(f"[subscription_billing] Renewal charge failed for subscription {sub.id}: {e}")

        logger.info(f"[subscription_billing] Done -- renewed={renewed}, canceled={canceled}, failed={failed}")


async def _notify_past_due(db, sub: Subscription) -> None:
    try:
        await notification_service.notify(
            db,
            user_id=sub.user_id,
            title="Market Intelligence Pro Payment Failed",
            message="We couldn't renew your subscription. Re-subscribe to keep full access to the deal database.",
            type="warning",
            link="/market-intelligence",
        )
    except Exception as e:
        logger.warning(f"[subscription_billing] Past-due notification failed for subscription {sub.id}: {e}")
