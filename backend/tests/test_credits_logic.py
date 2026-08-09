"""
Covers the credit deduct/refund round-trip added for the "AI generation failed but
we kept the charge" fix — a failed job must land the user back at their original
balance, not silently keep the deduction.

Uses a minimal fake AsyncSession/query result instead of a real database: the
models use Postgres-only column types (UUID, JSONB, gen_random_uuid()) that don't
translate to SQLite, and this repo has no disposable Postgres instance to test
against — so this exercises the actual deduct/refund arithmetic and control flow
in app/routers/credits.py against an in-memory stand-in for the one row it reads.
"""
import uuid

import pytest
from fastapi import HTTPException

from app.routers import credits as credits_module


class _FakeUserCredits:
    def __init__(self, user_id, balance=50, lifetime_spent=0):
        self.id = uuid.uuid4()
        self.user_id = user_id
        self.balance = balance
        self.lifetime_spent = lifetime_spent


class _FakeScalars:
    def __init__(self, value):
        self._value = value

    def first(self):
        return self._value


class _FakeResult:
    def __init__(self, value):
        self._value = value

    def scalars(self):
        return _FakeScalars(self._value)


class _FakeSession:
    """Stands in for AsyncSession: get_or_create_balance does one SELECT then
    (on first use) an INSERT + commit; deduct/refund mutate the row in place
    and commit. We just need execute() to return the existing record."""

    def __init__(self, existing_record=None):
        self.existing_record = existing_record
        self.added = []
        self.committed = False

    async def execute(self, *args, **kwargs):
        return _FakeResult(self.existing_record)

    def add(self, obj):
        self.added.append(obj)
        # Simulate get_or_create_balance's own insert path: once it adds a
        # UserCredits row, subsequent execute() calls in the same test should
        # see it too.
        if isinstance(obj, credits_module.UserCredits):
            self.existing_record = obj

    async def commit(self):
        self.committed = True

    async def refresh(self, obj):
        pass


@pytest.fixture
def user_id():
    return str(uuid.uuid4())


async def test_deduct_credits_reduces_balance(user_id):
    record = _FakeUserCredits(user_id=uuid.UUID(user_id), balance=50)
    db = _FakeSession(existing_record=record)

    result = await credits_module.deduct_credits(user_id, "agent0", db)

    assert result["ok"] is True
    assert record.balance == 50 - credits_module.FEATURE_COSTS["agent0"]
    assert record.lifetime_spent == credits_module.FEATURE_COSTS["agent0"]


async def test_deduct_credits_raises_402_when_insufficient(user_id):
    record = _FakeUserCredits(user_id=uuid.UUID(user_id), balance=1)
    db = _FakeSession(existing_record=record)

    with pytest.raises(HTTPException) as exc:
        await credits_module.deduct_credits(user_id, "deck_architect", db)

    assert exc.value.status_code == 402
    # Balance must be untouched on a rejected deduction.
    assert record.balance == 1


async def test_refund_restores_balance_after_failed_generation(user_id):
    cost = credits_module.FEATURE_COSTS["voice"]
    record = _FakeUserCredits(user_id=uuid.UUID(user_id), balance=50 - cost, lifetime_spent=cost)
    db = _FakeSession(existing_record=record)

    result = await credits_module.refund_credits(user_id, "voice", db, reason="all providers failed")

    assert result["refunded"] == cost
    assert record.balance == 50
    assert record.lifetime_spent == 0


async def test_deduct_then_refund_nets_to_original_balance(user_id):
    record = _FakeUserCredits(user_id=uuid.UUID(user_id), balance=50)
    db = _FakeSession(existing_record=record)

    await credits_module.deduct_credits(user_id, "simulation", db)
    assert record.balance == 50 - credits_module.FEATURE_COSTS["simulation"]

    await credits_module.refund_credits(user_id, "simulation", db, reason="generation failed")
    assert record.balance == 50
    assert record.lifetime_spent == 0


async def test_free_feature_costs_nothing(user_id):
    record = _FakeUserCredits(user_id=uuid.UUID(user_id), balance=50)
    db = _FakeSession(existing_record=record)

    result = await credits_module.deduct_credits(user_id, "not_a_real_feature", db)

    assert result == {"ok": True, "balance": None}
    assert record.balance == 50
