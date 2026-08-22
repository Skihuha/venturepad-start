"""
Subscriptions Router — Market Intelligence Pro (V2 pricing).

Clones app/routers/advisor.py's payment pattern (initialize -> Paystack redirect ->
verify), which correctly calls the shared app/services/paystack_service.py client --
NOT credits.py's pattern, which duplicates raw Paystack HTTP calls inline.

The one thing with no advisor.py precedent: advisor payments are one-off, so nothing
there captures a reusable card token. Subscriptions do, from the same verify response,
for cron_subscription_billing.py to re-charge each period without a new checkout.
"""
import uuid
import logging
from datetime import datetime, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select

from app.database import get_db
from app.auth import get_current_user
from app.models.users import User
from app.models.subscriptions import Subscription
from app.services import notification_service

logger = logging.getLogger(__name__)
router = APIRouter()

PRODUCT = "market_intel_pro"
PRICE_USD = 29.0
PERIOD_DAYS = 30


async def has_active_market_intel_subscription(db: AsyncSession, user_id) -> bool:
    """Entitlement check used directly inside market_intel.py's gated endpoints --
    a plain helper, not a FastAPI dependency, so plan-gating stays separate from the
    role-gating ProtectedRoute already does on the frontend."""
    result = await db.execute(
        select(Subscription).where(
            Subscription.user_id == user_id,
            Subscription.product == PRODUCT,
            Subscription.status == "active",
        )
    )
    return result.scalars().first() is not None


@router.get("/market-intel/status")
async def get_subscription_status(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Subscription).where(
            Subscription.user_id == uuid.UUID(current_user["id"]),
            Subscription.product == PRODUCT,
        ).order_by(Subscription.created_at.desc())
    )
    sub = result.scalars().first()
    if not sub:
        return {"plan": "free", "status": "active", "current_period_end": None}
    return {
        "plan": "pro" if sub.status == "active" else "free",
        "status": sub.status,
        "current_period_end": sub.current_period_end.isoformat() if sub.current_period_end else None,
        "cancel_at_period_end": sub.cancel_at_period_end,
        "amount_usd": sub.amount_usd,
    }


@router.post("/market-intel/initialize")
async def initialize_subscription(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Founder starts a Market Intelligence Pro checkout. Returns
    { authorization_url, reference } to redirect to."""
    from app.services import paystack_service
    from app.config import settings

    user_uuid = uuid.UUID(current_user["id"])

    if await has_active_market_intel_subscription(db, user_uuid):
        raise HTTPException(status_code=400, detail="You already have an active Market Intelligence Pro subscription")

    user_result = await db.execute(select(User).where(User.id == str(user_uuid)))
    user = user_result.scalars().first()
    if not user or not user.email:
        raise HTTPException(status_code=400, detail="User email not found")

    reference = f"vp-mi-sub-{uuid.uuid4().hex[:12]}"

    sub = Subscription(
        id=uuid.uuid4(),
        user_id=user_uuid,
        product=PRODUCT,
        status="incomplete",
        amount_usd=PRICE_USD,
        interval="monthly",
        last_charge_reference=reference,
    )
    db.add(sub)
    await db.commit()

    try:
        callback_url = f"{settings.FRONTEND_URL}/market-intelligence?sub_ref={reference}"
        resp = await paystack_service.initialize_transaction(
            email=user.email,
            amount_usd=PRICE_USD,
            reference=reference,
            metadata={"user_id": str(user_uuid), "product": PRODUCT},
            callback_url=callback_url,
        )
        auth_url = resp.get("data", {}).get("authorization_url")
        return {"authorization_url": auth_url, "reference": reference, "amount_usd": PRICE_USD}
    except Exception as e:
        sub.status = "canceled"
        await db.commit()
        raise HTTPException(status_code=502, detail=f"Paystack error: {str(e)[:120]}")


@router.post("/market-intel/verify")
async def verify_subscription(
    reference: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Called by the frontend after the user returns from Paystack checkout."""
    from app.services import paystack_service

    user_uuid = uuid.UUID(current_user["id"])

    result = await db.execute(select(Subscription).where(Subscription.last_charge_reference == reference))
    sub = result.scalars().first()
    if not sub or sub.user_id != user_uuid:
        raise HTTPException(status_code=404, detail="Subscription not found")

    if sub.status == "active":
        return {"status": "active", "already_verified": True}

    try:
        resp = await paystack_service.verify_transaction(reference)
        data = resp.get("data", {})
        if data.get("status") == "success":
            _activate_subscription(sub, data)
            await db.commit()
            await notification_service.notify(
                db,
                user_id=user_uuid,
                title="Market Intelligence Pro Activated",
                message="You now have full access to the deal database and company directory.",
                type="success",
                link="/market-intelligence",
            )
            return {"status": "active"}
        raise HTTPException(status_code=400, detail="Payment was not successful")
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Paystack error: {str(e)[:120]}")


@router.post("/market-intel/cancel")
async def cancel_subscription(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Access continues through the paid period -- standard SaaS behavior, no
    immediate downgrade. The billing cron cancels it for real once the period ends."""
    user_uuid = uuid.UUID(current_user["id"])
    result = await db.execute(
        select(Subscription).where(
            Subscription.user_id == user_uuid,
            Subscription.product == PRODUCT,
            Subscription.status == "active",
        )
    )
    sub = result.scalars().first()
    if not sub:
        raise HTTPException(status_code=404, detail="No active subscription to cancel")

    sub.cancel_at_period_end = True
    await db.commit()
    return {"message": "Subscription will not renew after the current period ends", "current_period_end": sub.current_period_end.isoformat() if sub.current_period_end else None}


def _activate_subscription(sub: Subscription, paystack_data: dict) -> None:
    """Shared by the frontend /verify call and the webhook fallback -- both need to
    apply the exact same state transition."""
    now = datetime.utcnow()
    sub.status = "active"
    sub.current_period_start = now
    sub.current_period_end = now + timedelta(days=PERIOD_DAYS)
    auth = paystack_data.get("authorization") or {}
    if auth.get("reusable") and auth.get("authorization_code"):
        sub.paystack_authorization_code = auth["authorization_code"]
    customer = paystack_data.get("customer") or {}
    if customer.get("customer_code"):
        sub.paystack_customer_code = customer["customer_code"]
