from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy import desc
from typing import Optional
import re

from app.database import get_db
from app.auth import optional_user
from app.models.prompts import Prompt
from app.models.reference import PromptCategory
from app.services.prompt_knowledge_base import get_all_prompts, CATEGORY_COLORS

router = APIRouter()


# ── Categories ────────────────────────────────────────────────────────────────

@router.get("/categories")
async def get_categories(db: AsyncSession = Depends(get_db)):
    """Return all prompt categories. DB first, knowledge-base fallback."""
    result = await db.execute(select(PromptCategory).order_by(PromptCategory.name))
    cats = result.scalars().all()
    if cats:
        return [
            {"id": str(c.id), "name": c.name, "color_code": c.color_code or CATEGORY_COLORS.get(c.name, "#888")}
            for c in cats
        ]
    # Fallback: return categories from knowledge base
    return [
        {"id": str(i), "name": name, "color_code": color}
        for i, (name, color) in enumerate(CATEGORY_COLORS.items(), 1)
    ]


# ── All prompts ───────────────────────────────────────────────────────────────

@router.get("/all")
async def get_all_prompts_endpoint(
    category: Optional[str] = None,
    q: Optional[str] = None,
    current_user: dict = Depends(optional_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Returns prompts. Priority: DB → knowledge base.
    ALWAYS returns at least the knowledge-base prompts so the page is never empty.
    """
    # ── Try DB first ──────────────────────────────────────────────────────────
    stmt = (
        select(Prompt, PromptCategory.name.label("cat_name"), PromptCategory.color_code.label("cat_color"))
        .outerjoin(PromptCategory, Prompt.category_id == PromptCategory.id)
        .where(Prompt.status == "active")
        .order_by(desc(Prompt.usage_count), desc(Prompt.created_at))
    )
    if category:
        stmt = stmt.where(PromptCategory.name == category)
    if q:
        stmt = stmt.where(Prompt.title.ilike(f"%{q}%") | Prompt.prompt_text.ilike(f"%{q}%"))

    rows = (await db.execute(stmt)).all()

    db_items = []
    for row in rows:
        p, cat_name, cat_color = row[0], row[1] or "General", row[2] or "#888888"
        db_items.append({
            "id":             str(p.id),
            "title":          p.title,
            "category":       cat_name,
            "category_color": cat_color,
            "content":        p.prompt_text,
            "description":    p.description or "",
            "source":         p.source or "curated",
            "variables":      _extract_variables(p.prompt_text),
            "usage_count":    p.usage_count or 0,
            "created_at":     str(p.created_at),
            "pinned":         False,
            "time_min":       15,
            "difficulty":     "medium",
        })

    # ── Knowledge base prompts (always included) ──────────────────────────────
    kb_items = get_all_prompts()

    # Apply filters to KB items
    if category:
        kb_items = [p for p in kb_items if p["category"] == category]
    if q:
        ql = q.lower()
        kb_items = [
            p for p in kb_items
            if ql in p["title"].lower() or ql in p["content"].lower() or ql in p["description"].lower()
        ]

    # Build a set of titles already in DB to avoid duplication
    db_titles = {i["title"].lower() for i in db_items}
    kb_unique = [p for p in kb_items if p["title"].lower() not in db_titles]

    # Merge: DB first (highest usage), then unique KB items
    merged = db_items + kb_unique
    source = "db" if db_items else "knowledge_base"

    # Kick off seed in background if DB is empty
    if not db_items:
        import asyncio
        asyncio.create_task(_seed_bg())

    return {"items": merged, "total": len(merged), "source": source}


# ── Knowledge base direct endpoint ───────────────────────────────────────────

@router.get("/knowledge-base")
async def get_knowledge_base(
    category: Optional[str] = None,
    featured_only: bool = False,
):
    """Return prompts directly from the knowledge base (no DB required)."""
    items = get_all_prompts()
    if category:
        items = [p for p in items if p["category"] == category]
    if featured_only:
        items = [p for p in items if "featured" in p.get("tags", [])]
    return {"items": items, "total": len(items), "source": "knowledge_base"}


# ── Search (legacy) ───────────────────────────────────────────────────────────

@router.get("/search")
async def search_prompts(
    category_id: Optional[str] = None,
    q: Optional[str] = None,
    page: int = Query(1, ge=1),
    current_user: dict = Depends(optional_user),
    db: AsyncSession = Depends(get_db),
):
    """Legacy search endpoint — delegates to /all."""
    cat_name = None
    if category_id:
        cat = (await db.execute(
            select(PromptCategory).where(PromptCategory.id == category_id)
        )).scalars().first()
        if cat:
            cat_name = cat.name

    result = await get_all_prompts_endpoint(category=cat_name, q=q, current_user=current_user, db=db)
    return {"items": result["items"], "total": result["total"], "page": page, "per_page": 100, "total_pages": 1}


# ── Record usage ──────────────────────────────────────────────────────────────

@router.post("/{prompt_id}/use")
async def record_prompt_use(
    prompt_id: str,
    current_user: dict = Depends(optional_user),
    db: AsyncSession = Depends(get_db),
):
    """Increment usage count when a founder copies/uses a prompt."""
    if prompt_id.startswith("kb_"):
        # Knowledge-base prompt — no DB record yet, just return ok
        return {"ok": True}
    p = (await db.execute(select(Prompt).where(Prompt.id == prompt_id))).scalars().first()
    if p:
        p.usage_count = (p.usage_count or 0) + 1
        await db.commit()
    return {"ok": True}


# ── Helpers ───────────────────────────────────────────────────────────────────

def _extract_variables(text: str) -> list:
    return list(set(re.findall(r'\[([A-Z_0-9 ]+)\]', text or "")))


async def _seed_bg():
    try:
        from app.tasks.cron_prompts import run_prompts_cron
        await run_prompts_cron()
    except Exception:
        pass
