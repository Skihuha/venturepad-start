"""unique constraint on credit_transactions.paystack_reference

Prevents a race between two concurrent Paystack webhook deliveries (a real
scenario -- Paystack retries on any non-2xx response) from both passing the
check-then-insert idempotency check and double-crediting a user. The DB
constraint is the actual guarantee; the application-level check is only a
fast path.

Revision ID: c4d5e6f7a8b9
Revises: a3b4c5d6e7f8
Create Date: 2026-08-14

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "c4d5e6f7a8b9"
down_revision: Union[str, None] = "a3b4c5d6e7f8"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Postgres treats NULLs as distinct under a UNIQUE constraint, so
    # non-Paystack transactions (paystack_reference IS NULL) are unaffected.
    op.create_unique_constraint(
        "uq_credit_transactions_paystack_reference",
        "credit_transactions",
        ["paystack_reference"],
    )


def downgrade() -> None:
    op.drop_constraint(
        "uq_credit_transactions_paystack_reference",
        "credit_transactions",
        type_="unique",
    )
