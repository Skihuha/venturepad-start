"""
Prompts library cron.
- Runs every Monday at 07:00 UTC
- Generates fresh prompts per category using Claude AI
- Deactivates unused stale prompts (> 60 days, zero usage)
- Auto-seeds on first startup if DB is empty
"""
import logging
import json
import random
from datetime import datetime, timedelta

from anthropic import AsyncAnthropic
from app.services.llm_service import llm_service

from app.database import AsyncSessionLocal
from app.models.prompts import Prompt
from app.models.reference import PromptCategory
from sqlalchemy.future import select
from sqlalchemy import func

logger = logging.getLogger(__name__)

PROMPT_CATEGORIES = [
    {"name": "Fundraising",        "color_code": "#FF5733"},
    {"name": "Pitch Deck",         "color_code": "#8D33FF"},
    {"name": "Market Research",    "color_code": "#33C1FF"},
    {"name": "Financial Modeling", "color_code": "#33FF8D"},
    {"name": "Investor Outreach",  "color_code": "#FF8D33"},
    {"name": "Team Building",      "color_code": "#FF33C1"},
    {"name": "GTM Strategy",       "color_code": "#33FFF5"},
    {"name": "Due Diligence Prep", "color_code": "#F5FF33"},
    {"name": "AI & Product",       "color_code": "#5733FF"},
]

BASE_PROMPTS = [
    {"title": "VC Cold Email Sequence",          "category": "Investor Outreach",  "prompt_text": "Act as an expert fundraiser. Write a 3-part cold email sequence targeting [TARGET_INVESTOR_TYPE] investors. My startup is [STARTUP_DESCRIPTION] and we are raising [ROUND_SIZE]. Make it concise, compelling, and personalised.",                                                     "description": "Write compelling investor cold emails"},
    {"title": "Market Sizing (TAM/SAM/SOM)",     "category": "Market Research",    "prompt_text": "Using the TAM/SAM/SOM framework, calculate the market size for [PRODUCT_TYPE] operating in [REGION]. Provide a bottom-up calculation logic with data sources. Current year is 2025.",                                                                                               "description": "Calculate your market size with precision"},
    {"title": "Pitch Deck Narrative Arc",        "category": "Pitch Deck",         "prompt_text": "Build the narrative arc for my pitch deck. Company: [COMPANY_NAME], solving [PROBLEM] for [TARGET_CUSTOMER]. Create a 10-slide story flow that will resonate with [INVESTOR_TYPE] investors. Include the emotional hook and data proof points for each slide.",                      "description": "Build a compelling 10-slide pitch story"},
    {"title": "Financial Model Assumptions",     "category": "Financial Modeling", "prompt_text": "I'm building a 3-year financial model for a [BUSINESS_MODEL] startup in [SECTOR]. List the 15 most critical assumptions I need to validate, and suggest benchmarks from comparable African startups.",                                                                                "description": "Identify the right financial assumptions"},
    {"title": "Due Diligence Checklist",         "category": "Due Diligence Prep", "prompt_text": "Create a comprehensive due diligence checklist for a [STAGE] startup raising from [INVESTOR_TYPE]. Include documentation, legal, financial, and technical sections. Flag items that African founders often overlook.",                                                                "description": "Never get caught off-guard in due diligence"},
    {"title": "Co-founder Equity Framework",     "category": "Team Building",      "prompt_text": "Generate a framework for [NUMBER] co-founders to discuss and decide equity splits. Address vesting schedules (4-year/1-year cliff), IP assignment, and what happens if someone leaves early. Include conversation starters.",                                                         "description": "Have the equity conversation the right way"},
    {"title": "GTM Strategy Canvas",             "category": "GTM Strategy",       "prompt_text": "Design a go-to-market strategy for [PRODUCT] targeting [TARGET_CUSTOMER] in [GEOGRAPHY]. Include acquisition channels, pricing strategy, and the first 90-day launch plan. Focus on lean, high-ROI tactics.",                                                                       "description": "Build your first 90-day launch plan"},
    {"title": "AI Product Roadmap",              "category": "AI & Product",       "prompt_text": "I'm building an AI-powered [PRODUCT_TYPE] for [USE_CASE]. Create a 6-month product roadmap that balances AI capability development with user adoption. Include key metrics to track for each phase.",                                                                                 "description": "Roadmap an AI product from 0 to traction"},
    {"title": "90-Day Fundraising Strategy",     "category": "Fundraising",        "prompt_text": "I'm a [FOUNDER_TYPE] founder in [SECTOR] at [STAGE] raising [AMOUNT]. Design a 90-day fundraising strategy including: which investors to target first, how to build momentum, and how to handle rejection. Include Africa-specific advice.",                                          "description": "90-day fundraising roadmap for African founders"},
    {"title": "Investor Q&A Prep",               "category": "Pitch Deck",         "prompt_text": "Generate the 20 hardest questions a [INVESTOR_TYPE] investor would ask a [STAGE] startup in [SECTOR]. For each, provide a framework for answering it well. Focus on questions about unit economics, competition, and market timing.",                                                 "description": "Prepare for the toughest investor questions"},
    {"title": "Unit Economics Model",            "category": "Financial Modeling", "prompt_text": "Help me build the unit economics model for a [BUSINESS_MODEL] with [PRICING_MODEL] pricing. Calculate CAC, LTV, payback period, and contribution margin. Show what good looks like for [INVESTOR_TYPE] investors.",                                                                  "description": "Build investor-grade unit economics"},
    {"title": "Cold LinkedIn Outreach",          "category": "Investor Outreach",  "prompt_text": "Write a LinkedIn connection request and follow-up message sequence for reaching out to [INVESTOR_NAME_OR_TYPE] about [STARTUP_DESCRIPTION]. Keep the first message under 300 characters. Make it feel warm and research-based, not spammy.",                                           "description": "LinkedIn outreach that gets replies"},
]


def _get_anthropic():
    from app.config import settings
    return AsyncAnthropic(api_key=settings.ANTHROPIC_API_KEY)


async def ensure_categories_exist():
    """Seed prompt categories if they don't exist."""
    async with AsyncSessionLocal() as db:
        for cat in PROMPT_CATEGORIES:
            existing = (await db.execute(
                select(PromptCategory).where(PromptCategory.name == cat["name"])
            )).scalars().first()
            if not existing:
                db.add(PromptCategory(name=cat["name"], color_code=cat["color_code"]))
        await db.commit()


async def seed_prompts_if_empty() -> int:
    """Seed with curated base prompts if DB is empty."""
    async with AsyncSessionLocal() as db:
        count = (await db.execute(select(func.count(Prompt.id)))).scalar() or 0
        if count > 0:
            return 0

        added = 0
        for bp in BASE_PROMPTS:
            cat = (await db.execute(
                select(PromptCategory).where(PromptCategory.name == bp["category"])
            )).scalars().first()
            if not cat:
                cat = PromptCategory(
                    name=bp["category"],
                    color_code=next((c["color_code"] for c in PROMPT_CATEGORIES if c["name"] == bp["category"]), "#888888"),
                )
                db.add(cat)
                await db.flush()

            db.add(Prompt(
                title=bp["title"],
                prompt_text=bp["prompt_text"],
                description=bp.get("description", ""),
                source="curated",
                category_id=cat.id,
                status="active",
                usage_count=0,
            ))
            added += 1

        await db.commit()
        logger.info(f"[prompts_cron] Seeded {added} base prompts")
        return added


async def generate_prompts_for_category(category_name: str, count: int = 3) -> list:
    """Use fallback-enabled LLM service to generate fresh high-quality prompts for a given category."""
    today = datetime.utcnow().strftime("%B %Y")

    prompt = f"""You are an expert AI prompt engineer for African startup founders.
Generate {count} unique, highly practical prompts for the "{category_name}" category.
These should be immediately useful for startup founders preparing for fundraising, as of {today}.

Return a JSON array of {count} objects:
- title: string (concise, action-oriented, max 8 words)
- prompt_text: string (the actual prompt, 2-4 sentences, with [VARIABLE] placeholders in caps)
- description: string (one sentence — what it does)

Make prompts specific, actionable, and Africa/emerging markets aware where relevant.
Respond with ONLY the JSON array, no other text."""

    try:
        response = await llm_service.generate_with_fallback(
            messages=[{"role": "user", "content": prompt}],
            temperature=1.0,
        )
        raw = response.strip()
        if raw.startswith("```"):
            raw = raw.split("```")[1]
            if raw.startswith("json"):
                raw = raw[4:]
        return json.loads(raw)
    except Exception as e:
        logger.error(f"[prompts_cron] Generation failed for {category_name}: {e}")
        return []


async def archive_stale_prompts() -> int:
    """Archive AI-generated prompts with zero usage that are over 60 days old."""
    async with AsyncSessionLocal() as db:
        cutoff = datetime.utcnow() - timedelta(days=60)
        stale = (await db.execute(
            select(Prompt).where(
                Prompt.source == "ai_generated",
                Prompt.usage_count == 0,
                Prompt.created_at < cutoff,
            )
        )).scalars().all()
        for p in stale:
            p.status = "archived"
        if stale:
            await db.commit()
            logger.info(f"[prompts_cron] Archived {len(stale)} stale AI prompts")
        return len(stale)


async def add_fresh_ai_prompts() -> int:
    """Generate and add fresh AI prompts for 3 random categories."""
    cats_to_refresh = random.sample(PROMPT_CATEGORIES, min(3, len(PROMPT_CATEGORIES)))
    total_added = 0

    async with AsyncSessionLocal() as db:
        for cat_info in cats_to_refresh:
            new_prompts = await generate_prompts_for_category(cat_info["name"], count=3)

            cat = (await db.execute(
                select(PromptCategory).where(PromptCategory.name == cat_info["name"])
            )).scalars().first()
            if not cat:
                continue

            for np in new_prompts:
                title = np.get("title", "").strip()
                if not title:
                    continue
                # Skip duplicates
                existing = (await db.execute(
                    select(Prompt).where(Prompt.title == title)
                )).scalars().first()
                if existing:
                    continue
                db.add(Prompt(
                    title=title,
                    prompt_text=np.get("prompt_text", ""),
                    description=np.get("description", ""),
                    source="ai_generated",
                    category_id=cat.id,
                    status="active",
                    usage_count=0,
                ))
                total_added += 1

        if total_added:
            await db.commit()

    logger.info(f"[prompts_cron] Added {total_added} AI-generated prompts")
    return total_added


async def run_prompts_cron():
    """Main prompts cron entry point."""
    logger.info("[prompts_cron] Starting prompts refresh...")
    try:
        await ensure_categories_exist()
        seeded = await seed_prompts_if_empty()
        archived = await archive_stale_prompts()
        added = await add_fresh_ai_prompts()
        logger.info(f"[prompts_cron] Done. seeded={seeded}, archived={archived}, added={added}")
    except Exception as e:
        logger.error(f"[prompts_cron] Cron failed: {e}", exc_info=True)
