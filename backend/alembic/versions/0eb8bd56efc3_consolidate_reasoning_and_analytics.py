"""consolidate_reasoning_and_analytics

Revision ID: 0eb8bd56efc3
Revises: add_missing_columns
Create Date: 2026-04-02 17:21:41.954225

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0eb8bd56efc3'
down_revision: Union[str, None] = 'add_missing_columns'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


from sqlalchemy.dialects import postgresql

def upgrade() -> None:
    # --- simulation_sessions ---
    # These columns might already exist from manual fixes, but Alembic needs to track them.
    # We'll use try/except in a refined consolidate migration or just direct op calls.
    # For a CLEAN rework, we assume we want them trackable.
    try:
        op.add_column('simulation_sessions', sa.Column('reasoning_state', postgresql.JSONB(astext_type=sa.Text()), server_default='{}', nullable=True))
    except Exception: pass
    try:
        op.add_column('simulation_sessions', sa.Column('claims', postgresql.JSONB(astext_type=sa.Text()), server_default='[]', nullable=True))
    except Exception: pass
    try:
        op.add_column('simulation_sessions', sa.Column('assumptions', postgresql.JSONB(astext_type=sa.Text()), server_default='[]', nullable=True))
    except Exception: pass
    try:
        op.add_column('simulation_sessions', sa.Column('gaps', postgresql.JSONB(astext_type=sa.Text()), server_default='[]', nullable=True))
    except Exception: pass
    try:
        op.add_column('simulation_sessions', sa.Column('risk_flags', postgresql.JSONB(astext_type=sa.Text()), server_default='[]', nullable=True))
    except Exception: pass
    try:
        op.add_column('simulation_sessions', sa.Column('open_loops', postgresql.JSONB(astext_type=sa.Text()), server_default='[]', nullable=True))
    except Exception: pass

    # --- investor_listings (Missing from migrations but in code) ---
    try:
        op.add_column('investor_listings', sa.Column('organization', sa.String(), nullable=True))
        op.add_column('investor_listings', sa.Column('category', sa.String(), nullable=True))
        op.add_column('investor_listings', sa.Column('website', sa.String(), nullable=True))
        op.add_column('investor_listings', sa.Column('contact_name', sa.String(), nullable=True))
        op.add_column('investor_listings', sa.Column('contact_email', sa.String(), nullable=True))
        op.add_column('investor_listings', sa.Column('contact_title', sa.String(), nullable=True))
        op.add_column('investor_listings', sa.Column('linkedin_url', sa.String(), nullable=True))
        op.add_column('investor_listings', sa.Column('portfolio_companies', postgresql.JSONB(astext_type=sa.Text()), server_default='[]', nullable=True))
        op.add_column('investor_listings', sa.Column('stage_focus', postgresql.JSONB(astext_type=sa.Text()), server_default='[]', nullable=True))
        op.add_column('investor_listings', sa.Column('sector_focus_json', postgresql.JSONB(astext_type=sa.Text()), server_default='[]', nullable=True))
        op.add_column('investor_listings', sa.Column('geography_focus', postgresql.JSONB(astext_type=sa.Text()), server_default='[]', nullable=True))
        op.add_column('investor_listings', sa.Column('founder_type_focus', postgresql.JSONB(astext_type=sa.Text()), server_default='[]', nullable=True))
        op.add_column('investor_listings', sa.Column('hidden_gem', sa.Boolean(), server_default='FALSE', nullable=True))
        op.add_column('investor_listings', sa.Column('ai_verified', sa.Boolean(), server_default='FALSE', nullable=True))
        op.add_column('investor_listings', sa.Column('human_verified', sa.Boolean(), server_default='FALSE', nullable=True))
        op.add_column('investor_listings', sa.Column('deadline', sa.Date(), nullable=True))
        op.add_column('investor_listings', sa.Column('application_url', sa.String(), nullable=True))
        op.add_column('investor_listings', sa.Column('status', sa.String(), server_default='open', nullable=True))
    except Exception: pass

    # --- vault_files (New Table) ---
    try:
        op.create_table('vault_files',
            sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
            sa.Column('founder_id', sa.UUID(), nullable=True),
            sa.Column('filename', sa.String(), nullable=False),
            sa.Column('file_type', sa.String(), nullable=True),
            sa.Column('file_size', sa.Integer(), nullable=True),
            sa.Column('file_url', sa.String(), nullable=False),
            sa.Column('category', sa.String(), server_default='general', nullable=True),
            sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=True),
            sa.ForeignKeyConstraint(['founder_id'], ['founder_profiles.id'], ondelete='CASCADE'),
            sa.PrimaryKeyConstraint('id')
        )
    except Exception: pass

    # --- user_sessions (New Table) ---
    try:
        op.create_table('user_sessions',
            sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
            sa.Column('user_id', sa.UUID(), nullable=True),
            sa.Column('session_token', sa.String(), nullable=True),
            sa.Column('ip_address', sa.String(), nullable=True),
            sa.Column('user_agent', sa.String(), nullable=True),
            sa.Column('referrer', sa.String(), nullable=True),
            sa.Column('entry_page', sa.String(), nullable=True),
            sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=True),
            sa.Column('last_activity', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=True),
            sa.Column('duration_seconds', sa.Float(), nullable=True),
            sa.Column('is_bounce', sa.Boolean(), server_default=sa.text('TRUE'), nullable=True),
            sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='SET NULL'),
            sa.PrimaryKeyConstraint('id'),
            sa.UniqueConstraint('session_token')
        )
    except Exception: pass

    # --- page_visits (New Table) ---
    try:
        op.create_table('page_visits',
            sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
            sa.Column('session_id', sa.UUID(), nullable=True),
            sa.Column('path', sa.String(), nullable=False),
            sa.Column('title', sa.String(), nullable=True),
            sa.Column('time_spent_seconds', sa.Float(), nullable=True),
            sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=True),
            sa.ForeignKeyConstraint(['session_id'], ['user_sessions.id'], ondelete='CASCADE'),
            sa.PrimaryKeyConstraint('id')
        )
    except Exception: pass

def downgrade() -> None:
    pass
