"""Switch for the Python content jobs (investors, prompts, articles, deals,
portfolios, registries, canonical discovery).

They were written for the old database layout. On the current Supabase project
(VentureprepStart) several of those tables have a new layout (articles,
investor_listings, companies, deals), so the jobs stay OFF unless
ENABLE_LEGACY_CONTENT_JOBS=true. Their replacements run as Supabase Edge
Functions + pg_cron (see supabase/functions/opportunities-verify).
"""
import os


def legacy_content_jobs_enabled() -> bool:
    return os.getenv("ENABLE_LEGACY_CONTENT_JOBS", "").strip().lower() in ("1", "true", "yes", "on")
