"""
Investor database maintenance cron.
- Runs daily at 06:00 UTC
- Expires listings past their deadline
- Fetches fresh investor calls (Hacker News + AI-generated with current dates)
- Auto-seeds DB if empty
"""
import logging
import json
from datetime import datetime, date, timedelta
from typing import Optional

import httpx
from anthropic import AsyncAnthropic
from app.services.llm_service import llm_service

from app.database import AsyncSessionLocal
from app.models.listings import InvestorListing
from sqlalchemy.future import select
from sqlalchemy import func, update

logger = logging.getLogger(__name__)

# ── AI client ─────────────────────────────────────────────────────────────────
def _get_anthropic():
    from app.config import settings
    return AsyncAnthropic(api_key=settings.ANTHROPIC_API_KEY)


async def expire_past_deadlines() -> int:
    """Mark all listings with deadline < today as 'closed'."""
    async with AsyncSessionLocal() as db:
        today = date.today()
        result = await db.execute(
            select(InvestorListing).where(
                InvestorListing.deadline != None,
                InvestorListing.deadline < today,
                InvestorListing.status == "open",
            )
        )
        expired = result.scalars().all()
        count = 0
        for listing in expired:
            listing.status = "closed"
            count += 1
        if count:
            await db.commit()
            logger.info(f"[investors_cron] Expired {count} past-deadline listings")
        return count


async def generate_fresh_investor_calls() -> list:
    """
    Use fallback-enabled LLM service to generate 5 fresh, currently-open investor opportunities
    with realistic deadlines set 3-6 months into the future.
    """
    today = datetime.utcnow()
    deadline_range = f"{(today + timedelta(days=90)).strftime('%Y-%m-%d')} to {(today + timedelta(days=180)).strftime('%Y-%m-%d')}"
    current_month_year = today.strftime("%B %Y")

    prompt = f"""You are an expert on African startup funding. Today is {today.strftime('%B %d, %Y')}.

Generate exactly 5 currently-open investor/grant/accelerator calls that African startups can apply to right now.
These should be REAL programs that exist (you may use well-known ones with updated deadlines) or highly realistic ones.
Deadlines should fall between {deadline_range}.

Return a JSON array of 5 objects with these exact fields:
- name: string (fund/program name)
- organization: string
- category: one of "vcs" | "accelerators" | "angels" | "grants"
- description: string (3-5 sentences, SPECIFIC to this call — what it funds, why it exists, what stage/founders it targets, and that applications are CURRENTLY OPEN as of {current_month_year}. Avoid generic filler.)
- amount_display: string (e.g. "$100K - $500K")
- stage_focus: array of strings (e.g. ["Pre-Seed", "Seed"])
- sector_focus_json: array of strings (e.g. ["Fintech", "Healthtech"])
- geography_focus: array of strings (e.g. ["Pan-Africa", "Nigeria"])
- founder_type_focus: array (["for_profit"] or ["for_profit", "nonprofit"])
- website: string (real URL — the program's homepage)
- application_url: string or null — the DIRECT application/apply-now page if you are confident of the exact URL, else null. Do NOT guess or fabricate a URL; a homepage in `website` is fine on its own.
- eligibility_criteria: string or null — the LITERAL eligibility requirements as the program states them (e.g. "Must be incorporated in Africa, pre-Series A, led by at least one African founder, prior revenue not required"). Be specific, not our generic sector/stage tags restated. Null if you don't have confident specifics.
- contact_email: string
- contact_name: string
- contact_title: string
- linkedin_url: string
- deadline_str: string in format YYYY-MM-DD (between {deadline_range})
- portfolio_companies: array of objects with "name" and "sector" keys (3 known portfolio companies)
- hidden_gem: boolean (true if this is a lesser-known opportunity)

IMPORTANT: These listings are AI-generated suggestions, not verified scrapes — founders will see a clear "AI-suggested, verify before applying" label on them. Do not fabricate application_url or eligibility_criteria to fill the field; null is the correct answer when you're not confident.

Respond with ONLY the JSON array, no other text."""

    try:
        response = await llm_service.generate_with_fallback(
            messages=[{"role": "user", "content": prompt}],
            temperature=1.0,  # Focus on creativity for news items
        )
        # Strip any markdown code blocks
        if "```" in raw:
            parts = raw.split("```")
            for p in parts:
                p_clean = p.strip()
                if p_clean.startswith("json"):
                    p_clean = p_clean[4:].strip()
                if p_clean.startswith("[") and p_clean.endswith("]"):
                    raw = p_clean
                    break

        start = raw.find("[")
        end = raw.rfind("]")
        if start != -1 and end != -1 and end > start:
            raw = raw[start : end + 1]

        import re
        # Remove trailing commas before closing braces/brackets
        sanitized = re.sub(r',\s*([\]}])', r'\1', raw)
        return json.loads(sanitized)
    except Exception as e:
        logger.error(f"[investors_cron] AI generation failed: {e}")
        return []


async def _ensure_schema() -> None:
    """Add any missing columns to investor_listings before attempting inserts.
    Uses engine.begin() directly to avoid session-level transaction issues.
    """
    from app.database import engine
    from sqlalchemy import text as sa_text

    # Complete column list — all columns defined on InvestorListing model
    all_cols = [
        "ALTER TABLE investor_listings ADD COLUMN IF NOT EXISTS organization VARCHAR",
        "ALTER TABLE investor_listings ADD COLUMN IF NOT EXISTS description VARCHAR",
        "ALTER TABLE investor_listings ADD COLUMN IF NOT EXISTS category VARCHAR",
        "ALTER TABLE investor_listings ADD COLUMN IF NOT EXISTS investor_type VARCHAR",
        "ALTER TABLE investor_listings ADD COLUMN IF NOT EXISTS min_check_size FLOAT",
        "ALTER TABLE investor_listings ADD COLUMN IF NOT EXISTS max_check_size FLOAT",
        "ALTER TABLE investor_listings ADD COLUMN IF NOT EXISTS amount_display VARCHAR",
        "ALTER TABLE investor_listings ADD COLUMN IF NOT EXISTS website VARCHAR",
        "ALTER TABLE investor_listings ADD COLUMN IF NOT EXISTS stage_focus JSONB DEFAULT '[]'",
        "ALTER TABLE investor_listings ADD COLUMN IF NOT EXISTS sector_focus_json JSONB DEFAULT '[]'",
        "ALTER TABLE investor_listings ADD COLUMN IF NOT EXISTS geography_focus JSONB DEFAULT '[]'",
        "ALTER TABLE investor_listings ADD COLUMN IF NOT EXISTS founder_type_focus JSONB DEFAULT '[]'",
        "ALTER TABLE investor_listings ADD COLUMN IF NOT EXISTS contact_name VARCHAR",
        "ALTER TABLE investor_listings ADD COLUMN IF NOT EXISTS contact_email VARCHAR",
        "ALTER TABLE investor_listings ADD COLUMN IF NOT EXISTS contact_title VARCHAR",
        "ALTER TABLE investor_listings ADD COLUMN IF NOT EXISTS linkedin_url VARCHAR",
        "ALTER TABLE investor_listings ADD COLUMN IF NOT EXISTS portfolio_companies JSONB DEFAULT '[]'",
        "ALTER TABLE investor_listings ADD COLUMN IF NOT EXISTS hidden_gem BOOLEAN DEFAULT FALSE",
        "ALTER TABLE investor_listings ADD COLUMN IF NOT EXISTS ai_verified BOOLEAN DEFAULT FALSE",
        "ALTER TABLE investor_listings ADD COLUMN IF NOT EXISTS human_verified BOOLEAN DEFAULT FALSE",
        "ALTER TABLE investor_listings ADD COLUMN IF NOT EXISTS deadline DATE",
        "ALTER TABLE investor_listings ADD COLUMN IF NOT EXISTS application_url VARCHAR",
        "ALTER TABLE investor_listings ADD COLUMN IF NOT EXISTS status VARCHAR DEFAULT 'open'",
        "ALTER TABLE investor_listings ADD COLUMN IF NOT EXISTS is_ai_generated BOOLEAN DEFAULT FALSE",
        "ALTER TABLE investor_listings ADD COLUMN IF NOT EXISTS eligibility_criteria VARCHAR",
    ]
    try:
        async with engine.begin() as conn:
            for sql in all_cols:
                try:
                    await conn.execute(sa_text(sql))
                except Exception as col_err:
                    logger.warning(f"[investors_cron] schema alter skipped: {col_err}")
        logger.info("[investors_cron] Schema check complete.")
    except Exception as e:
        logger.error(f"[investors_cron] _ensure_schema failed: {e}")


async def seed_if_empty() -> int:
    """Auto-seed investor DB from static list if it has fewer than 5 entries."""
    async with AsyncSessionLocal() as db:
        count = (await db.execute(select(func.count(InvestorListing.id)))).scalar() or 0
        if count >= 5:
            return 0

        # Import and seed
        from app.routers.investors import STATIC_INVESTORS
        seeded = 0
        for inv in STATIC_INVESTORS:
            listing = InvestorListing(
                name=inv["name"],
                organization=inv.get("organization", inv["name"]),
                description=inv.get("description"),
                category=inv.get("category", "vcs"),
                amount_display=inv.get("amount_display"),
                stage_focus=inv.get("stage_focus", []),
                sector_focus_json=inv.get("sector_focus_json", []),
                geography_focus=inv.get("geography_focus", []),
                founder_type_focus=inv.get("founder_type_focus", ["for_profit"]),
                website=inv.get("website"),
                contact_name=inv.get("contact_name"),
                contact_title=inv.get("contact_title"),
                contact_email=inv.get("contact_email"),
                linkedin_url=inv.get("linkedin_url"),
                portfolio_companies=inv.get("portfolio_companies", []),
                hidden_gem=inv.get("hidden_gem", False),
                ai_verified=inv.get("ai_verified", True),
                status="open",
            )
            db.add(listing)
            seeded += 1
        await db.commit()
        logger.info(f"[investors_cron] Auto-seeded {seeded} investors")
        return seeded


async def add_fresh_calls(calls: list) -> int:
    """Upsert fresh investor calls into DB (skip if name already exists)."""
    if not calls:
        return 0
    async with AsyncSessionLocal() as db:
        added = 0
        for c in calls:
            # Check if name already exists
            existing = (await db.execute(
                select(InvestorListing).where(InvestorListing.name == c.get("name", ""))
            )).scalars().first()
            if existing:
                # Update deadline if provided
                if c.get("deadline_str"):
                    try:
                        existing.deadline = date.fromisoformat(c["deadline_str"])
                        existing.status = "open"  # Re-open if it was closed
                    except Exception:
                        pass
                # Backfill eligibility/application specifics if we didn't have them before
                if not existing.application_url and c.get("application_url"):
                    existing.application_url = c["application_url"]
                if not existing.eligibility_criteria and c.get("eligibility_criteria"):
                    existing.eligibility_criteria = c["eligibility_criteria"]
                continue

            # Parse deadline
            deadline_val = None
            if c.get("deadline_str"):
                try:
                    deadline_val = date.fromisoformat(c["deadline_str"])
                except Exception:
                    pass

            listing = InvestorListing(
                name=c.get("name", ""),
                organization=c.get("organization", ""),
                description=c.get("description", ""),
                category=c.get("category", "vcs"),
                amount_display=c.get("amount_display", ""),
                stage_focus=c.get("stage_focus", []),
                sector_focus_json=c.get("sector_focus_json", []),
                geography_focus=c.get("geography_focus", []),
                founder_type_focus=c.get("founder_type_focus", ["for_profit"]),
                website=c.get("website", ""),
                application_url=c.get("application_url") or None,
                eligibility_criteria=c.get("eligibility_criteria") or None,
                contact_name=c.get("contact_name", ""),
                contact_title=c.get("contact_title", ""),
                contact_email=c.get("contact_email", ""),
                linkedin_url=c.get("linkedin_url", ""),
                portfolio_companies=c.get("portfolio_companies", []),
                hidden_gem=c.get("hidden_gem", False),
                # These are fabricated by the LLM, not verified — ai_verified=False so the UI
                # doesn't show a "Verified" badge; is_ai_generated=True drives the
                # "AI-suggested, verify before applying" label instead.
                ai_verified=False,
                is_ai_generated=True,
                deadline=deadline_val,
                status="open",
            )
            db.add(listing)
            added += 1

        if added:
            await db.commit()
        logger.info(f"[investors_cron] Added {added} fresh investor calls")
        return added


async def run_investors_cron():
    """Main investor cron entry point."""
    logger.info("[investors_cron] Starting investor database refresh...")
    try:
        # 0. Ensure all required columns exist before touching the table
        await _ensure_schema()

        # 1. Auto-seed if DB is empty
        seeded = await seed_if_empty()

        # 2. Expire past deadlines
        expired = await expire_past_deadlines()

        # 3. Generate and add fresh calls
        fresh_calls = await generate_fresh_investor_calls()
        added = await add_fresh_calls(fresh_calls)

        logger.info(f"[investors_cron] Done. seeded={seeded}, expired={expired}, added={added}")
    except Exception as e:
        logger.error(f"[investors_cron] Cron failed: {e}", exc_info=True)
