"""
VenturePrep — Prompt Filter
Removes irrelevant prompts based on founder context.
All filtering is purely deterministic — no LLM required.
"""
from __future__ import annotations
from app.services.prompt_engine import FounderContext, PROMPT_LIBRARY

# Stage ordering for "at least X stage" logic
STAGE_ORDER = {"idea": 0, "pre_seed": 1, "seed": 2, "series_a": 3}

# Prompts blocked entirely at specific stages (too advanced or too basic)
STAGE_BLOCKS: dict[str, list[str]] = {
    "idea": [
        "Operations & Scaling",
        "Metrics & Analytics",   # until they have product
    ],
    "pre_seed": [
        # nothing fully blocked at pre_seed — filter by signal_value instead
    ],
    "seed": [
        # block ultra-basic ideation prompts
    ],
    "series_a": [
        "Problem Clarity",       # solved already
    ],
}

# Extra blocks for non-profit (revenue-centric prompts don't apply)
NONPROFIT_BLOCKED_CATEGORIES = {
    "Revenue Model",       # replaced by rev_02 (impact model)
}

# Marketplace-only prompts
MARKETPLACE_ONLY_IDS = {"ra_03", "gtm_03"}


def filter_prompts(ctx: FounderContext) -> list[dict]:
    """
    Return only the prompts that are valid for this founder context.
    Hard filters — nothing that is irrelevant should survive.
    """
    stage_idx = STAGE_ORDER.get(ctx.stage, 0)
    blocked_cats: set[str] = set(STAGE_BLOCKS.get(ctx.stage, []))

    # Non-profit specific blocks
    if ctx.startup_type == "non_profit":
        blocked_cats |= NONPROFIT_BLOCKED_CATEGORIES

    filtered: list[dict] = []

    for prompt in PROMPT_LIBRARY:
        # 1. Category block check
        if prompt["category"] in blocked_cats:
            continue

        # 2. Stage applicability — must include this stage
        if ctx.stage not in prompt["applicable_stages"]:
            continue

        # 3. Startup type check
        applicable_types = prompt["applicable_startup_types"]
        if "*" not in applicable_types and ctx.startup_type not in applicable_types:
            continue

        # 4. Industry check
        applicable_industries = prompt["applicable_industries"]
        if "*" not in applicable_industries and ctx.industry not in applicable_industries:
            continue

        # 5. Business model check
        applicable_models = prompt["applicable_models"]
        if "*" not in applicable_models and ctx.business_model not in applicable_models:
            continue

        # 6. Marketplace-only guard
        if prompt["id"] in MARKETPLACE_ONLY_IDS and ctx.business_model != "marketplace":
            continue

        # 7. Maturity signal guards (prevent advanced prompts for no-product founders)
        if prompt["category"] == "Metrics & Analytics" and not ctx.has_product:
            continue
        if prompt["id"] == "cu_02" and not ctx.has_users:
            # "Paying vs Non-Paying" pointless without users
            continue
        if prompt["id"] == "pv_02" and not ctx.has_revenue:
            # PMF audit needs revenue data
            continue

        filtered.append(prompt)

    return filtered
