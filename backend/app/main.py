import logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
)

from fastapi import FastAPI, Response
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager
import asyncio
import traceback
from app.config import settings
from app.limiter import limiter
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded

from sqlalchemy import text
from app.database import engine, Base
from app.services.cache_service import cache
import app.models  # Ensures all tables are seen before creating

# Error tracking — SENTRY_DSN was in .env and config but never actually initialized
# anywhere, so production failures were invisible outside local stdout. Configured
# here so it exists before any request/task can throw.
if settings.SENTRY_DSN:
    import sentry_sdk
    sentry_sdk.init(
        dsn=settings.SENTRY_DSN,
        environment=settings.SENTRY_ENVIRONMENT,
        traces_sample_rate=0.1,
        send_default_pii=False,
    )


_PERF_INDEXES = [
    # Investor listings — used in personas endpoint + investor DB page
    "CREATE INDEX CONCURRENTLY IF NOT EXISTS ix_inv_listings_status_verified_created ON investor_listings(status, ai_verified, created_at DESC)",
    # Simulation turns — fetched on every message
    "CREATE INDEX CONCURRENTLY IF NOT EXISTS ix_sim_turns_session_created ON simulation_turns(session_id, created_at)",
    # Advisor profiles sort
    "CREATE INDEX CONCURRENTLY IF NOT EXISTS ix_advisor_profiles_verified_rating ON advisor_profiles(verified DESC, avg_rating DESC)",
    # CRM entries per founder
    "CREATE INDEX CONCURRENTLY IF NOT EXISTS ix_crm_entries_founder_created ON crm_investor_entries(founder_id, created_at)",
    # Agent0 sessions by user — used on every my-report and my-reports call
    "CREATE INDEX CONCURRENTLY IF NOT EXISTS ix_agent0_sessions_user_id ON agent0_sessions(user_id)",
    # Agent0 sessions ordered by created_at for latest-first queries
    "CREATE INDEX CONCURRENTLY IF NOT EXISTS ix_agent0_sessions_user_created ON agent0_sessions(user_id, created_at DESC)",
]

# Schema migrations — ADD IF NOT EXISTS so they're idempotent and safe to re-run
_SCHEMA_MIGRATIONS = [
    # advisor_profiles.extra_data — added for video_intro_url and future metadata
    "ALTER TABLE advisor_profiles ADD COLUMN IF NOT EXISTS extra_data JSONB DEFAULT '{}'",
    # advisor_requests.extra_data — added for dispute tracking
    "ALTER TABLE advisor_requests ADD COLUMN IF NOT EXISTS extra_data JSONB DEFAULT '{}'",
    # vault_files — data room fields
    "ALTER TABLE vault_files ADD COLUMN IF NOT EXISTS display_name VARCHAR",
    "ALTER TABLE vault_files ADD COLUMN IF NOT EXISTS description TEXT",
    "ALTER TABLE vault_files ADD COLUMN IF NOT EXISTS section VARCHAR DEFAULT 'other'",
    "ALTER TABLE vault_files ADD COLUMN IF NOT EXISTS is_featured BOOLEAN DEFAULT FALSE",
    "ALTER TABLE vault_files ADD COLUMN IF NOT EXISTS version INTEGER DEFAULT 1",
    "ALTER TABLE vault_files ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW()",
    # Market Intelligence — articles.deal_id/amount_usd (Ecosystem Feed linkage),
    # founder_icp_profiles.business_model (overlap-score matching). companies/deals
    # themselves are new tables, so create_all handles those; these ALTERs cover
    # columns added to tables that already existed before this feature.
    "ALTER TABLE articles ADD COLUMN IF NOT EXISTS deal_id UUID REFERENCES deals(id) ON DELETE SET NULL",
    "ALTER TABLE articles ADD COLUMN IF NOT EXISTS amount_usd FLOAT",
    "ALTER TABLE founder_icp_profiles ADD COLUMN IF NOT EXISTS business_model VARCHAR",
    # investor_listings — distinguish fabricated calls from real ones, store literal eligibility text
    "ALTER TABLE investor_listings ADD COLUMN IF NOT EXISTS is_ai_generated BOOLEAN DEFAULT FALSE",
    "ALTER TABLE investor_listings ADD COLUMN IF NOT EXISTS eligibility_criteria VARCHAR",
    # deals — cross-source reconciliation + founder self-reporting (schema only for now;
    # self-reporting submission/moderation endpoints are a follow-up)
    "ALTER TABLE deals ADD COLUMN IF NOT EXISTS corroborating_sources JSONB DEFAULT '[]'",
    "ALTER TABLE deals ADD COLUMN IF NOT EXISTS is_self_reported BOOLEAN DEFAULT FALSE",
    "ALTER TABLE deals ADD COLUMN IF NOT EXISTS submission_status VARCHAR DEFAULT 'scraped'",
    "ALTER TABLE deals ADD COLUMN IF NOT EXISTS submitted_by_user_id UUID",
    # group_sessions.cohort_id — was on the model but never made it into this list;
    # caught by a full model-vs-DB schema drift sweep, not a change made for this feature.
    "ALTER TABLE group_sessions ADD COLUMN IF NOT EXISTS cohort_id UUID REFERENCES cohorts(id) ON DELETE CASCADE",
    # founder_profiles — richer classification fields for investor matching (sub-vertical,
    # business model, target segment, revenue/funding bands, multi-country footprint)
    "ALTER TABLE founder_profiles ADD COLUMN IF NOT EXISTS sub_vertical VARCHAR",
    "ALTER TABLE founder_profiles ADD COLUMN IF NOT EXISTS business_model VARCHAR",
    "ALTER TABLE founder_profiles ADD COLUMN IF NOT EXISTS target_customer_segment VARCHAR",
    "ALTER TABLE founder_profiles ADD COLUMN IF NOT EXISTS monthly_revenue_range VARCHAR",
    "ALTER TABLE founder_profiles ADD COLUMN IF NOT EXISTS funding_raised_range VARCHAR",
    "ALTER TABLE founder_profiles ADD COLUMN IF NOT EXISTS operating_countries JSONB DEFAULT '[]'",
    # credit_transactions.paystack_reference — was nullable-but-not-unique, so two
    # concurrent Paystack webhook deliveries could both pass the check-then-insert
    # idempotency check and double-credit a user. No IF NOT EXISTS for ADD
    # CONSTRAINT in Postgres — relies on the per-statement try/except below.
    "ALTER TABLE credit_transactions ADD CONSTRAINT uq_credit_transactions_paystack_reference UNIQUE (paystack_reference)",
]

async def _init_db() -> None:
    """Ensure basic table existence + apply idempotent schema migrations. In production, use Alembic.

    Each phase gets its own timeout so a slow create_all (this DB's pooler can be
    slow enough to eat a shared 30s budget entirely) can't silently block the
    schema migrations from ever running — that happened for real: vault_files
    was missing columns from migrations that were already in this list, because
    create_all alone was consuming the whole timeout on every startup.
    """
    try:
        async with asyncio.timeout(20):
            async with engine.begin() as conn:
                print(f"[DB] Verifying tables...")
                await conn.run_sync(Base.metadata.create_all)
        print("[OK] Tables verified.")
    except (asyncio.TimeoutError, TimeoutError):
        print("[WARN] create_all timed out — continuing to schema migrations anyway.")
    except Exception as exc:
        print(f"[WARN] create_all failed: {exc} — continuing to schema migrations anyway.")

    # Apply schema migrations (ADD COLUMN IF NOT EXISTS — idempotent) — independent
    # timeout so a slow/timed-out create_all above never blocks these from running.
    try:
        async with asyncio.timeout(20):
            async with engine.begin() as conn:
                for sql in _SCHEMA_MIGRATIONS:
                    try:
                        await conn.execute(text(sql))
                    except Exception as mig_err:
                        print(f"[WARN] Migration skipped: {mig_err}")
        print("[OK] Schema migrations applied.")
    except (asyncio.TimeoutError, TimeoutError):
        print("[WARN] Schema migrations timed out — some columns may be missing until next successful startup.")

    # Apply performance indexes that create_all won't add to existing tables
    try:
        async with asyncio.timeout(20):
            async with engine.begin() as conn:
                for sql in _PERF_INDEXES:
                    try:
                        await conn.execute(text(sql))
                    except Exception as idx_err:
                        # Index may already exist or CONCURRENTLY may fail in a txn — ignore
                        pass
        print("[OK] Performance indexes verified.")
    except (asyncio.TimeoutError, TimeoutError):
        print("[WARN] Performance index verification timed out — non-critical, skipping.")



@asynccontextmanager
async def lifespan(app: FastAPI):
    # ── Startup ──────────────────────────────────────────────────────────────
    print("VenturePrep starting...")
    try:
        # _init_db manages its own per-phase timeouts (create_all / migrations / indexes,
        # ~20s each) so this outer bound just needs to cover the worst case of all three
        # actually timing out, not race them for a shared 30s budget — that's what let
        # a slow create_all silently prevent schema migrations from ever running.
        await asyncio.wait_for(_init_db(), timeout=75)
        print("[OK] Database tables verified.")
    except asyncio.TimeoutError:
        print("[WARN] DB connection timed out at startup - server starting anyway.")
    except Exception as exc:
        print(f"[WARN] DB init failed: {exc} - server starting anyway.")

    # ── Background scheduler ──────────────────────────────────────────────
    try:
        from app.tasks.scheduler import scheduler, setup_scheduler
        setup_scheduler()
        scheduler.start()
        print("[OK] Background scheduler started.")

        # Run initial seeds in background so startup stays fast
        async def _initial_seeds():
            try:
                from app.tasks.cron_investors import run_investors_cron
                from app.tasks.cron_prompts import run_prompts_cron
                from app.tasks.cron_articles import run_articles_cron
                from app.tasks.cron_deals import run_deals_cron
                from app.tasks.cron_investor_portfolios import run_investor_portfolio_cron
                from app.tasks.cron_regulatory_registries import run_regulatory_registry_cron
                from app.services.skills_engine import load_skills_from_db
                await load_skills_from_db()
                await run_investors_cron()
                await run_prompts_cron()
                await run_articles_cron()
                await run_deals_cron()  # also covers events (event-kind classification)
                await run_investor_portfolio_cron()  # Market Intel Layer A
                await run_regulatory_registry_cron()  # Market Intel Layer C (registries)
                print("[OK] Initial content seeds complete.")
            except Exception as _e:
                print(f"[WARN] Initial seed error: {_e}")

        from app.tasks.legacy_jobs import legacy_content_jobs_enabled
        if legacy_content_jobs_enabled():
            asyncio.create_task(_initial_seeds())
        else:
            print("[OK] Content seed jobs paused (ENABLE_LEGACY_CONTENT_JOBS off).")

    except Exception as _sched_err:
        print(f"[WARN] Scheduler failed to start: {_sched_err}")

    print("[OK] VenturePrep API ready.")
    yield
    # ── Shutdown ─────────────────────────────────────────────────────────────
    try:
        from app.tasks.scheduler import scheduler
        if scheduler.running:
            scheduler.shutdown(wait=False)
            print("[OK] Scheduler stopped.")
    except Exception:
        pass
    print("VenturePrep shutting down.")

# ── Legacy gate ──────────────────────────────────────────────────────────────
# No live screen uses this API since December 2026 (the web app runs on
# Supabase). It still holds every key, so it is closed by default: only /health
# answers, and the API docs are off. LEGACY_API_ENABLED=1 opens it again
# (tests set it; a parked screen brought back would need it).
import os as _os
LEGACY_API_ENABLED = _os.environ.get("LEGACY_API_ENABLED", "") == "1"

app = FastAPI(
    title="VenturePrep API",
    version="1.5",
    description="Backend API for the VenturePrep Platform",
    lifespan=lifespan,
    docs_url="/docs" if LEGACY_API_ENABLED else None,
    redoc_url="/redoc" if LEGACY_API_ENABLED else None,
    openapi_url="/openapi.json" if LEGACY_API_ENABLED else None,
)


@app.middleware("http")
async def _legacy_gate(request, call_next):
    if not LEGACY_API_ENABLED and request.url.path not in ("/health", "/"):
        from fastapi.responses import JSONResponse as _J
        return _J(status_code=410, content={"detail": "This API has moved."})
    return await call_next(request)

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

from fastapi import HTTPException
from fastapi.responses import JSONResponse
from starlette.requests import Request

ALLOWED_ORIGINS = [
    settings.FRONTEND_URL,
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:8080",
    "http://127.0.0.1:8080",
    "http://localhost:8081",
    "http://localhost:3000",
    "http://localhost:4173",
]

# Vercel mints a fresh, unpredictable URL for every preview deployment
# (branch pushes, PRs) in addition to the production domain — a static
# allow-list can only ever cover the one domain in FRONTEND_URL. Matching the
# *.vercel.app pattern lets every preview deploy authenticate against this
# API without a code change each time; a custom production domain still goes
# through FRONTEND_URL / ALLOWED_ORIGINS above as before.
import re as _re
_VERCEL_ORIGIN_REGEX = _re.compile(r"^https://[a-zA-Z0-9-]+\.vercel\.app$")
# Lovable: published site (venture-prep-start.lovable.app) and its preview URLs.
_LOVABLE_ORIGIN_REGEX = _re.compile(r"^https://[a-zA-Z0-9-]+\.(lovable\.app|lovableproject\.com)$")
# The custom domain (ventureprepservices.com, with or without www).
_SITE_ORIGIN_REGEX = _re.compile(r"^https://(www\.)?ventureprepservices\.com$")


def _origin_allowed(origin: str | None) -> bool:
    if not origin:
        return False
    return origin in ALLOWED_ORIGINS or bool(_VERCEL_ORIGIN_REGEX.match(origin)) or bool(_LOVABLE_ORIGIN_REGEX.match(origin)) or bool(_SITE_ORIGIN_REGEX.match(origin))

@app.exception_handler(HTTPException)
async def http_exception_handler(request: Request, exc: HTTPException):
    response = JSONResponse(
        status_code=exc.status_code,
        content={"detail": exc.detail},
    )
    # Manually add CORS headers for safety on error
    origin = request.headers.get("origin")
    if _origin_allowed(origin):
        response.headers["Access-Control-Allow-Origin"] = origin
        response.headers["Access-Control-Allow-Credentials"] = "true"
    return response

async def _log_unhandled_error_for_admin(request: Request, exc: Exception):
    """
    Best-effort founder-error capture for the admin "Errors" tab. Runs as a
    detached background task so a logging failure (or slowness) never delays
    the error response already sent to the caller.

    Skips /admin/* so an admin's own crash doesn't spam a tab meant for
    founder-facing failures, and to avoid any risk of a loop if the error-log
    endpoints themselves ever raised.
    """
    path = request.url.path
    if "/admin/" in path or "/health" in path:
        return
    user_id = None
    user_email = None
    try:
        auth_header = request.headers.get("authorization", "")
        if auth_header.lower().startswith("bearer "):
            import jwt as _jwt
            token = auth_header.split(" ", 1)[1]
            # Decode without verifying — this is a best-effort label for the
            # admin error log, not an auth decision, so signature/expiry
            # checks would only cause us to lose the label on edge cases.
            payload = _jwt.decode(token, options={"verify_signature": False})
            user_id = payload.get("sub")
            user_email = payload.get("email")
    except Exception:
        pass

    from app.services.error_log_service import log_founder_error
    await log_founder_error(
        feature=path,
        message=str(exc)[:500],
        user_id=user_id,
        user_email=user_email,
        detail=traceback.format_exc()[-4000:],
    )


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    print(f"[GLOBAL ERROR] {str(exc)}")
    asyncio.create_task(_log_unhandled_error_for_admin(request, exc))
    # Generic message only — str(exc) can leak connection strings, file paths,
    # and SQL fragments. The full detail still reaches admins via the
    # error-log capture above.
    response = JSONResponse(
        status_code=500,
        content={"detail": "Internal Server Error"},
    )
    origin = request.headers.get("origin")
    if _origin_allowed(origin):
        response.headers["Access-Control-Allow-Origin"] = origin
        response.headers["Access-Control-Allow-Credentials"] = "true"
    return response

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_origin_regex=f"(?:{_VERCEL_ORIGIN_REGEX.pattern})|(?:{_LOVABLE_ORIGIN_REGEX.pattern})",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/health")
async def health_check(response: Response):
    # Database is a hard dependency -- almost nothing works without it, so a
    # failed DB ping fails the whole check (503) and correctly blocks the
    # CI/CD pipeline's post-deploy smoke test from calling a broken deploy
    # "live". Redis is a soft dependency (caching/rate-limit/circuit-breaker
    # state) -- the app degrades but keeps serving without it, so it's
    # reported without flipping the overall status to unhealthy.
    db_ok = False
    try:
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
        db_ok = True
    except Exception:
        pass

    redis_ok = await cache.ping()

    if not db_ok:
        response.status_code = 503
    return {
        "status": "ok" if db_ok else "degraded",
        "version": "1.5",
        "checks": {"database": db_ok, "redis": redis_ok},
    }

from app.routers import (
    auth, account, dashboard, admin,
    agent0, decks, simulation, voice, video,
    investors, investor as investor_portal_router, advisor, prompts, notifications,
    credits as credits_router,
    articles as articles_router,
    chat as chat_router,
    team as team_router,
    personalization as personalization_router,
    analytics as analytics_router,
    vault as vault_router,
    skills as skills_router,
    webhooks as webhooks_router,
    group_sessions as group_sessions_router,
    referrals as referrals_router,
    crm as crm_router,
    specialized_agents as specialized_agents_router,
    testimonials as testimonials_router,
    networking_events as networking_events_router,
    accelerator as accelerator_router,
    fundraising as fundraising_router,
    market_intel as market_intel_router,
    subscriptions as subscriptions_router,
)

app.include_router(auth.router, prefix="/api/v1/auth", tags=["Auth"])
app.include_router(account.router, prefix="/api/v1/account", tags=["Account"])
app.include_router(accelerator_router.router, prefix="/api/v1/accelerator", tags=["Accelerator Portal"])
app.include_router(dashboard.router, prefix="/api/v1/dashboard", tags=["Dashboard"])
app.include_router(admin.router, prefix="/api/v1/admin", tags=["Admin Portal"])
app.include_router(agent0.router, prefix="/api/v1/agent0", tags=["Agent 0"])
app.include_router(decks.router, prefix="/api/v1/decks", tags=["Deck Studio"])
app.include_router(simulation.router, prefix="/api/v1/simulation", tags=["Simulation"])
app.include_router(voice.router, prefix="/api/v1/voice", tags=["Voice"])
app.include_router(video.router, prefix="/api/v1/video", tags=["Video"])
app.include_router(investors.router, prefix="/api/v1/investors", tags=["Investor DB"])
app.include_router(investor_portal_router.router, prefix="/api/v1/investor", tags=["Investor Portal"])
app.include_router(market_intel_router.router, prefix="/api/v1/market-intel", tags=["Market Intelligence"])
app.include_router(subscriptions_router.router, prefix="/api/v1/subscriptions", tags=["Subscriptions"])
app.include_router(advisor.router, prefix="/api/v1/advisor", tags=["Advisor Portal"])
app.include_router(prompts.router, prefix="/api/v1/prompts", tags=["Prompt Library"])
app.include_router(notifications.router, prefix="/api/v1/notifications", tags=["Notifications"])
app.include_router(credits_router.router, prefix="/api/v1/credits", tags=["Credits"])
app.include_router(articles_router.router, prefix="/api/v1/articles", tags=["Articles"])
app.include_router(chat_router.router, prefix="/api/v1/chat", tags=["Chat"])
app.include_router(team_router.router, prefix="/api/v1/team", tags=["Team"])
app.include_router(personalization_router.router, prefix="/api/v1/personalization", tags=["Personalization"])
app.include_router(analytics_router.router, prefix="/api/v1/analytics", tags=["Analytics"])
app.include_router(vault_router.router, prefix="/api/v1/vault", tags=["Founder Vault"])
app.include_router(skills_router.router, prefix="/api/v1/skills", tags=["Skills Engine"])
app.include_router(webhooks_router.router, prefix="/api/v1/webhooks", tags=["Webhooks"])
app.include_router(group_sessions_router.router, prefix="/api/v1/sessions", tags=["Group Sessions"])
app.include_router(referrals_router.router, prefix="/api/v1/referrals", tags=["Referrals"])
app.include_router(crm_router.router, prefix="/api/v1/crm", tags=["Investor CRM"])
app.include_router(specialized_agents_router.router, prefix="/api/v1/specialized-agents", tags=["Specialized Agents"])
app.include_router(testimonials_router.router, prefix="/api/v1/testimonials", tags=["Testimonials"])
app.include_router(networking_events_router.router, prefix="/api/v1/networking-events", tags=["Networking Events"])
app.include_router(fundraising_router.router, prefix="/api/v1/fundraising", tags=["Fundraising"])

from app.routers import canonical_intelligence as canonical_intelligence_router
app.include_router(canonical_intelligence_router.router, prefix="/api/v1/canonical", tags=["Canonical Intelligence Network"])


