"""VenturePrepCredits — unified AI credit system powered by Paystack.

Credit costs per feature:
  Agent 0 (Founder DNA): 5  credits (FREE for first run)
  Simulation:            10 credits
  Deck Doctor:           8  credits
  Deck Architect:        15 credits
  Voice Analysis:        3  credits
  Video Analysis:        3  credits

New user bonus: 50 free credits on first login.
Works with Claude (Anthropic), Gemini (Google), and GPT (OpenAI).

Paystack setup:
  Add to your .env file:
    PAYSTACK_SECRET_KEY=sk_live_xxxxxxxxxxxxxxxxxxxx
    PAYSTACK_PUBLIC_KEY=pk_live_xxxxxxxxxxxxxxxxxxxx

  In your Paystack dashboard:
    - Set webhook URL to: https://your-domain.com/api/v1/credits/webhook
    - Enable the event: charge.success
"""
import hashlib
import hmac
import json
import uuid

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.exc import IntegrityError
from sqlalchemy.future import select

from app.auth import get_current_user
from app.config import settings
from app.database import get_db
from app.models.credits import CreditTransaction, UserCredits
from app.limiter import limiter
from app.services.cache_service import cache

router = APIRouter()

# ── Constants ─────────────────────────────────────────────────────────────────

# 1 Credit = ~$0.015 (1.5 US Cents) based on Starter Pack ($1.50 for 100 credits)
# Claude 3.5 Sonnet average blended cost per 1k tokens (input/output) = ~$0.008 (0.8 cents)
# Therefore, 1000 tokens ≈ 0.53 Credits (base cost).
# With a 40% markup, 1000 tokens ≈ 0.75 Credits.
# We map Average Tokens -> Credits using: (Tokens / 1000) * 0.75

FEATURE_COSTS: dict[str, int] = {
    "agent0": 3,               # ~4,000 tokens * 0.75
    "simulation": 6,           # ~8,000 tokens * 0.75
    "deck_doctor": 4,          # ~5,000 tokens * 0.75
    "deck_architect": 8,       # ~10,000 tokens * 0.75
    "voice": 3,                # ~4,000 tokens * 0.75
    "video": 5,                # ~6,000 tokens * 0.75
    "finance_modeler": 6,      # ~8,000 tokens * 0.75
    "agent_gtm": 4,            # ~5,000 tokens * 0.75
    "agent_due_diligence": 8,  # ~10,000 tokens * 0.75
    "agent_grant_writer": 6,   # ~8,000 tokens * 0.75
    "agent_term_sheet": 8,     # ~10,000 tokens * 0.75
}

CREDIT_PACKS = [
    {"id": "starter", "name": "Starter",  "credits": 100,  "price_usd": 5.00,  "price_cents": 500,  "price_kes": 650,   "popular": False},
    {"id": "builder", "name": "Builder",  "credits": 200,  "price_usd": 10.00, "price_cents": 1000, "price_kes": 1300,  "popular": True},
    {"id": "pro",     "name": "Pro",      "credits": 550,  "price_usd": 25.00, "price_cents": 2500, "price_kes": 3250,  "popular": False},
    {"id": "studio",  "name": "Studio",   "credits": 1200, "price_usd": 50.00, "price_cents": 5000, "price_kes": 6500,  "popular": False},
]

PAYSTACK_API = "https://api.paystack.co"


# ── Helpers ───────────────────────────────────────────────────────────────────

async def get_or_create_balance(user_id: str, db: AsyncSession, for_update: bool = False) -> UserCredits:
    """Return (or create with 50 free credits) a user's credit record.

    for_update=True takes a row lock (SELECT ... FOR UPDATE) so a second
    concurrent request touching the same user's balance blocks until this
    transaction commits, instead of both reading the same stale balance and
    racing to write it back (lost-update bug). Pass it from every call site
    that's about to mutate .balance; leave it off for read-only lookups.
    """
    uid = uuid.UUID(user_id)
    query = select(UserCredits).where(UserCredits.user_id == uid)
    if for_update:
        query = query.with_for_update()
    result = await db.execute(query)
    record = result.scalars().first()
    if not record:
        record = UserCredits(id=uuid.uuid4(), user_id=uid, balance=50)
        db.add(record)
        tx = CreditTransaction(
            id=uuid.uuid4(),
            user_id=uid,
            amount=50,
            description="Welcome bonus — 50 free VenturePrepCredits",
            feature="signup_bonus",
        )
        db.add(tx)
        try:
            await db.commit()
        except IntegrityError:
            # Two concurrent first-ever requests for the same brand-new user
            # (e.g. two tabs loading the dashboard at once) both tried to
            # create the row -- user_id is unique, so the loser re-fetches
            # what the winner just created instead of raising a 500.
            await db.rollback()
            result = await db.execute(select(UserCredits).where(UserCredits.user_id == uid))
            record = result.scalars().first()
    return record


async def deduct_credits(user_id: str, feature: str, db: AsyncSession) -> dict:
    """
    Deduct credits for a feature. Returns {"ok": True} or raises HTTPException 402.
    Call this at the start of any AI-powered endpoint that costs credits.
    """
    cost = FEATURE_COSTS.get(feature, 0)
    if cost == 0:
        return {"ok": True, "balance": None}

    record = await get_or_create_balance(user_id, db, for_update=True)
    if record.balance < cost:
        raise HTTPException(
            status_code=402,
            detail=(
                f"Insufficient credits. This feature costs {cost} VPCredits — "
                f"you have {record.balance}. Purchase more at /credits."
            ),
        )

    record.balance -= cost
    record.lifetime_spent += cost
    tx = CreditTransaction(
        id=uuid.uuid4(),
        user_id=uuid.UUID(user_id),
        amount=-cost,
        description=f"Used {cost} credits for {feature.replace('_', ' ').title()}",
        feature=feature,
    )
    db.add(tx)
    await db.commit()
    await cache.delete(f"credits_balance:{user_id}")
    return {"ok": True, "balance": record.balance, "spent": cost}


async def refund_credits(user_id: str, feature: str, db: AsyncSession, reason: str = "generation failed") -> dict:
    """
    Refund credits previously deducted for a feature that failed to actually produce
    a result (e.g. every LLM provider was down). Call this from the failure branch of
    any background AI job that deducted credits up front — never silently keep the
    charge and hand back a fabricated result instead.
    """
    cost = FEATURE_COSTS.get(feature, 0)
    if cost == 0:
        return {"ok": True, "refunded": 0}

    record = await get_or_create_balance(user_id, db, for_update=True)
    record.balance += cost
    record.lifetime_spent = max(0, record.lifetime_spent - cost)
    tx = CreditTransaction(
        id=uuid.uuid4(),
        user_id=uuid.UUID(user_id),
        amount=cost,
        description=f"Refund: {cost} credits for {feature.replace('_', ' ').title()} — {reason}",
        feature=feature,
    )
    db.add(tx)
    await db.commit()
    await cache.delete(f"credits_balance:{user_id}")
    return {"ok": True, "refunded": cost, "balance": record.balance}


# ── API Endpoints ─────────────────────────────────────────────────────────────

@router.get("/balance")
async def get_balance(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Get current credit balance + recent transactions."""
    user_id = current_user.get("id")
    uid = uuid.UUID(user_id)

    cache_key = f"credits_balance:{user_id}"
    cached = await cache.get(cache_key)
    if cached is not None:
        return cached

    # Balance + recent transactions in one outer join instead of two sequential
    # queries — each round trip costs ~1.7-1.8s in this environment (see
    # app/database.py). Falls back to the slower create-then-fetch path only
    # for brand-new users with no credit record yet.
    # UserCredits is unique per user, so ordering the joined rows by transaction
    # recency and limiting to 15 at the SQL level correctly yields the 15 most
    # recent transactions (each paired with the same, single credits row).
    rows = (await db.execute(
        select(UserCredits, CreditTransaction)
        .outerjoin(CreditTransaction, CreditTransaction.user_id == UserCredits.user_id)
        .where(UserCredits.user_id == uid)
        .order_by(CreditTransaction.created_at.desc())
        .limit(15)
    )).all()

    if not rows:
        record = await get_or_create_balance(user_id, db)
        transactions = []
    else:
        record = rows[0][0]
        transactions = [r[1] for r in rows if r[1] is not None]

    result = {
        "balance": record.balance,
        "lifetime_spent": record.lifetime_spent,
        "feature_costs": FEATURE_COSTS,
        "transactions": [
            {
                "id": str(t.id),
                "amount": t.amount,
                "description": t.description,
                "feature": t.feature,
                "created_at": str(t.created_at),
            }
            for t in transactions
        ],
    }
    await cache.set(cache_key, result, ttl=30)
    return result


@router.get("/packs")
async def get_credit_packs():
    """Return available credit purchase packs."""
    return {"packs": CREDIT_PACKS}


class PurchaseRequest(BaseModel):
    pack_id: str

class MpesaPurchaseRequest(BaseModel):
    pack_id: str
    phone_number: str


@router.post("/purchase")
@limiter.limit("5/minute")
async def purchase_credits(
    req: PurchaseRequest,
    request: Request,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Initialize a Paystack transaction for a credit pack.
    Returns a checkout_url — redirect the user to this URL to complete payment.

    Paystack amounts are in the minor unit of the currency:
      USD → cents (same as Stripe)
      NGN → kobo
    We store price_cents as USD cents and pass currency="USD".
    """
    pack = next((p for p in CREDIT_PACKS if p["id"] == req.pack_id), None)
    if not pack:
        raise HTTPException(status_code=400, detail="Invalid pack ID")

    if not settings.PAYSTACK_SECRET_KEY:
        raise HTTPException(
            status_code=503,
            detail="Payment not configured. Add PAYSTACK_SECRET_KEY to your .env file.",
        )

    user_id = current_user.get("id")
    user_email = current_user.get("email", "")

    # Convert USD cents to the operational Paystack currency minor units
    amount_usd = pack["price_cents"] / 100.0
    paystack_amount = int(round(amount_usd * settings.PAYSTACK_CONVERSION_RATE * 100))

    # Paystack initialize transaction
    payload = {
        "email": user_email,
        "amount": paystack_amount,
        "currency": settings.PAYSTACK_CURRENCY,
        "callback_url": f"{settings.FRONTEND_URL}/credits?success=1&credits={pack['credits']}",
        "metadata": {
            "user_id": user_id,
            "pack_id": pack["id"],
            "credits": str(pack["credits"]),
            "pack_name": pack["name"],
            "cancel_action": f"{settings.FRONTEND_URL}/credits?cancelled=1",
        },
    }

    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            response = await client.post(
                f"{PAYSTACK_API}/transaction/initialize",
                json=payload,
                headers={
                    "Authorization": f"Bearer {settings.PAYSTACK_SECRET_KEY}",
                    "Content-Type": "application/json",
                },
            )
            response.raise_for_status()
            data = response.json()

        if not data.get("status"):
            raise HTTPException(
                status_code=502,
                detail=f"Paystack error: {data.get('message', 'Unknown error')}",
            )

        return {
            "checkout_url": data["data"]["authorization_url"],
            "reference": data["data"]["reference"],
            "access_code": data["data"]["access_code"],
        }

    except httpx.HTTPStatusError as e:
        raise HTTPException(
            status_code=502,
            detail=f"Paystack returned {e.response.status_code}: {e.response.text[:200]}",
        )
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Payment setup failed: {str(e)}")


class CustomPurchaseRequest(BaseModel):
    amount_usd: float
    payment_method: str  # "card" or "mpesa"
    phone_number: str = ""

@router.post("/purchase/custom")
@limiter.limit("5/minute")
async def purchase_custom_credits(
    req: CustomPurchaseRequest,
    request: Request,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Purchase custom credits (minimum $5) via Paystack Card or M-Pesa STK Push.
    Includes the transparent fee structure:
      - 20 credits per $1 USD.
      - Card processing: 3.5% fee.
      - M-Pesa processing: 2% fee (converted at 1 USD = 130 KES).
    """
    if req.amount_usd < 5.0:
        raise HTTPException(status_code=400, detail="Minimum refill amount is $5.00")

    user_id = current_user.get("id")
    user_email = current_user.get("email", "")

    # Calculate credits: 20 credits per $1 USD
    credits = int(req.amount_usd * 20)

    if req.payment_method == "card":
        if not settings.PAYSTACK_SECRET_KEY:
            raise HTTPException(status_code=503, detail="Card payment gateway not configured.")

        # Card: 3.5% processing fee
        processing_fee = round(req.amount_usd * 0.035, 2)
        total_charged_usd = round(req.amount_usd + processing_fee, 2)

        # Convert total USD price to the operational Paystack currency minor units
        paystack_amount = int(round(total_charged_usd * settings.PAYSTACK_CONVERSION_RATE * 100))

        reference = f"vp-custom-{user_id[:8]}-{uuid.uuid4().hex[:8]}"
        payload = {
            "email": user_email,
            "amount": paystack_amount,
            "currency": settings.PAYSTACK_CURRENCY,
            "callback_url": f"{settings.FRONTEND_URL}/credits?success=1&credits={credits}",
            "metadata": {
                "user_id": user_id,
                "pack_id": "custom_refill",
                "credits": str(credits),
                "pack_name": f"Custom Refill ${req.amount_usd:.2f}",
                "cancel_action": f"{settings.FRONTEND_URL}/credits?cancelled=1",
            },
        }

        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                response = await client.post(
                    f"{PAYSTACK_API}/transaction/initialize",
                    json=payload,
                    headers={
                        "Authorization": f"Bearer {settings.PAYSTACK_SECRET_KEY}",
                        "Content-Type": "application/json",
                    },
                )
                response.raise_for_status()
                data = response.json()

            if not data.get("status"):
                raise HTTPException(
                    status_code=502,
                    detail=f"Paystack error: {data.get('message', 'Unknown error')}",
                )

            return {
                "status": "success",
                "checkout_url": data["data"]["authorization_url"],
                "reference": data["data"]["reference"],
                "credits": credits,
                "total_charged": total_charged_usd,
            }
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"Card payment setup failed: {str(e)}")

    elif req.payment_method == "mpesa":
        raise HTTPException(
            status_code=400,
            detail="M-Pesa payment method is no longer supported. Please use Card payment."
        )

    else:
        raise HTTPException(status_code=400, detail="Invalid payment method. Use 'card' or 'mpesa'.")



@router.post("/purchase/mpesa")
@limiter.limit("5/minute")
async def purchase_credits_mpesa(
    req: MpesaPurchaseRequest,
    request: Request,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Initialize an M-Pesa STK Push for a credit pack.
    """
    raise HTTPException(
        status_code=400,
        detail="M-Pesa payment method is no longer supported. Please use Card payment."
    )


@router.post("/webhook")
async def paystack_webhook(
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """
    Paystack webhook — called by Paystack after a successful payment.

    Paystack signs the request body with HMAC-SHA512 using your secret key.
    The signature is in the header: x-paystack-signature

    Configure this URL in your Paystack dashboard:
      https://your-domain.com/api/v1/credits/webhook
    Enable event: charge.success
    """
    body = await request.body()
    paystack_signature = request.headers.get("x-paystack-signature", "")

    # Verify webhook signature — fail CLOSED. A misconfigured/missing secret must
    # reject the request, not skip verification and trust an unsigned payload
    # (which would let anyone credit their own account by posting a fake charge.success).
    if not settings.PAYSTACK_SECRET_KEY:
        raise HTTPException(status_code=503, detail="Payment webhook is not configured")

    expected_signature = hmac.new(
        settings.PAYSTACK_SECRET_KEY.encode("utf-8"),
        msg=body,
        digestmod=hashlib.sha512,
    ).hexdigest()

    if not hmac.compare_digest(expected_signature, paystack_signature):
        raise HTTPException(status_code=400, detail="Invalid webhook signature")

    try:
        event = json.loads(body)
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="Invalid JSON payload")

    # Handle successful payment
    if event.get("event") == "charge.success":
        data = event.get("data", {})
        meta = data.get("metadata", {})

        user_id = meta.get("user_id")
        credits = int(meta.get("credits", 0))
        pack_id = meta.get("pack_id", "")
        reference = data.get("reference", "")

        # Only credit if payment was actually successful
        if data.get("status") == "success" and user_id and credits > 0:
            uid = uuid.UUID(user_id)

            # Idempotency fast path: skip if this reference was already processed.
            # This check alone is racy under concurrent delivery -- the DB's
            # unique constraint on paystack_reference (below) is what actually
            # guarantees no double-credit, this just avoids the extra work
            # and lock wait on the common case.
            existing = await db.execute(
                select(CreditTransaction).where(
                    CreditTransaction.paystack_reference == reference
                )
            )
            if existing.scalars().first():
                return {"status": "already_processed"}

            record = await get_or_create_balance(user_id, db, for_update=True)
            record.balance += credits

            tx = CreditTransaction(
                id=uuid.uuid4(),
                user_id=uid,
                amount=credits,
                description=f"Purchased {credits} VenturePrepCredits ({pack_id} pack)",
                feature="purchase",
                paystack_reference=reference,
            )
            db.add(tx)
            try:
                await db.commit()
            except IntegrityError:
                # Lost the race to a concurrent delivery of the same webhook --
                # the other request already recorded this reference. Roll back
                # our half-applied balance change and report success either way,
                # since Paystack only needs a 2xx to stop retrying.
                await db.rollback()
                return {"status": "already_processed"}
            await cache.delete(f"credits_balance:{user_id}")

    return {"status": "ok"}


@router.post("/webhook/mpesa")
async def mpesa_webhook(
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """
    M-Pesa callback — deprecated.
    """
    return {"ResultCode": 1, "ResultDesc": "M-Pesa is no longer supported"}


@router.get("/verify/{reference}")
async def verify_payment(
    reference: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Verify a Paystack transaction by reference and credit the user if successful.
    Use this as a fallback if the webhook hasn't fired yet (e.g. on the success redirect page).
    """
    if not settings.PAYSTACK_SECRET_KEY:
        raise HTTPException(status_code=503, detail="Payment not configured.")

    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            response = await client.get(
                f"{PAYSTACK_API}/transaction/verify/{reference}",
                headers={"Authorization": f"Bearer {settings.PAYSTACK_SECRET_KEY}"},
            )
            response.raise_for_status()
            data = response.json()
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Paystack verification failed: {str(e)}")

    if not data.get("status") or data["data"].get("status") != "success":
        return {"credited": False, "message": "Payment not successful"}

    txn_data = data["data"]
    meta = txn_data.get("metadata", {})
    user_id_from_meta = meta.get("user_id")
    current_user_id = current_user.get("id")

    # Security: only credit the user who initiated the payment
    if user_id_from_meta != current_user_id:
        raise HTTPException(status_code=403, detail="Payment reference does not belong to your account.")

    credits = int(meta.get("credits", 0))
    pack_id = meta.get("pack_id", "")

    if credits <= 0:
        return {"credited": False, "message": "No credits in payment metadata"}

    uid = uuid.UUID(current_user_id)

    # Idempotency fast path — the unique constraint on paystack_reference is
    # what actually guarantees no double-credit against the webhook path
    # crediting the same reference concurrently; see the try/except below.
    existing = await db.execute(
        select(CreditTransaction).where(
            CreditTransaction.paystack_reference == reference
        )
    )
    if existing.scalars().first():
        record = await get_or_create_balance(current_user_id, db)
        return {"credited": False, "already_credited": True, "balance": record.balance}

    record = await get_or_create_balance(current_user_id, db, for_update=True)
    record.balance += credits
    tx = CreditTransaction(
        id=uuid.uuid4(),
        user_id=uid,
        amount=credits,
        description=f"Purchased {credits} VenturePrepCredits ({pack_id} pack)",
        feature="purchase",
        paystack_reference=reference,
    )
    db.add(tx)
    try:
        await db.commit()
    except IntegrityError:
        # The webhook (or a duplicate call to this same endpoint) already
        # recorded this reference first.
        await db.rollback()
        record = await get_or_create_balance(current_user_id, db)
        return {"credited": False, "already_credited": True, "balance": record.balance}
    await cache.delete(f"credits_balance:{current_user_id}")

    return {"credited": True, "credits_added": credits, "balance": record.balance}


@router.post("/grant")
async def grant_credits_admin(
    user_id: str,
    amount: int,
    reason: str = "Admin grant",
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Admin only: manually grant credits to a user."""
    if current_user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Admin only")

    uid = uuid.UUID(user_id)
    record = await get_or_create_balance(user_id, db, for_update=True)
    record.balance += amount
    tx = CreditTransaction(
        id=uuid.uuid4(),
        user_id=uid,
        amount=amount,
        description=f"Admin grant: {reason}",
        feature="admin_grant",
    )
    db.add(tx)
    await db.commit()
    await cache.delete(f"credits_balance:{user_id}")
    return {"balance": record.balance, "granted": amount}
