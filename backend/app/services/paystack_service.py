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
from tenacity import retry, retry_if_exception, stop_after_attempt, wait_exponential

from app.config import settings

logger = logging.getLogger(__name__)

PAYSTACK_BASE = "https://api.paystack.co"

# Retries only what's actually safe to retry:
#   - ConnectError/ConnectTimeout: the request never reached Paystack, so
#     resending it can't cause a duplicate side effect anywhere.
#   - ReadTimeout / 5xx: the request may have already been processed on
#     Paystack's side even though we didn't get a response back. Safe to
#     retry for read-only or reference-deduped calls, but NOT for
#     initiate_transfer (see below) where a retried transfer could mean two
#     real bank payouts for one intended transfer.
def _is_transient(exc: BaseException) -> bool:
    if isinstance(exc, (httpx.ConnectError, httpx.ConnectTimeout, httpx.ReadTimeout)):
        return True
    if isinstance(exc, httpx.HTTPStatusError):
        return exc.response.status_code >= 500
    return False


def _is_preflight_only(exc: BaseException) -> bool:
    return isinstance(exc, (httpx.ConnectError, httpx.ConnectTimeout))


_retry_transient = retry(
    retry=retry_if_exception(_is_transient),
    stop=stop_after_attempt(3),
    wait=wait_exponential(multiplier=0.5, min=0.5, max=4),
    reraise=True,
)

_retry_preflight_only = retry(
    retry=retry_if_exception(_is_preflight_only),
    stop=stop_after_attempt(3),
    wait=wait_exponential(multiplier=0.5, min=0.5, max=4),
    reraise=True,
)

def _headers() -> dict:
    key = getattr(settings, "PAYSTACK_SECRET_KEY", "")
    return {
        "Authorization": f"Bearer {key}",
        "Content-Type": "application/json",
    }


def usd_to_kobo(amount_usd: float) -> int:
    """Convert USD amount to Paystack minor units."""
    return int(round(amount_usd * settings.PAYSTACK_CONVERSION_RATE * 100))


@_retry_transient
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
        "currency": settings.PAYSTACK_CURRENCY,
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


@_retry_transient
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


@_retry_transient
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
        "currency": settings.PAYSTACK_CURRENCY,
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


@_retry_preflight_only
async def initiate_transfer(
    amount_usd: float,
    recipient_code: str,
    reference: str,
    reason: str = "Advisor payout",
) -> dict:
    """
    Initiate a bank transfer to an advisor's account.
    Returns the transfer object including transfer_code.

    Only retries a connection failure that happened BEFORE the request
    reached Paystack (see _retry_preflight_only) -- this moves real money,
    so a retry after the request may have already been received and
    processed (a timeout waiting for the response, a 5xx after the transfer
    actually went through) must not auto-retry and risk a second payout for
    one intended transfer. A failure here should surface to a human, not be
    silently retried.
    """
    payload = {
        "source": "balance",
        "amount": usd_to_kobo(amount_usd),
        "recipient": recipient_code,
        "reason": reason,
        "reference": reference,
        "currency": settings.PAYSTACK_CURRENCY,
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


@_retry_transient
async def charge_authorization(
    authorization_code: str,
    email: str,
    amount_usd: float,
    reference: str,
) -> dict:
    """
    Charge a previously-saved card authorization (no checkout redirect) — used for
    recurring subscription billing. Returns the API response dict; caller checks
    data.status == "success".
    """
    payload = {
        "authorization_code": authorization_code,
        "email": email,
        "amount": usd_to_kobo(amount_usd),
        "reference": reference,
        "currency": settings.PAYSTACK_CURRENCY,
    }
    try:
        async with httpx.AsyncClient(timeout=30) as client:
            resp = await client.post(
                f"{PAYSTACK_BASE}/transaction/charge_authorization",
                json=payload,
                headers=_headers(),
            )
            resp.raise_for_status()
            return resp.json()
    except Exception as e:
        logger.error(f"[Paystack] charge_authorization failed: {e}")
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
