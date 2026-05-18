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
from sqlalchemy.future import select

from app.auth import get_current_user
from app.config import settings
from app.database import get_db
from app.models.credits import CreditTransaction, UserCredits
from app.services.mpesa_service import mpesa_service
from app.limiter import limiter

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
}

CREDIT_PACKS = [
    {"id": "starter", "name": "Starter",  "credits": 100,  "price_usd": 1.50,  "price_cents": 150,  "price_kes": 200,   "popular": False},
    {"id": "builder", "name": "Builder",  "credits": 500,  "price_usd": 5.00,  "price_cents": 500,  "price_kes": 650,   "popular": True},
    {"id": "pro",     "name": "Pro",      "credits": 1000, "price_usd": 8.00,  "price_cents": 800,  "price_kes": 1000,  "popular": False},
    {"id": "studio",  "name": "Studio",   "credits": 5000, "price_usd": 35.00, "price_cents": 3500, "price_kes": 4500,  "popular": False},
]

PAYSTACK_API = "https://api.paystack.co"


# ── Helpers ───────────────────────────────────────────────────────────────────

async def get_or_create_balance(user_id: str, db: AsyncSession) -> UserCredits:
    """Return (or create with 50 free credits) a user's credit record."""
    uid = uuid.UUID(user_id)
    result = await db.execute(select(UserCredits).where(UserCredits.user_id == uid))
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
        await db.commit()
    return record


async def deduct_credits(user_id: str, feature: str, db: AsyncSession) -> dict:
    """
    Deduct credits for a feature. Returns {"ok": True} or raises HTTPException 402.
    Call this at the start of any AI-powered endpoint that costs credits.
    """
    cost = FEATURE_COSTS.get(feature, 0)
    if cost == 0:
        return {"ok": True, "balance": None}

    record = await get_or_create_balance(user_id, db)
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
    return {"ok": True, "balance": record.balance, "spent": cost}


# ── API Endpoints ─────────────────────────────────────────────────────────────

@router.get("/balance")
async def get_balance(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Get current credit balance + recent transactions."""
    user_id = current_user.get("id")
    record = await get_or_create_balance(user_id, db)

    tx_result = await db.execute(
        select(CreditTransaction)
        .where(CreditTransaction.user_id == uuid.UUID(user_id))
        .order_by(CreditTransaction.created_at.desc())
        .limit(15)
    )
    transactions = tx_result.scalars().all()

    return {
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

    # Paystack initialize transaction
    payload = {
        "email": user_email,
        "amount": pack["price_cents"],   # in USD cents (currency=USD)
        "currency": "USD",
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
    pack = next((p for p in CREDIT_PACKS if p["id"] == req.pack_id), None)
    if not pack:
        raise HTTPException(status_code=400, detail="Invalid pack ID")

    user_id = current_user.get("id")
    
    try:
        # Initiation
        response = await mpesa_service.stk_push(
            phone_number=req.phone_number,
            amount=pack["price_kes"],
            account_ref=f"VPC-{user_id[:8]}",
            transaction_desc=f"VPCredits {pack['name']} Pack"
        )
        
        checkout_id = response.get("CheckoutRequestID")
        
        # Create a "pending" transaction record (amount 0 for now, or just track it)
        # Actually, we can't easily track user_id in the callback without storing it here.
        tx = CreditTransaction(
            id=uuid.uuid4(),
            user_id=uuid.UUID(user_id),
            amount=0, # 0 until confirmed
            description=f"M-Pesa Pending: {pack['credits']} credits ({pack['name']} pack)",
            feature="purchase_pending",
            mpesa_checkout_id=checkout_id
        )
        db.add(tx)
        await db.commit()
        
        return {
            "status": "pending",
            "checkout_id": checkout_id,
            "message": "STK Push initiated. Please check your phone."
        }
    except Exception as e:
        if isinstance(e, HTTPException): raise e
        raise HTTPException(status_code=500, detail=f"M-Pesa initiation failed: {str(e)}")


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

    # Verify webhook signature
    if settings.PAYSTACK_SECRET_KEY:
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

            # Idempotency: skip if this reference was already processed
            existing = await db.execute(
                select(CreditTransaction).where(
                    CreditTransaction.paystack_reference == reference
                )
            )
            if existing.scalars().first():
                return {"status": "already_processed"}

            record = await get_or_create_balance(user_id, db)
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
            await db.commit()

    return {"status": "ok"}


@router.post("/webhook/mpesa")
async def mpesa_webhook(
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """
    M-Pesa callback — called by Safaricom after an STK Push.
    """
    try:
        data = await request.json()
    except Exception:
        return {"ResultCode": 1, "ResultDesc": "Invalid JSON"}

    stk_callback = data.get("Body", {}).get("stkCallback", {})
    result_code = stk_callback.get("ResultCode")
    checkout_id = stk_callback.get("CheckoutRequestID")
    
    if result_code == 0:
        # Success!
        # Find the pending transaction
        result = await db.execute(
            select(CreditTransaction).where(CreditTransaction.mpesa_checkout_id == checkout_id)
        )
        tx = result.scalars().first()
        
        if tx and tx.amount == 0:
            # Get the pack credits from description or metadata
            # For simplicity, I'll extract it from description or just re-match pack_id if I stored it.
            # I should have stored pack_id. Let's look at description: "M-Pesa Pending: 100 credits..."
            import re
            match = re.search(r"(\d+) credits", tx.description)
            credits = int(match.group(1)) if match else 0
            
            if credits > 0:
                tx.amount = credits
                tx.description = tx.description.replace("M-Pesa Pending:", "M-Pesa Purchased:")
                tx.feature = "purchase"
                
                # Update balance
                record = await get_or_create_balance(str(tx.user_id), db)
                record.balance += credits
                
                await db.commit()
                print(f"[MPESA SUCCESS] Credited {credits} to user {tx.user_id}")
    else:
        # Failed or cancelled
        result = await db.execute(
            select(CreditTransaction).where(CreditTransaction.mpesa_checkout_id == checkout_id)
        )
        tx = result.scalars().first()
        if tx:
            tx.description = f"M-Pesa Failed: {stk_callback.get('ResultDesc', 'Unknown error')}"
            tx.feature = "purchase_failed"
            await db.commit()

    return {"ResultCode": 0, "ResultDesc": "Success"}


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

    # Idempotency check
    existing = await db.execute(
        select(CreditTransaction).where(
            CreditTransaction.paystack_reference == reference
        )
    )
    if existing.scalars().first():
        record = await get_or_create_balance(current_user_id, db)
        return {"credited": False, "already_credited": True, "balance": record.balance}

    record = await get_or_create_balance(current_user_id, db)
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
    await db.commit()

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
    record = await get_or_create_balance(user_id, db)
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
    return {"balance": record.balance, "granted": amount}
