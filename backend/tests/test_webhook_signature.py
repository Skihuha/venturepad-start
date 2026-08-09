"""
Covers the Paystack webhook fail-closed fix: a misconfigured or missing secret,
or a forged signature, must reject the request rather than silently trusting
an unsigned payload (which would let anyone credit their own account by
posting a fake charge.success event).
"""
import hashlib
import hmac
import json

import pytest
from fastapi import HTTPException
from starlette.requests import Request

from app.routers.credits import paystack_webhook


def _make_request(body: bytes, signature: str | None) -> Request:
    headers = []
    if signature is not None:
        headers.append((b"x-paystack-signature", signature.encode()))

    async def receive():
        return {"type": "http.request", "body": body, "more_body": False}

    scope = {
        "type": "http",
        "headers": headers,
        "method": "POST",
        "path": "/api/v1/credits/webhook",
    }
    return Request(scope, receive=receive)


async def test_webhook_rejects_missing_signature(monkeypatch):
    monkeypatch.setattr("app.routers.credits.settings.PAYSTACK_SECRET_KEY", "test-secret")
    body = json.dumps({"event": "charge.success", "data": {"reference": "fake"}}).encode()
    request = _make_request(body, signature=None)

    with pytest.raises(HTTPException) as exc:
        await paystack_webhook(request, db=None)
    assert exc.value.status_code == 400


async def test_webhook_rejects_forged_signature(monkeypatch):
    monkeypatch.setattr("app.routers.credits.settings.PAYSTACK_SECRET_KEY", "test-secret")
    body = json.dumps({"event": "charge.success", "data": {"reference": "fake"}}).encode()
    request = _make_request(body, signature="0" * 128)

    with pytest.raises(HTTPException) as exc:
        await paystack_webhook(request, db=None)
    assert exc.value.status_code == 400


async def test_webhook_rejects_when_secret_not_configured(monkeypatch):
    monkeypatch.setattr("app.routers.credits.settings.PAYSTACK_SECRET_KEY", "")
    body = json.dumps({"event": "charge.success", "data": {"reference": "fake"}}).encode()
    # Even a correctly-signed-for-empty-secret request must be rejected — an
    # empty/unset secret must fail closed, not skip verification entirely.
    request = _make_request(body, signature="anything")

    with pytest.raises(HTTPException) as exc:
        await paystack_webhook(request, db=None)
    assert exc.value.status_code == 503


async def test_webhook_accepts_correctly_signed_payload_past_signature_check(monkeypatch):
    monkeypatch.setattr("app.routers.credits.settings.PAYSTACK_SECRET_KEY", "test-secret")
    # status "pending" (not "success") short-circuits before any DB access, so
    # this proves the signature check passed without needing a real db/session.
    body = json.dumps({"event": "charge.success", "data": {"status": "pending", "reference": "fake"}}).encode()
    valid_sig = hmac.new(b"test-secret", msg=body, digestmod=hashlib.sha512).hexdigest()
    request = _make_request(body, signature=valid_sig)

    result = await paystack_webhook(request, db=None)
    assert result == {"status": "ok"}
