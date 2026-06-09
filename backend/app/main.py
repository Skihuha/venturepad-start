from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager
import asyncio
from app.config import settings
from app.limiter import limiter
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded

from sqlalchemy import text
from app.database import engine, Base
import app.models  # Ensures all tables are seen before creating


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
]

async def _init_db() -> None:
    """Attempts to ensure basic table existence. In production, use Alembic."""
    async with engine.begin() as conn:
        print(f"[DB] Verifying tables...")
        await conn.run_sync(Base.metadata.create_all)

    # Apply schema migrations (ADD COLUMN IF NOT EXISTS — idempotent)
    async with engine.begin() as conn:
        for sql in _SCHEMA_MIGRATIONS:
            try:
                await conn.execute(text(sql))
            except Exception as mig_err:
                print(f"[WARN] Migration skipped: {mig_err}")
    print("[OK] Schema migrations applied.")

    # Apply performance indexes that create_all won't add to existing tables
    async with engine.begin() as conn:
        for sql in _PERF_INDEXES:
            try:
                await conn.execute(text(sql))
            except Exception as idx_err:
                # Index may already exist or CONCURRENTLY may fail in a txn — ignore
                pass
    print("[OK] Performance indexes verified.")



@asynccontextmanager
async def lifespan(app: FastAPI):
    # ── Startup ──────────────────────────────────────────────────────────────
    print(f"VenturePrep starting - JWT secret prefix: {settings.SUPABASE_JWT_SECRET[:5]}...")
    try:
        await asyncio.wait_for(_init_db(), timeout=30)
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
        print("[OK] Background scheduler started (investors/daily, prompts/weekly, articles/48h).")

        # Run initial seeds in background so startup stays fast
        async def _initial_seeds():
            try:
                from app.tasks.cron_investors import run_investors_cron
                from app.tasks.cron_prompts import run_prompts_cron
                from app.tasks.cron_articles import run_articles_cron
                from app.services.skills_engine import load_skills_from_db
                await load_skills_from_db()
                await run_investors_cron()
                await run_prompts_cron()
                await run_articles_cron()
                print("[OK] Initial content seeds complete.")
            except Exception as _e:
                print(f"[WARN] Initial seed error: {_e}")

        asyncio.create_task(_initial_seeds())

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

app = FastAPI(
    title="VenturePrep API",
    version="1.5",
    description="Backend API for the VenturePrep Platform",
    lifespan=lifespan
)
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

@app.exception_handler(HTTPException)
async def http_exception_handler(request: Request, exc: HTTPException):
    response = JSONResponse(
        status_code=exc.status_code,
        content={"detail": exc.detail},
    )
    # Manually add CORS headers for safety on error
    origin = request.headers.get("origin")
    if origin and origin in ALLOWED_ORIGINS:
        response.headers["Access-Control-Allow-Origin"] = origin
        response.headers["Access-Control-Allow-Credentials"] = "true"
    return response

@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    print(f"[GLOBAL ERROR] {str(exc)}")
    response = JSONResponse(
        status_code=500,
        content={"detail": f"Internal Server Error: {str(exc)}"},
    )
    origin = request.headers.get("origin")
    if origin and origin in ALLOWED_ORIGINS:
        response.headers["Access-Control-Allow-Origin"] = origin
        response.headers["Access-Control-Allow-Credentials"] = "true"
    return response

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/health")
async def health_check():
    return {"status": "ok", "version": "1.5"}

from app.routers import (
    auth, account, dashboard, admin,
    agent0, decks, simulation, voice, video,
    investors, advisor, prompts, notifications,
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

