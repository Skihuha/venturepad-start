"""Covers the HS256 JWT verification path in app/auth.py."""
import time

import pytest
from jose import jwt
from jose.exceptions import JWTError

from app import auth as auth_module

TEST_SECRET = "test-jwt-secret-for-unit-tests"
TEST_SUPABASE_URL = "https://ci-placeholder.supabase.co"
TEST_ISSUER = f"{TEST_SUPABASE_URL}/auth/v1"
TEST_AUDIENCE = "authenticated"


def _make_token(secret: str = TEST_SECRET, exp_delta: int = 3600, omit=(), **claims) -> str:
    """Builds a token shaped like a real Supabase-issued one (aud + iss
    included) by default — pass e.g. omit=("aud",) to build a malformed
    token for testing the require_aud/require_iss rejection path."""
    payload = {
        "sub": "11111111-1111-1111-1111-111111111111",
        "email": "founder@example.com",
        "exp": int(time.time()) + exp_delta,
        "aud": TEST_AUDIENCE,
        "iss": TEST_ISSUER,
        **claims,
    }
    for key in omit:
        payload.pop(key, None)
    return jwt.encode(payload, secret, algorithm="HS256")


def _patch_settings(monkeypatch):
    monkeypatch.setattr(auth_module.settings, "SUPABASE_JWT_SECRET", TEST_SECRET)
    monkeypatch.setattr(auth_module.settings, "SUPABASE_URL", TEST_SUPABASE_URL)


def test_decode_hs256_returns_claims_for_valid_token(monkeypatch):
    _patch_settings(monkeypatch)
    token = _make_token()

    payload = auth_module._decode_hs256(token)

    assert payload["sub"] == "11111111-1111-1111-1111-111111111111"
    assert payload["email"] == "founder@example.com"


def test_decode_hs256_rejects_token_signed_with_wrong_secret(monkeypatch):
    _patch_settings(monkeypatch)
    token = _make_token(secret="a-completely-different-secret")

    with pytest.raises(JWTError):
        auth_module._decode_hs256(token)


def test_decode_hs256_rejects_expired_token(monkeypatch):
    _patch_settings(monkeypatch)
    token = _make_token(exp_delta=-3600)

    with pytest.raises(JWTError):
        auth_module._decode_hs256(token)


# ── aud/iss verification (S-4) ────────────────────────────────────────────
# A structurally valid JWT signed with the shared secret but carrying the
# wrong audience/issuer — or none at all — must be rejected. Without this,
# any token minted for a different purpose (or a different Supabase project
# that happened to share a leaked secret) would authenticate here.

def test_decode_hs256_rejects_wrong_audience(monkeypatch):
    _patch_settings(monkeypatch)
    token = _make_token(aud="anon")

    with pytest.raises(JWTError):
        auth_module._decode_hs256(token)


def test_decode_hs256_rejects_missing_audience(monkeypatch):
    _patch_settings(monkeypatch)
    token = _make_token(omit=("aud",))

    with pytest.raises(JWTError):
        auth_module._decode_hs256(token)


def test_decode_hs256_rejects_wrong_issuer(monkeypatch):
    _patch_settings(monkeypatch)
    token = _make_token(iss="https://a-different-project.supabase.co/auth/v1")

    with pytest.raises(JWTError):
        auth_module._decode_hs256(token)


def test_decode_hs256_rejects_missing_issuer(monkeypatch):
    _patch_settings(monkeypatch)
    token = _make_token(omit=("iss",))

    with pytest.raises(JWTError):
        auth_module._decode_hs256(token)


def test_decode_hs256_rejects_missing_expiry(monkeypatch):
    _patch_settings(monkeypatch)
    token = _make_token(omit=("exp",))

    with pytest.raises(JWTError):
        auth_module._decode_hs256(token)
