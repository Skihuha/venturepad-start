"""Add missing columns to existing tables

Revision ID: add_missing_columns
Revises: 80aa1ceea689
Create Date: 2026-03-24

Adds columns that were added to SQLAlchemy models after the initial
migration was generated:
  - deck_uploads:        original_filename, slide_count
  - deck_analyses:       slides_data, analysis_data, version
  - advisor_requests:    description
  - dashboard_activity:  action
  - founder_profiles:    country, sector, stage, founder_type,
                         impact_mission, funding_target
  - advisor_applications: user_id, linkedin_url, portfolio_url,
                          expertise_areas, sector_focus,
                          years_experience, geography, why_join
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "add_missing_columns"
down_revision: Union[str, None] = "80aa1ceea689"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # --- deck_uploads ---
    op.add_column("deck_uploads", sa.Column("original_filename", sa.String(), nullable=True))
    op.add_column("deck_uploads", sa.Column("slide_count", sa.Integer(), server_default="0", nullable=True))

    # --- deck_analyses ---
    op.add_column("deck_analyses", sa.Column(
        "slides_data", postgresql.JSONB(astext_type=sa.Text()),
        server_default=sa.text("'[]'::jsonb"), nullable=True,
    ))
    op.add_column("deck_analyses", sa.Column(
        "analysis_data", postgresql.JSONB(astext_type=sa.Text()),
        server_default=sa.text("'{}'::jsonb"), nullable=True,
    ))
    op.add_column("deck_analyses", sa.Column("version", sa.Integer(), server_default="1", nullable=True))

    # --- advisor_requests ---
    op.add_column("advisor_requests", sa.Column("description", sa.Text(), nullable=True))

    # --- dashboard_activity ---
    op.add_column("dashboard_activity", sa.Column(
        "action", sa.String(), server_default="activity", nullable=False,
    ))

    # --- founder_profiles ---
    op.add_column("founder_profiles", sa.Column("country", sa.String(), nullable=True))
    op.add_column("founder_profiles", sa.Column("sector", sa.String(), nullable=True))
    op.add_column("founder_profiles", sa.Column("stage", sa.String(), nullable=True))
    op.add_column("founder_profiles", sa.Column("founder_type", sa.String(), server_default="for_profit", nullable=True))
    op.add_column("founder_profiles", sa.Column("impact_mission", sa.String(), nullable=True))
    op.add_column("founder_profiles", sa.Column("funding_target", sa.String(), nullable=True))

    # --- advisor_applications ---
    # (init migration used applicant_email / *_json columns; we add the names
    #  the model actually uses without dropping the old ones)
    op.add_column("advisor_applications", sa.Column("user_id", sa.UUID(), nullable=True))
    op.add_column("advisor_applications", sa.Column("linkedin_url", sa.String(), nullable=True))
    op.add_column("advisor_applications", sa.Column("portfolio_url", sa.String(), nullable=True))
    op.add_column("advisor_applications", sa.Column(
        "expertise_areas", postgresql.JSONB(astext_type=sa.Text()),
        server_default=sa.text("'[]'::jsonb"), nullable=True,
    ))
    op.add_column("advisor_applications", sa.Column(
        "sector_focus", postgresql.JSONB(astext_type=sa.Text()),
        server_default=sa.text("'[]'::jsonb"), nullable=True,
    ))
    op.add_column("advisor_applications", sa.Column("years_experience", sa.String(), nullable=True))
    op.add_column("advisor_applications", sa.Column("geography", sa.String(), nullable=True))
    op.add_column("advisor_applications", sa.Column("why_join", sa.Text(), nullable=True))

    op.create_index(
        "idx_advisor_applications_user_id",
        "advisor_applications",
        ["user_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("idx_advisor_applications_user_id", table_name="advisor_applications")

    for col in ("why_join", "geography", "years_experience", "sector_focus",
                "expertise_areas", "portfolio_url", "linkedin_url", "user_id"):
        op.drop_column("advisor_applications", col)

    for col in ("funding_target", "impact_mission", "founder_type", "stage", "sector", "country"):
        op.drop_column("founder_profiles", col)

    op.drop_column("dashboard_activity", "action")
    op.drop_column("advisor_requests", "description")

    for col in ("version", "analysis_data", "slides_data"):
        op.drop_column("deck_analyses", col)

    op.drop_column("deck_uploads", "slide_count")
    op.drop_column("deck_uploads", "original_filename")
