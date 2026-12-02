"""
APScheduler setup for VenturePrep background cron jobs.
Uses AsyncIOScheduler (asyncio-native, no extra thread).
"""
import logging
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.cron import CronTrigger
from apscheduler.triggers.interval import IntervalTrigger

logger = logging.getLogger(__name__)

scheduler = AsyncIOScheduler(timezone="UTC")


def setup_scheduler() -> AsyncIOScheduler:
    """Register all cron jobs. Call once at startup."""
    from app.tasks.cron_investors import run_investors_cron
    from app.tasks.cron_prompts import run_prompts_cron
    from app.tasks.cron_articles import run_articles_cron
    from app.tasks.cron_deals import run_deals_cron
    from app.tasks.cron_investor_portfolios import run_investor_portfolio_cron
    from app.tasks.cron_regulatory_registries import run_regulatory_registry_cron
    from app.tasks.cron_subscription_billing import run_subscription_billing_cron
    from app.tasks.cron_canonical_discovery import run_canonical_discovery_cron
    from app.tasks.legacy_jobs import legacy_content_jobs_enabled

    content_jobs = legacy_content_jobs_enabled()

    # ── Investors: daily at 06:00 UTC ──────────────────────────────────────
    content_jobs and scheduler.add_job(
        run_investors_cron,
        CronTrigger(hour=6, minute=0),
        id="investors_daily",
        name="Investor DB Refresh",
        replace_existing=True,
        misfire_grace_time=3600,
    )

    # ── Prompts: every Monday at 07:00 UTC ─────────────────────────────────
    content_jobs and scheduler.add_job(
        run_prompts_cron,
        CronTrigger(day_of_week="mon", hour=7, minute=0),
        id="prompts_weekly",
        name="Prompts Refresh",
        replace_existing=True,
        misfire_grace_time=3600,
    )

    # ── Articles: every 48 hours at 08:00 UTC ──────────────────────────────
    content_jobs and scheduler.add_job(
        run_articles_cron,
        IntervalTrigger(hours=48),
        id="articles_48h",
        name="News & AI Hacks Refresh",
        replace_existing=True,
        misfire_grace_time=3600,
    )

    # ── Deals: daily at 09:00 UTC ───────────────────────────────────────────
    content_jobs and scheduler.add_job(
        run_deals_cron,
        CronTrigger(hour=9, minute=0),
        id="deals_daily",
        name="Deals Ingestion Refresh",
        replace_existing=True,
        misfire_grace_time=3600,
    )

    # ── Investor portfolios (Market Intel Layer A): weekly, Sunday 10:00 UTC ──
    # Portfolio pages change rarely — daily would just re-fetch unchanged pages.
    content_jobs and scheduler.add_job(
        run_investor_portfolio_cron,
        CronTrigger(day_of_week="sun", hour=10, minute=0),
        id="investor_portfolios_weekly",
        name="Market Intel: Investor Portfolio Refresh",
        replace_existing=True,
        misfire_grace_time=3600,
    )

    # ── Regulatory registries (Market Intel Layer C): weekly, Sunday 11:00 UTC ──
    # Licensing directories update on the regulator's own schedule (monthly at most) —
    # weekly is already more frequent than needed, kept in step with the portfolio cron.
    content_jobs and scheduler.add_job(
        run_regulatory_registry_cron,
        CronTrigger(day_of_week="sun", hour=11, minute=0),
        id="regulatory_registries_weekly",
        name="Market Intel: Regulatory Registry Refresh",
        replace_existing=True,
        misfire_grace_time=3600,
    )

    # ── Subscription billing (Market Intel V2 pricing): daily at 05:00 UTC ────
    scheduler.add_job(
        run_subscription_billing_cron,
        CronTrigger(hour=5, minute=0),
        id="subscription_billing_daily",
        name="Subscription Billing",
        replace_existing=True,
        misfire_grace_time=3600,
    )

    # ── Canonical Intelligence Network discovery: daily at 04:00 UTC ─────────
    # Runs before the investor enrichment jobs so fresh orgs are available to them.
    # Sources with longer cooldowns (e.g. weekly) self-throttle inside the cron.
    content_jobs and scheduler.add_job(
        run_canonical_discovery_cron,
        CronTrigger(hour=4, minute=0),
        id="canonical_discovery_daily",
        name="Canonical Intelligence Network: Discovery",
        replace_existing=True,
        misfire_grace_time=3600,
    )

    if not content_jobs:
        logger.info("[scheduler] Content jobs paused (ENABLE_LEGACY_CONTENT_JOBS is off); only subscription billing is scheduled.")
    logger.info(
        "[scheduler] Jobs registered: "
        "canonical_discovery(daily 04:00), subscription_billing(daily 05:00), "
        "investors(daily 06:00), prompts(Mon 07:00), articles(48h), deals+events(daily 09:00), "
        "investor_portfolios(Sun 10:00), regulatory_registries(Sun 11:00)"
    )
    return scheduler
