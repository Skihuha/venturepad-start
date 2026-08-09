import uuid
from sqlalchemy import Column, String, Boolean, DateTime, ForeignKey, text, Text, Integer, Float, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID, JSONB
from app.database import Base


class Article(Base):
    """Curated or native articles posted by advisors or admins for founders."""
    __tablename__ = "articles"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    title = Column(String, nullable=False)
    url = Column(String, nullable=True)               # NULL for native articles
    excerpt = Column(Text, nullable=True)
    body = Column(Text, nullable=True)                # Full body for native posts
    image_url = Column(String, nullable=True)
    source_name = Column(String, nullable=True)       # "LinkedIn", "TechCrunch", etc.
    author_name = Column(String, nullable=True)

    # is_native: True = written in-platform, False = link to external article
    is_native = Column(Boolean, default=False)

    # category: fundraising | operations | growth | legal | mindset | general | funding
    # "funding" = auto-generated deal-announcement rows from cron_deals.py (Ecosystem Feed),
    # distinct from "fundraising" (human/AI-curated fundraising advice content).
    category = Column(String, default="general")

    tags = Column(JSONB, server_default="[]")          # ["fundraising","vc","africa"]

    # Market Intelligence linkage — set when category="funding" (Ecosystem Feed)
    deal_id = Column(UUID(as_uuid=True), ForeignKey("deals.id", ondelete="SET NULL"), nullable=True)
    amount_usd = Column(Float, nullable=True)

    posted_by_user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    posted_by_name = Column(String, nullable=True)    # Denormalised for speed
    posted_by_role = Column(String, nullable=True)    # "advisor" | "admin"
    is_featured = Column(Boolean, default=False)
    is_active = Column(Boolean, default=True)

    # Engagement counters (updated by service, not triggers, for simplicity)
    views_count = Column(Integer, default=0)
    likes_count = Column(Integer, default=0)
    read_time_minutes = Column(Integer, nullable=True)  # estimated read time

    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
    updated_at = Column(DateTime(timezone=True), server_default=text("now()"))


class ArticleLike(Base):
    """Tracks which founders liked which articles (one like per user per article)."""
    __tablename__ = "article_likes"

    __table_args__ = (
        UniqueConstraint("article_id", "user_id", name="uq_article_like"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    article_id = Column(UUID(as_uuid=True), ForeignKey("articles.id", ondelete="CASCADE"), index=True)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), index=True)
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
