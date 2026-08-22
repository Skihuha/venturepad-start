"""
Subscriptions — the app's first real recurring-billing feature (V2 pricing).

Distinct from credits.py's one-off pack purchases: a Subscription auto-renews via a
saved Paystack card authorization, charged by cron_subscription_billing.py, rather
than requiring a new checkout every period.
"""
import uuid
from sqlalchemy import Column, String, Float, Boolean, DateTime, ForeignKey, Index, text
from sqlalchemy.dialects.postgresql import UUID
from app.database import Base


class Subscription(Base):
    __tablename__ = "subscriptions"
    __table_args__ = (
        Index("ix_subscriptions_user_product_status", "user_id", "product", "status"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    product = Column(String, nullable=False, default="market_intel_pro")

    status = Column(String, nullable=False, default="incomplete")  # incomplete | active | past_due | canceled
    amount_usd = Column(Float, nullable=False)
    interval = Column(String, nullable=False, default="monthly")

    # Saved card token from the first successful checkout, reused by the billing cron
    # to charge each subsequent period without a new redirect (Paystack's
    # /transaction/charge_authorization).
    paystack_authorization_code = Column(String, nullable=True)
    paystack_customer_code = Column(String, nullable=True)
    last_charge_reference = Column(String, nullable=True)

    current_period_start = Column(DateTime(timezone=True), nullable=True)
    current_period_end = Column(DateTime(timezone=True), nullable=True)
    cancel_at_period_end = Column(Boolean, default=False, nullable=False)

    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
    updated_at = Column(DateTime(timezone=True), server_default=text("now()"), onupdate=text("now()"))
