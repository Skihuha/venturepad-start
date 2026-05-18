"""
Paystack Payment Service
Handles payment initialization, verification, transfers, and webhook validation.
All amounts in Paystack are in kobo (1 USD ≈ 1500 NGN ≈ 1_500_000 kobo at parity assumptions).
We store amounts in USD and convert at a configurable rate.
"""

import hashlib
import hmac
import logging
from typing import Optional

import httpx

from app.config import settings

logger = logging.getLogger(__name__)

PAYSTACK_BASE = "https://api.paystack.co"

# Approximate NGN conversion rate (override via env if needed)
NGN_PER_USD: float = float(getattr(settings, "NGN_PER_USD", 1500))


def _headers() -> dict:
    key = getattr(settings, "PAYSTACK_SECRET_KEY", "")
    return {
        "Authorization": f"Bearer {key}",
        "Content-Type": "application/json",
    }


def usd_to_kobo(amount_usd: float) -> int:
    """Convert USD amount to Paystack kobo value."""
    return int(round(amount_usd * NGN_PER_USD * 100))


async def initialize_transaction(
    email: str,
    amount_usd: float,
    reference: str,
    metadata: Optional[dict] = None,
    callback_url: Optional[str] = None,
) -> dict:
    """
    Initialize a Paystack payment.
    Returns the API response dict (includes authorization_url and access_code).
    """
    payload: dict = {
        "email": email,
        "amount": usd_to_kobo(amount_usd),
        "reference": reference,
        "currency": "NGN",
    }
    if metadata:
        payload["metadata"] = metadata
    if callback_url:
        payload["callback_url"] = callback_url

    try:
        async with httpx.AsyncClient(timeout=30) as client:
            resp = await client.post(
                f"{PAYSTACK_BASE}/transaction/initialize",
                json=payload,
                headers=_headers(),
            )
            resp.raise_for_status()
            return resp.json()
    except Exception as e:
        logger.error(f"[Paystack] initialize_transaction failed: {e}")
        raise


async def verify_transaction(reference: str) -> dict:
    """
    Verify a Paystack transaction by reference.
    Returns the API response dict; caller checks data.status == "success".
    """
    try:
        async with httpx.AsyncClient(timeout=30) as client:
            resp = await client.get(
                f"{PAYSTACK_BASE}/transaction/verify/{reference}",
                headers=_headers(),
            )
            resp.raise_for_status()
            return resp.json()
    except Exception as e:
        logger.error(f"[Paystack] verify_transaction failed: {e}")
        raise


async def create_transfer_recipient(
    name: str,
    account_number: str,
    bank_code: str,
) -> dict:
    """
    Create a Paystack transfer recipient (advisor bank account).
    Returns recipient_code for use in initiate_transfer.
    """
    payload = {
        "type": "nuban",
        "name": name,
        "account_number": account_number,
        "bank_code": bank_code,
        "currency": "NGN",
    }
    try:
        async with httpx.AsyncClient(timeout=30) as client:
            resp = await client.post(
                f"{PAYSTACK_BASE}/transferrecipient",
                json=payload,
                headers=_headers(),
            )
            resp.raise_for_status()
            return resp.json()
    except Exception as e:
        logger.error(f"[Paystack] create_transfer_recipient failed: {e}")
        raise


async def initiate_transfer(
    amount_usd: float,
    recipient_code: str,
    reference: str,
    reason: str = "Advisor payout",
) -> dict:
    """
    Initiate a bank transfer to an advisor's account.
    Returns the transfer object including transfer_code.
    """
    payload = {
        "source": "balance",
        "amount": usd_to_kobo(amount_usd),
        "recipient": recipient_code,
        "reason": reason,
        "reference": reference,
        "currency": "NGN",
    }
    try:
        async with httpx.AsyncClient(timeout=30) as client:
            resp = await client.post(
                f"{PAYSTACK_BASE}/transfer",
                json=payload,
                headers=_headers(),
            )
            resp.raise_for_status()
            return resp.json()
    except Exception as e:
        logger.error(f"[Paystack] initiate_transfer failed: {e}")
        raise


def verify_webhook_signature(payload: bytes, signature: str) -> bool:
    """
    Validate that a Paystack webhook request is authentic.
    Computes HMAC-SHA512 of the raw request body using the secret key.
    """
    secret = getattr(settings, "PAYSTACK_SECRET_KEY", "")
    if not secret:
        logger.warning("[Paystack] PAYSTACK_SECRET_KEY not configured — rejecting webhook")
        return False

    mac = hmac.new(secret.encode("utf-8"), payload, hashlib.sha512)  # noqa: E501 — stdlib hmac.new
    expected = mac.hexdigest()
    return hmac.compare_digest(expected, signature)
