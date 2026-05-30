import base64
import time
from typing import Any

import httpx
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from jose import JWTError, jwt
from jose.jwk import construct
from app.config import settings
from app.database import get_db
from sqlalchemy.future import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.models.users import User, FounderProfile, AdvisorProfile

security = HTTPBearer()


_JWKS_CACHE: dict[str, Any] = {"keys": None, "fetched_at": 0.0}
_JWKS_CACHE_TTL_SECONDS = 3600


# ---------------------------------------------------------------------------
# JWKS fetcher (ES256 / RS256 public keys from Supabase)
# ---------------------------------------------------------------------------

async def _get_supabase_jwks() -> list[dict[str, Any]]:
    """Fetch and cache Supabase JWKS public keys."""
    now = time.time()
    cached = _JWKS_CACHE.get("keys")
    fetched_at = float(_JWKS_CACHE.get("fetched_at") or 0.0)
    if cached and (now - fetched_at) < _JWKS_CACHE_TTL_SECONDS:
        return cached

    anon_key = getattr(settings, "SUPABASE_ANON_KEY", "") or ""
    if not anon_key or anon_key == "placeholder":
        raise JWTError("SUPABASE_ANON_KEY not configured — cannot fetch JWKS")

    jwks_url = f"{settings.SUPABASE_URL.rstrip('/')}/auth/v1/.well-known/jwks.json"
    async with httpx.AsyncClient(timeout=10) as client:
        resp = await client.get(jwks_url, headers={"apikey": anon_key})
        resp.raise_for_status()
        data = resp.json()

    keys = data.get("keys", [])
    _JWKS_CACHE["keys"] = keys
    _JWKS_CACHE["fetched_at"] = now
    return keys


# ---------------------------------------------------------------------------
# Token verification helpers
# ---------------------------------------------------------------------------

_DECODE_OPTIONS = {
    "verify_aud": False,
    "verify_iss": False,
    "verify_iat": False,
    "verify_exp": True,
    "verify_nbf": False,
}


def _decode_hs256(token: str) -> dict:
    """Verify token with the Supabase JWT secret (HS256).

    python-jose enforces that the token's `alg` header is in the
    `algorithms` list you pass. For tokens that declare HS256 this
    works fine. For RS256/ES256 tokens jose will raise
    "The specified alg value is not allowed" before even touching the
    key — so never call this for asymmetric tokens.
    """
    secret = settings.SUPABASE_JWT_SECRET
    print(f"[_decode_hs256] secret length: {len(secret)} first 5 chars: {secret[:5]}", flush=True)
    return jwt.decode(token, secret, algorithms=["HS256"], options=_DECODE_OPTIONS)


async def _decode_jwks(token: str, alg: str, kid: str | None) -> dict:
    """Verify token against Supabase JWKS (ES256 / RS256)."""
    keys = await _get_supabase_jwks()
    if not kid:
        raise JWTError(f"Token missing 'kid' header for {alg} verification")
    jwk_key = next((k for k in keys if k.get("kid") == kid), None)
    if not jwk_key:
        raise JWTError(f"No JWK found for kid={kid}")
    jwk_obj = construct(jwk_key, algorithm=alg)
    pem = jwk_obj.public_key().to_pem()
    return jwt.decode(token, pem, algorithms=[alg], options=_DECODE_OPTIONS)


# ---------------------------------------------------------------------------
# Main dependency
# ---------------------------------------------------------------------------

async def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security),
    db: AsyncSession = Depends(get_db),
):
    token = credentials.credentials
    try:
        print(f"[AUTH START] Beginning auth validation for token starting with {token[:15]}...")
        # Always extract claims without verification first — we need email for
        # the admin bypass and as a fallback payload.
        unverified = jwt.get_unverified_claims(token)
        header = jwt.get_unverified_header(token) or {}
        token_alg = header.get("alg", "")
        token_kid = header.get("kid")

        user_email: str = unverified.get("email", "")

        payload: dict | None = None

        # ── Strategy A: HS256 (symmetric) ─────────────────────────────────
        if token_alg == "HS256":
            try:
                payload = _decode_hs256(token)
            except JWTError as exc:
                print(f"[AUTH ERROR HS256] token decoding failed: {exc}")
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail=f"Authentication Failure: {exc}",
                    headers={"WWW-Authenticate": "Bearer"},
                )

        # ── Strategy B: ES256 / RS256 (asymmetric via JWKS) ───────────────
        elif token_alg in ("ES256", "RS256"):
            try:
                payload = await _decode_jwks(token, token_alg, token_kid)
            except Exception as exc:
                print(f"[AUTH ERROR JWKS] alg={token_alg} kid={token_kid} error={exc}")
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail=f"Authentication Failure: {exc}",
                    headers={"WWW-Authenticate": "Bearer"},
                )

        # ── Strategy C: Unknown / future algorithm ─────────────────────────
        else:
            try:
                print(f"[AUTH ERROR] Unknown algorithm: {token_alg}")
                payload = _decode_hs256(token)
            except Exception as exc:
                print(f"[AUTH ERROR UNKNOWN] token decoding failed: {exc}")
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail=f"Authentication Failure: {exc}",
                    headers={"WWW-Authenticate": "Bearer"},
                )

        if not payload:
            print("[AUTH ERROR] Payload is None after decoding!")
            raise HTTPException(status_code=401, detail="Token payload could not be verified")

        print(f"[AUTH SUCCESS] Decoded payload successfully! Keys: {list(payload.keys())}")

        # ── Validate essential claims ──────────────────────────────────────
        user_id: str | None = payload.get("sub")
        if not user_id:
            print("[AUTH ERROR] Missing 'sub' claim in payload!")
            raise HTTPException(status_code=401, detail="Token missing 'sub' claim")

        email: str = payload.get("email", user_email)
        user_metadata: dict = payload.get("user_metadata", {})
        full_name: str = user_metadata.get("full_name", "User")

        # ── Sync user to our database ──────────────────────────────────────
        import uuid as py_uuid
        u_uuid = py_uuid.UUID(user_id) if isinstance(user_id, str) else user_id
        print(f"[AUTH] Sync check for user_id={u_uuid} (email={email})", flush=True)
        result = await db.execute(select(User).where(User.id == u_uuid))
        user_record = result.scalars().first()

        if not user_record:
            print(f"[AUTH] User {u_uuid} not found in local DB. Provisioning now...", flush=True)
            raw_role = str(user_metadata.get("role", "founder")).lower().strip().replace(" ", "_")
            if raw_role in ("admin", "super_admin"):
                provisioned_role = "admin"
            elif raw_role == "advisor":
                provisioned_role = "advisor"
            else:
                provisioned_role = "founder"

            try:
                new_user = User(id=u_uuid, email=email, role=provisioned_role)
                db.add(new_user)
                await db.flush()
                print(f"[AUTH] User record flushed. Role: {provisioned_role}", flush=True)
                
                await _provision_profile(db, new_user, full_name, user_metadata, provisioned_role)
                await db.commit()
            except Exception as e:
                print(f"[AUTH] Sync failed for {u_uuid}: {e}", flush=True)
                await db.rollback()
                raise HTTPException(status_code=500, detail=f"User sync failed: {str(e)}")

            authoritative_role = provisioned_role
        else:
            # HEAL: Ensure profile exists even if user record was previously created (e.g. failed sync)
            if user_record.role == "advisor":
                prof_res = await db.execute(select(AdvisorProfile).where(AdvisorProfile.user_id == u_uuid))
                if not prof_res.scalars().first():
                    await _provision_profile(db, user_record, full_name, user_metadata, "advisor")
                    await db.commit()
            elif user_record.role == "founder":
                prof_res = await db.execute(select(FounderProfile).where(FounderProfile.user_id == u_uuid))
                if not prof_res.scalars().first():
                    await _provision_profile(db, user_record, full_name, user_metadata, "founder")
                    await db.commit()

            authoritative_role = user_record.role

        return {
            "id": str(user_id),
            "role": authoritative_role,
            "email": email,
            "full_name": full_name,
        }

    except HTTPException:
        raise
    except JWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Authentication Failure: {exc}",
            headers={"WWW-Authenticate": "Bearer"},
        )
    except Exception as exc:
        try:
            await db.rollback()
        except:
            pass
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Authentication error: {exc}",
            headers={"WWW-Authenticate": "Bearer"},
        )


async def _provision_profile(db: AsyncSession, user: User, full_name: str, user_metadata: dict, role: str):
    """Helper to create Founder or Advisor profiles."""
    if role == "advisor":
        db.add(AdvisorProfile(
            user_id=user.id,
            full_name=full_name,
            bio=user_metadata.get("bio", ""),
            expertise=user_metadata.get("expertise_areas", []),
        ))
    else:
        # Defaults for founders
        profile_kwargs: dict = {"user_id": user.id, "full_name": full_name}
        optional_cols = {
            "startup_name":   user_metadata.get("startup_name", ""),
            "founder_type":   user_metadata.get("founder_type", "for_profit"),
            "sector":         user_metadata.get("sector", ""),
            "stage":          user_metadata.get("stage", ""),
            "country":        user_metadata.get("country", ""),
            "impact_mission": user_metadata.get("impact_mission", ""),
            "funding_target": user_metadata.get("funding_target", ""),
        }
        from sqlalchemy import inspect as sa_inspect
        mapper_cols = {c.key for c in sa_inspect(FounderProfile).mapper.column_attrs}
        for k, v in optional_cols.items():
            if k in mapper_cols:
                profile_kwargs[k] = v
        db.add(FounderProfile(**profile_kwargs))


async def require_admin(user: dict = Depends(get_current_user)):
    if user.get("role") != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admin privileges required")
    return user


async def optional_user(
    credentials: HTTPAuthorizationCredentials = Depends(HTTPBearer(auto_error=False)),
    db: AsyncSession = Depends(get_db),
):
    if not credentials:
        return None
    try:
        return await get_current_user(credentials, db)
    except HTTPException:
        return None


async def get_cohort_member(
    cohort_id: str,
    user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Retrieve the CohortMember record for the current user."""
    from app.models.accelerator import CohortMember
    import uuid as py_uuid

    try:
        c_uuid = py_uuid.UUID(cohort_id) if isinstance(cohort_id, str) else cohort_id
        u_uuid = py_uuid.UUID(user["id"]) if isinstance(user["id"], str) else user["id"]
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid UUID format")

    stmt = select(CohortMember).where(
        CohortMember.cohort_id == c_uuid,
        CohortMember.user_id == u_uuid
    )
    res = await db.execute(stmt)
    member = res.scalars().first()

    if not member:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access Denied: You are not a member of this cohort."
        )
    return {
        "id": str(member.id),
        "cohort_id": str(member.cohort_id),
        "user_id": str(member.user_id),
        "role": member.role,
        "credits_consumed": member.credits_consumed
    }


async def require_cohort_admin(member: dict = Depends(get_cohort_member)):
    """Require cohort role to be partner/admin."""
    if member["role"] not in ("partner", "admin"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access Denied: Partner/Admin privileges required for this cohort."
        )
    return member


async def require_cohort_mentor(member: dict = Depends(get_cohort_member)):
    """Require cohort role to be mentor/partner/admin."""
    if member["role"] not in ("mentor", "partner", "admin"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access Denied: Mentor/Partner privileges required for this cohort."
        )
    return member


async def assert_startup_visibility(
    founder_user_id: str,
    current_user: dict,
    sharing_type: str,  # e.g., "share_dna", "share_deck_reviews", "share_vault"
    db: AsyncSession
) -> bool:
    """Assert visibility permissions based on opt-in founder consent."""
    import uuid as py_uuid
    
    # 1. Owner always has full visibility
    if str(founder_user_id) == str(current_user["id"]):
        return True

    # 2. Program admin or mentor can view if consented
    try:
        founder_uuid = py_uuid.UUID(str(founder_user_id))
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid founder user UUID")

    # Fetch founder profile to check consent
    result = await db.execute(select(FounderProfile).where(FounderProfile.user_id == founder_uuid))
    profile = result.scalars().first()
    
    if not profile:
        raise HTTPException(status_code=404, detail="Founder profile not found")

    # Consent toggles inside vault_data["sharing"] dict
    sharing_settings = (profile.vault_data or {}).get("sharing", {})
    consented = sharing_settings.get(sharing_type, False)
    
    if not consented:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Access Denied: Startup founder has not consented to share {sharing_type}."
        )

    # Validate that current_user is in the same cohort as the founder
    from app.models.accelerator import CohortMember
    
    # Get all cohorts founder belongs to
    founder_cohorts_res = await db.execute(
        select(CohortMember.cohort_id).where(CohortMember.user_id == founder_uuid)
    )
    founder_cohort_ids = [c for c in founder_cohorts_res.scalars().all()]
    
    if not founder_cohort_ids:
        raise HTTPException(status_code=403, detail="Founder does not belong to any active cohort")

    # Check if current_user belongs to any of these cohorts as mentor/partner
    current_uuid = py_uuid.UUID(str(current_user["id"]))
    stmt = select(CohortMember).where(
        CohortMember.cohort_id.in_(founder_cohort_ids),
        CohortMember.user_id == current_uuid,
        CohortMember.role.in_(["mentor", "partner", "admin"])
    )
    res = await db.execute(stmt)
    is_authorized = res.scalars().first() is not None

    if not is_authorized:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access Denied: You do not have mentoring access to this startup."
        )
        
    return True
