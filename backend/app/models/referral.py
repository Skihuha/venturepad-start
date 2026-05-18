import uuid
from sqlalchemy import Column, String, DateTime, text, Integer, Float, ForeignKey, Boolean, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID
from app.database import Base


class ReferralCode(Base):
    """Each user gets exactly one referral code."""
    __tablename__ = "referral_codes"

    __table_args__ = (
        UniqueConstraint("user_id", name="uq_referral_code_user"),
        UniqueConstraint("code", name="uq_referral_code_value"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), index=True)

    # e.g. "CHIDI-A3F2"
    code = Column(String, nullable=False, index=True)

    # Credits awarded to the referrer each time someone signs up with this code
    credits_per_referral = Column(Integer, default=50)

    created_at = Column(DateTime(timezone=True), server_default=text("now()"))


class Referral(Base):
    """
    One row per successful referral.
    referred_id is unique — a user can only be referred once.
    """
    __tablename__ = "referrals"

    __table_args__ = (
        UniqueConstraint("referred_id", name="uq_referral_referred_user"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    referrer_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), index=True)
    referred_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), index=True)

    # The code that was used
    code = Column(String, nullable=False)

    # status: pending | credited | expired
    status = Column(String, default="pending")

    # Whether credits have been awarded to the referrer
    credits_awarded = Column(Boolean, default=False)
    credits_amount = Column(Integer, default=0)

    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
