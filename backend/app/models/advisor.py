import uuid
from sqlalchemy import Column, String, DateTime, text, Integer, Float, ForeignKey, Boolean, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.orm import relationship
from app.database import Base


class AdvisorRequest(Base):
    __tablename__ = "advisor_requests"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    founder_id = Column(UUID(as_uuid=True), ForeignKey("founder_profiles.id", ondelete="CASCADE"), index=True)
    advisor_id = Column(UUID(as_uuid=True), ForeignKey("advisor_profiles.id", ondelete="CASCADE"), index=True)
    service_type = Column(String)
    description = Column(String)
    status = Column(String, default="pending")  # pending, accepted, in_progress, delivered, completed, declined, revision_requested

    # Pricing
    base_price_usd = Column(Float, nullable=True)
    price_usd = Column(Float)

    # Turnaround tier: standard (7d) | fast (3d) | express (24h)
    turnaround_tier = Column(String, default="standard")
    tier_multiplier = Column(Float, default=1.0)   # 1.0x | 1.5x | 2.5x

    # Revision tracking
    revision_count = Column(Integer, default=0)
    max_revisions = Column(Integer, default=2)

    deadline = Column(DateTime(timezone=True))
    # Flexible metadata: dispute info, payment ref, etc.
    extra_data = Column(JSONB, server_default="{}", nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
    updated_at = Column(DateTime(timezone=True), server_default=text("now()"), onupdate=text("now()"))

    messages = relationship("AdvisorMessage", backref="request", cascade="all, delete-orphan")
    deliverables = relationship("AdvisorDeliverable", backref="request", cascade="all, delete-orphan")


class AdvisorMessage(Base):
    __tablename__ = "advisor_messages"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    request_id = Column(UUID(as_uuid=True), ForeignKey("advisor_requests.id", ondelete="CASCADE"), index=True)
    sender_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"))
    sender_role = Column(String, default="founder")  # "founder" or "advisor"
    content = Column(String, nullable=False)
    file_url = Column(String, nullable=True)

    # Message type: text | file | system | deliverable_note
    message_type = Column(String, default="text")

    # Read tracking
    is_read_by_advisor = Column(Boolean, default=False)
    is_read_by_founder = Column(Boolean, default=False)

    created_at = Column(DateTime(timezone=True), server_default=text("now()"))


class AdvisorDeliverable(Base):
    __tablename__ = "advisor_deliverables"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    request_id = Column(UUID(as_uuid=True), ForeignKey("advisor_requests.id", ondelete="CASCADE"), index=True)

    # Metadata
    title = Column(String, nullable=True)
    description = Column(Text, nullable=True)

    # Type: document | loom_video | voice_note | video_file | link | revision
    deliverable_type = Column(String, default="document")

    # File / media URLs
    file_url = Column(String, nullable=True)
    loom_url = Column(String, nullable=True)
    voice_url = Column(String, nullable=True)
    video_url = Column(String, nullable=True)
    thumbnail_url = Column(String, nullable=True)

    # Audio / video duration in seconds
    duration_seconds = Column(Integer, nullable=True)

    # Lifecycle: submitted | accepted | revision_requested | rejected
    status = Column(String, default="submitted")
    revision_notes = Column(Text, nullable=True)

    submitted_at = Column(DateTime(timezone=True), server_default=text("now()"))
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))


class AdvisorTransaction(Base):
    __tablename__ = "advisor_transactions"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    request_id = Column(UUID(as_uuid=True), ForeignKey("advisor_requests.id", ondelete="CASCADE"), index=True)

    # Paystack / M-Pesa references
    paystack_reference = Column(String, nullable=True)
    paystack_transfer_code = Column(String, nullable=True)
    mpesa_checkout_id = Column(String, nullable=True)

    # Amounts
    amount_usd = Column(Float)
    platform_fee_usd = Column(Float, nullable=True)     # 15% platform cut
    advisor_payout_usd = Column(Float, nullable=True)   # 85% to advisor

    # Status: held | transferred | refunded | failed
    status = Column(String, default="held")

    # Payout: pending | initiated | confirmed | failed
    payout_status = Column(String, default="pending")

    created_at = Column(DateTime(timezone=True), server_default=text("now()"))


class AdvisorReassignment(Base):
    __tablename__ = "advisor_reassignments"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    request_id = Column(UUID(as_uuid=True), ForeignKey("advisor_requests.id", ondelete="CASCADE"), index=True)
    original_advisor_id = Column(UUID(as_uuid=True), ForeignKey("advisor_profiles.id", ondelete="CASCADE"))
    new_advisor_id = Column(UUID(as_uuid=True), ForeignKey("advisor_profiles.id", ondelete="CASCADE"))
    reason = Column(String)
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))


class AdvisorReview(Base):
    """Star rating + text review left by a founder after a job is completed."""
    __tablename__ = "advisor_reviews"

    __table_args__ = (
        UniqueConstraint("request_id", name="uq_advisor_review_request"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    request_id = Column(UUID(as_uuid=True), ForeignKey("advisor_requests.id", ondelete="CASCADE"), index=True)
    founder_id = Column(UUID(as_uuid=True), ForeignKey("founder_profiles.id", ondelete="CASCADE"), index=True)
    advisor_id = Column(UUID(as_uuid=True), ForeignKey("advisor_profiles.id", ondelete="CASCADE"), index=True)

    rating = Column(Integer, nullable=False)     # 1–5 stars
    review_text = Column(Text, nullable=True)
    is_public = Column(Boolean, default=True)

    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
