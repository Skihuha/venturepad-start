"""Covers the HS256 JWT verification path in app/auth.py."""
import time

import pytest
from jose import jwt
from jose.exceptions import JWTError

from app import auth as auth_module

TEST_SECRET = "test-jwt-secret-for-unit-tests"


def _make_token(secret: str = TEST_SECRET, exp_delta: int = 3600, **claims) -> str:
    payload = {
        "sub": "11111111-1111-1111-1111-111111111111",
        "email": "founder@example.com",
        "exp": int(time.time()) + exp_delta,
        **claims,
    }
    return jwt.encode(payload, secret, algorithm="HS256")


def test_decode_hs256_returns_claims_for_valid_token(monkeypatch):
    monkeypatch.setattr(auth_module.settings, "SUPABASE_JWT_SECRET", TEST_SECRET)
    token = _make_token()

    payload = auth_module._decode_hs256(token)

    assert payload["sub"] == "11111111-1111-1111-1111-111111111111"
    assert payload["email"] == "founder@example.com"


def test_decode_hs256_rejects_token_signed_with_wrong_secret(monkeypatch):
    monkeypatch.setattr(auth_module.settings, "SUPABASE_JWT_SECRET", TEST_SECRET)
    token = _make_token(secret="a-completely-different-secret")

    with pytest.raises(JWTError):
        auth_module._decode_hs256(token)


def test_decode_hs256_rejects_expired_token(monkeypatch):
    monkeypatch.setattr(auth_module.settings, "SUPABASE_JWT_SECRET", TEST_SECRET)
    token = _make_token(exp_delta=-3600)

    with pytest.raises(JWTError):
        auth_module._decode_hs256(token)
