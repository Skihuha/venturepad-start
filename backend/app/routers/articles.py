"""Articles router — advisors and admins share curated content with founders.

Article submission flow:
  1. Advisor/admin pastes any URL (LinkedIn, Medium, Substack, TechCrunch, etc.)
  2. Backend auto-fetches Open Graph metadata (title, excerpt, image, source)
  3. Article is published to founders' dashboards instantly
  4. Founders see articles in the Dashboard Articles section

Native articles: advisors write full-body insight posts (no URL required).
LinkedIn newsletter articles work just like any other URL — paste the post URL.
"""
import uuid
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy import desc, func
from pydantic import BaseModel
from typing import Optional, List
import httpx

from app.database import get_db
from app.auth import get_current_user, optional_user
from app.models.articles import Article, ArticleLike

router = APIRouter()

FALLBACK_ARTICLES = [
    {
        "id": "fa1", "title": "Africa's Startup Ecosystem Raises Record $6B in 2024",
        "url": "https://techcrunch.com", "excerpt": "African tech startups attracted record venture capital in 2024, with fintech and healthtech leading funding rounds across the continent.",
        "image_url": None, "source_name": "TechCrunch Africa", "author_name": "Staff Writer",
        "tags": ["funding", "africa", "venture capital"], "posted_by_name": "VenturePrep",
        "posted_by_role": "curated", "is_featured": True, "is_native": False,
        "body": None, "category": "general", "likes_count": 0, "views_count": 0,
        "created_at": "2025-01-01T00:00:00Z"
    },
    {
        "id": "fa2", "title": "How to Build a Winning Pitch Deck for African Investors",
        "url": "https://disrupt-africa.com", "excerpt": "Insights from top VCs on what separates funded startups from the rest — traction, team credibility, and market sizing matter most.",
        "image_url": None, "source_name": "Disrupt Africa", "author_name": "Editorial Team",
        "tags": ["pitch deck", "fundraising", "tips"], "posted_by_name": "VenturePrep",
        "posted_by_role": "curated", "is_featured": True, "is_native": False,
        "body": None, "category": "fundraising", "likes_count": 0, "views_count": 0,
        "created_at": "2025-01-01T00:00:00Z"
    },
    {
        "id": "fa3", "title": "The Rise of African Angels: Seed Funding in 2025",
        "url": "https://ventureburn.com", "excerpt": "Angel investor networks are proliferating across Lagos, Nairobi, Cairo, and Accra — opening new doors for pre-seed founders.",
        "image_url": None, "source_name": "Ventureburn", "author_name": "Editorial",
        "tags": ["angels", "seed", "pre-seed"], "posted_by_name": "VenturePrep",
        "posted_by_role": "curated", "is_featured": False, "is_native": False,
        "body": None, "category": "fundraising", "likes_count": 0, "views_count": 0,
        "created_at": "2025-01-01T00:00:00Z"
    },
    {
        "id": "fa4", "title": "Fundraising in 2025: What African Founders Need to Know",
        "url": "https://africabusinesscommunities.com", "excerpt": "Macro conditions are shifting — here's how to position your startup for a successful raise in the current climate.",
        "image_url": None, "source_name": "Africa Business", "author_name": "Contributor",
        "tags": ["strategy", "2025", "founders"], "posted_by_name": "VenturePrep",
        "posted_by_role": "curated", "is_featured": False, "is_native": False,
        "body": None, "category": "general", "likes_count": 0, "views_count": 0,
        "created_at": "2025-01-01T00:00:00Z"
    },
    {
        "id": "fa5", "title": "Y Combinator Africa: What Founders Should Know",
        "url": "https://ycombinator.com", "excerpt": "YC continues to back African founders — understanding what they look for can dramatically improve your application success rate.",
        "image_url": None, "source_name": "Y Combinator", "author_name": "YC Team",
        "tags": ["yc", "accelerator", "application"], "posted_by_name": "VenturePrep",
        "posted_by_role": "curated", "is_featured": True, "is_native": False,
        "body": None, "category": "fundraising", "likes_count": 0, "views_count": 0,
        "created_at": "2025-01-01T00:00:00Z"
    },
    {
        "id": "fa6", "title": "Due Diligence: What Investors Really Check Before Writing a Cheque",
        "url": "https://techpoint.africa", "excerpt": "Former VC partners reveal the 7 questions they always ask — and the red flags that kill deals before term sheets.",
        "image_url": None, "source_name": "TechPoint Africa", "author_name": "Senior Editor",
        "tags": ["due diligence", "vc", "investors"], "posted_by_name": "VenturePrep",
        "posted_by_role": "curated", "is_featured": False, "is_native": False,
        "body": None, "category": "operations", "likes_count": 0, "views_count": 0,
        "created_at": "2025-01-01T00:00:00Z"
    },
]

CATEGORIES = ["general", "fundraising", "operations", "growth", "legal", "mindset"]


class ArticleCreate(BaseModel):
    title: str = ""
    url: Optional[str] = None
    excerpt: Optional[str] = None
    body: Optional[str] = None         # Full body for native articles
    source_name: Optional[str] = None
    author_name: Optional[str] = None
    tags: List[str] = []
    category: str = "general"
    is_featured: bool = False
    is_native: bool = False
    read_time_minutes: Optional[int] = None


class ArticleUpdate(BaseModel):
    title: Optional[str] = None
    excerpt: Optional[str] = None
    body: Optional[str] = None
    tags: Optional[List[str]] = None
    category: Optional[str] = None
    is_featured: Optional[bool] = None
    read_time_minutes: Optional[int] = None


def _serialize(a: Article, liked_by_me: bool = False) -> dict:
    tags = a.tags if isinstance(a.tags, list) else (
        [t.strip() for t in a.tags.split(",")] if a.tags else []
    )
    return {
        "id": str(a.id),
        "title": a.title,
        "url": a.url,
        "excerpt": a.excerpt,
        "body": a.body,
        "image_url": a.image_url,
        "source_name": a.source_name,
        "author_name": a.author_name,
        "tags": tags,
        "category": a.category or "general",
        "posted_by_name": a.posted_by_name,
        "posted_by_role": a.posted_by_role,
        "is_featured": a.is_featured,
        "is_native": a.is_native,
        "likes_count": a.likes_count or 0,
        "views_count": a.views_count or 0,
        "read_time_minutes": a.read_time_minutes,
        "liked_by_me": liked_by_me,
        "created_at": str(a.created_at),
        "updated_at": str(a.updated_at) if a.updated_at else None,
    }


async def _fetch_og_metadata(url: str) -> dict:
    """Best-effort Open Graph metadata scrape from URL."""
    try:
        async with httpx.AsyncClient(timeout=6.0, follow_redirects=True) as client:
            resp = await client.get(
                url,
                headers={"User-Agent": "Mozilla/5.0 VenturePrep/1.0"},
            )
            html = resp.text

        from bs4 import BeautifulSoup
        soup = BeautifulSoup(html, "html.parser")

        def og(prop: str) -> str:
            tag = (
                soup.find("meta", property=f"og:{prop}")
                or soup.find("meta", attrs={"name": f"og:{prop}"})
                or soup.find("meta", attrs={"name": prop})
            )
            return (tag.get("content", "") or "").strip() if tag else ""

        title = og("title") or (soup.title.string.strip() if soup.title else "")
        description = og("description") or ""
        image = og("image") or ""
        site_name = og("site_name") or ""
        author = og("author") or ""
        return {
            "title": title,
            "excerpt": description[:500] if description else "",
            "image_url": image,
            "source_name": site_name,
            "author_name": author,
        }
    except Exception:
        return {}


@router.get("")
async def list_articles(
    tag: Optional[str] = None,
    category: Optional[str] = None,
    featured_only: bool = False,
    native_only: bool = False,
    limit: int = 30,
    current_user: Optional[dict] = Depends(optional_user),
    db: AsyncSession = Depends(get_db),
):
    """Public list of active articles, newest first."""
    query = (
        select(Article)
        .where(Article.is_active == True)
        .order_by(desc(Article.is_featured), desc(Article.created_at))
        .limit(limit)
    )
    if featured_only:
        query = query.where(Article.is_featured == True)
    if native_only:
        query = query.where(Article.is_native == True)
    if category:
        query = query.where(Article.category == category)

    result = await db.execute(query)
    articles = result.scalars().all()

    if not articles:
        if native_only:
            return {"articles": []}
        return {"articles": FALLBACK_ARTICLES}

    if tag:
        def has_tag(a: Article) -> bool:
            t = a.tags
            if isinstance(t, list):
                return tag.lower() in [x.lower() for x in t]
            return bool(t and tag.lower() in t.lower())
        articles = [a for a in articles if has_tag(a)]

    # Build set of liked article IDs for current user
    liked_ids: set = set()
    if current_user:
        likes_result = await db.execute(
            select(ArticleLike.article_id).where(
                ArticleLike.user_id == current_user["id"]
            )
        )
        liked_ids = {str(row[0]) for row in likes_result.all()}

    return {
        "articles": [_serialize(a, str(a.id) in liked_ids) for a in articles]
    }


@router.get("/my")
async def my_articles(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Advisor/admin retrieves their own articles."""
    role = current_user.get("role", "founder")
    if role not in ("advisor", "admin"):
        raise HTTPException(status_code=403, detail="Only advisors and admins can access this endpoint")

    result = await db.execute(
        select(Article)
        .where(Article.posted_by_user_id == current_user["id"])
        .order_by(desc(Article.created_at))
    )
    articles = result.scalars().all()
    return [_serialize(a) for a in articles]


@router.get("/categories")
async def get_categories():
    return {"categories": CATEGORIES}


@router.get("/{article_id}")
async def get_article(
    article_id: str,
    current_user: Optional[dict] = Depends(optional_user),
    db: AsyncSession = Depends(get_db),
):
    """Get a single article. Increments view count."""
    # Handle fallback IDs
    if article_id.startswith("fa"):
        fa = next((a for a in FALLBACK_ARTICLES if a["id"] == article_id), None)
        if fa:
            return fa
        raise HTTPException(status_code=404, detail="Article not found")

    try:
        a_uuid = uuid.UUID(article_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid article ID")

    result = await db.execute(select(Article).where(Article.id == a_uuid, Article.is_active == True))
    article = result.scalar_one_or_none()
    if not article:
        raise HTTPException(status_code=404, detail="Article not found")

    # Increment views
    article.views_count = (article.views_count or 0) + 1
    await db.commit()
    await db.refresh(article)

    liked_by_me = False
    if current_user:
        like_res = await db.execute(
            select(ArticleLike).where(
                ArticleLike.article_id == a_uuid,
                ArticleLike.user_id == current_user["id"],
            )
        )
        liked_by_me = like_res.scalar_one_or_none() is not None

    return _serialize(article, liked_by_me)


@router.post("")
async def create_article(
    body: ArticleCreate,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Advisors and admins post articles — external links or native written posts."""
    role = current_user.get("role", "founder")
    if role not in ("advisor", "admin"):
        raise HTTPException(status_code=403, detail="Only advisors and admins can post articles.")

    if not body.is_native and not body.url:
        raise HTTPException(status_code=400, detail="Provide a URL for external articles, or set is_native=true for in-platform posts.")

    if body.is_native and not body.body:
        raise HTTPException(status_code=400, detail="Native articles require a body.")

    # Auto-enrich from URL if fields are missing
    meta: dict = {}
    if body.url:
        meta = await _fetch_og_metadata(body.url)

    # Estimate read time from body word count (~200 wpm)
    read_time = body.read_time_minutes
    if not read_time and body.body:
        word_count = len(body.body.split())
        read_time = max(1, round(word_count / 200))

    article = Article(
        id=uuid.uuid4(),
        title=body.title or meta.get("title") or "Untitled Article",
        url=body.url,
        excerpt=body.excerpt or meta.get("excerpt"),
        body=body.body,
        image_url=meta.get("image_url"),
        source_name=body.source_name or meta.get("source_name"),
        author_name=body.author_name or meta.get("author_name"),
        tags=body.tags or [],
        category=body.category if body.category in CATEGORIES else "general",
        posted_by_user_id=uuid.UUID(current_user["id"]),
        posted_by_name=current_user.get("full_name") or current_user.get("email", "Advisor"),
        posted_by_role=role,
        is_featured=body.is_featured,
        is_native=body.is_native,
        read_time_minutes=read_time,
    )
    db.add(article)
    await db.commit()

    return _serialize(article)


@router.patch("/{article_id}")
async def update_article(
    article_id: str,
    body: ArticleUpdate,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Advisor updates their own article."""
    result = await db.execute(select(Article).where(Article.id == uuid.UUID(article_id)))
    article = result.scalar_one_or_none()
    if not article:
        raise HTTPException(status_code=404, detail="Article not found")

    role = current_user.get("role", "founder")
    if role != "admin" and str(article.posted_by_user_id) != current_user.get("id"):
        raise HTTPException(status_code=403, detail="Not authorised to edit this article")

    if body.title is not None:
        article.title = body.title
    if body.excerpt is not None:
        article.excerpt = body.excerpt
    if body.body is not None:
        article.body = body.body
    if body.tags is not None:
        article.tags = body.tags
    if body.category is not None:
        article.category = body.category
    if body.is_featured is not None:
        article.is_featured = body.is_featured
    if body.read_time_minutes is not None:
        article.read_time_minutes = body.read_time_minutes

    # Recalculate read time if body changed
    if body.body and not body.read_time_minutes:
        word_count = len(body.body.split())
        article.read_time_minutes = max(1, round(word_count / 200))

    await db.commit()
    return _serialize(article)


@router.post("/preview")
async def preview_url_metadata(
    url: str,
    current_user: dict = Depends(get_current_user),
):
    """Preview OG metadata for a URL before submitting — used by the advisor submission form."""
    meta = await _fetch_og_metadata(url)
    return meta


@router.post("/{article_id}/like")
async def toggle_like(
    article_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Toggle a like on an article. Returns {liked: bool, likes_count: int}."""
    if article_id.startswith("fa"):
        return {"liked": False, "likes_count": 0}

    try:
        a_uuid = uuid.UUID(article_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid article ID")

    article_res = await db.execute(select(Article).where(Article.id == a_uuid))
    article = article_res.scalar_one_or_none()
    if not article:
        raise HTTPException(status_code=404, detail="Article not found")

    user_id = current_user["id"]
    existing_res = await db.execute(
        select(ArticleLike).where(
            ArticleLike.article_id == a_uuid,
            ArticleLike.user_id == user_id,
        )
    )
    existing = existing_res.scalar_one_or_none()

    if existing:
        await db.delete(existing)
        article.likes_count = max(0, (article.likes_count or 0) - 1)
        liked = False
    else:
        db.add(ArticleLike(article_id=a_uuid, user_id=user_id))
        article.likes_count = (article.likes_count or 0) + 1
        liked = True

    await db.commit()
    return {"liked": liked, "likes_count": article.likes_count}


@router.delete("/{article_id}")
async def delete_article(
    article_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Soft-delete. Admins can delete any; advisors only their own."""
    result = await db.execute(select(Article).where(Article.id == uuid.UUID(article_id)))
    article = result.scalars().first()
    if not article:
        raise HTTPException(status_code=404, detail="Article not found")

    role = current_user.get("role", "founder")
    if role != "admin" and str(article.posted_by_user_id) != current_user.get("id"):
        raise HTTPException(status_code=403, detail="Not authorised to delete this article")

    article.is_active = False
    await db.commit()
    return {"status": "deleted"}
