import uuid
from sqlalchemy import Column, String, Integer, DateTime, ForeignKey, text
from sqlalchemy.dialects.postgresql import UUID
from app.database import Base


class UserCredits(Base):
    """Stores current credit balance per user."""
    __tablename__ = "user_credits"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    balance = Column(Integer, default=50, nullable=False)   # 50 free credits on signup
    lifetime_spent = Column(Integer, default=0, nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=text("now()"))


class CreditTransaction(Base):
    """Immutable log of every credit addition or deduction."""
    __tablename__ = "credit_transactions"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    amount = Column(Integer, nullable=False)    # positive = earned/purchased, negative = spent
    description = Column(String, nullable=False)
    feature = Column(String, nullable=True)     # "simulation", "deck_doctor", "voice", etc.
    paystack_reference = Column(String, nullable=True)   # Paystack transaction reference
    mpesa_checkout_id = Column(String, nullable=True)    # M-Pesa STK Push CheckoutRequestID
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
