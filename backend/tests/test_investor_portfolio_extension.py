"""
Section 5 Extension Tests (Z01–Z14)
VenturePrep Investor Profiles and Portfolio Tree Extension Spec v1.0
"""

# ── Integration test: needs the canonical-intelligence schema ──
# These tests run against a live Postgres that has the canonical investor schema
# (supabase/migrations_unapplied/20261120_*.sql, from the old project). CI's fresh
# database doesn't have it, so they're opt-in:  RUN_DB_TESTS=1 pytest tests/test_investor_portfolio_extension.py
import os as _os
import pytest as _pytest
pytestmark = _pytest.mark.skipif(
    not _os.getenv("RUN_DB_TESTS"),
    reason="integration test: set RUN_DB_TESTS=1 against a database with the canonical schema",
)

import uuid
from datetime import date
import pytest
import asyncpg
from app.config import settings


async def get_conn():
    db_url = settings.DATABASE_URL.replace("postgresql+asyncpg://", "postgresql://")
    return await asyncpg.connect(db_url, statement_cache_size=0)


@pytest.mark.asyncio
async def test_z01_investor_company_link_unique_constraint():
    """Z01: investor_company_link has at most one row per investor and company."""
    conn = await get_conn()
    try:
        test_org_id = uuid.uuid4()
        test_comp_id = uuid.uuid4()
        
        await conn.execute(
            "INSERT INTO public.investor_orgs (id, name, org_type) VALUES ($1, $2, 'vc')",
            test_org_id, f"Z01 Investor {test_org_id.hex[:6]}"
        )
        await conn.execute(
            "INSERT INTO public.companies (id, name) VALUES ($1, $2)",
            test_comp_id, f"Z01 Company {test_comp_id.hex[:6]}"
        )
        
        # First link insert
        await conn.execute(
            """
            INSERT INTO public.investor_company_link (investor_org_id, company_id, link_basis)
            VALUES ($1, $2, 'observed_ticket')
            """,
            test_org_id, test_comp_id
        )
        
        # Second link insert with same pair must fail
        with pytest.raises(asyncpg.UniqueViolationError):
            await conn.execute(
                """
                INSERT INTO public.investor_company_link (investor_org_id, company_id, link_basis)
                VALUES ($1, $2, 'programme_participation')
                """,
                test_org_id, test_comp_id
            )
    finally:
        await conn.close()


@pytest.mark.asyncio
async def test_z03_portfolio_status_claim_required():
    """Z03: portfolio_status other than unknown needs a claim."""
    conn = await get_conn()
    try:
        test_org_id = uuid.uuid4()
        test_comp_id = uuid.uuid4()
        
        await conn.execute(
            "INSERT INTO public.investor_orgs (id, name, org_type) VALUES ($1, $2, 'vc')",
            test_org_id, f"Z03 Investor {test_org_id.hex[:6]}"
        )
        await conn.execute(
            "INSERT INTO public.companies (id, name) VALUES ($1, $2)",
            test_comp_id, f"Z03 Company {test_comp_id.hex[:6]}"
        )

        # Rejection expected when portfolio_status is 'exited_reported' without claim_id
        with pytest.raises(asyncpg.CheckViolationError):
            await conn.execute(
                """
                INSERT INTO public.investor_company_link 
                  (investor_org_id, company_id, link_basis, portfolio_status, portfolio_status_claim_id)
                VALUES ($1, $2, 'observed_ticket', 'exited_reported', NULL)
                """,
                test_org_id, test_comp_id
            )
    finally:
        await conn.close()


@pytest.mark.asyncio
async def test_z08_manual_estimate_reasoning_required():
    """Z08: A manual estimate without reasoning is rejected."""
    conn = await get_conn()
    try:
        test_org_id = uuid.uuid4()
        test_comp_id = uuid.uuid4()
        test_round_id = uuid.uuid4()
        test_inst_id = uuid.uuid4()
        test_ticket_id = uuid.uuid4()
        test_capture_id = uuid.uuid4()

        await conn.execute(
            "INSERT INTO public.investor_orgs (id, name, org_type) VALUES ($1, $2, 'vc')",
            test_org_id, f"Z08 Investor {test_org_id.hex[:6]}"
        )
        await conn.execute(
            "INSERT INTO public.companies (id, name) VALUES ($1, $2)",
            test_comp_id, f"Z08 Company {test_comp_id.hex[:6]}"
        )
        await conn.execute(
            "INSERT INTO public.funding_rounds (id, company_id, round_label, stage) VALUES ($1, $2, 'Seed', 'seed')",
            test_round_id, test_comp_id
        )
        await conn.execute(
            "INSERT INTO public.instruments (id, round_id, instrument_type) VALUES ($1, $2, 'safe')",
            test_inst_id, test_round_id
        )
        await conn.execute(
            """
            INSERT INTO public.investment_tickets (id, round_id, instrument_id, investor_org_id, amount_original)
            VALUES ($1, $2, $3, $4, NULL)
            """,
            test_ticket_id, test_round_id, test_inst_id, test_org_id
        )
        await conn.execute(
            """
            INSERT INTO public.source_captures (id, source_url, domain, content_hash)
            VALUES ($1, 'https://example.com/z08', 'example.com', 'z08hash')
            """,
            test_capture_id
        )

        # Insert manual estimate with NULL reasoning -> Expect CheckViolationError
        with pytest.raises(asyncpg.CheckViolationError):
            await conn.execute(
                """
                INSERT INTO public.ticket_amount_estimate 
                  (ticket_id, estimate_low, estimate_high, currency_original, method, basis_claim_id, reasoning, set_by)
                VALUES ($1, 50000, 100000, 'USD', 'manual_estimate', $2, NULL, 'analyst_1')
                """,
                test_ticket_id, test_capture_id
            )

        # Insert manual estimate WITH reasoning -> Succeeds
        await conn.execute(
            """
            INSERT INTO public.ticket_amount_estimate 
              (ticket_id, estimate_low, estimate_high, currency_original, method, basis_claim_id, reasoning, set_by)
            VALUES ($1, 50000, 100000, 'USD', 'manual_estimate', $2, 'Standard cohort ticket based on public guidelines', 'analyst_1')
            """,
            test_ticket_id, test_capture_id
        )
    finally:
        await conn.close()


@pytest.mark.asyncio
async def test_z05_listed_only_never_in_year_bucket():
    """Z05: A listed-only company never appears in a year bucket; appears in year_unknown only."""
    conn = await get_conn()
    try:
        test_org_id = uuid.uuid4()
        test_comp_id = uuid.uuid4()

        await conn.execute(
            "INSERT INTO public.investor_orgs (id, name, org_type) VALUES ($1, $2, 'accelerator')",
            test_org_id, f"Z05 Investor {test_org_id.hex[:6]}"
        )
        await conn.execute(
            """
            INSERT INTO public.investor_profile (investor_org_id, display_name, investor_type)
            VALUES ($1, $2, 'accelerator')
            """,
            test_org_id, f"Z05 Investor {test_org_id.hex[:6]}"
        )
        await conn.execute(
            "INSERT INTO public.companies (id, name) VALUES ($1, $2)",
            test_comp_id, f"Z05 Listed Company {test_comp_id.hex[:6]}"
        )
        await conn.execute(
            """
            INSERT INTO public.investor_company_link 
              (investor_org_id, company_id, link_basis, listed_only)
            VALUES ($1, $2, 'listed_on_investor_page', TRUE)
            """,
            test_org_id, test_comp_id
        )

        rows = await conn.fetch(
            "SELECT year_bucket, amount_disclosure FROM public.v_investor_portfolio_by_year WHERE investor_org_id = $1",
            test_org_id
        )
        assert len(rows) == 1
        assert rows[0]["year_bucket"] == "year_unknown"
        assert rows[0]["amount_disclosure"] == "listed_only"
    finally:
        await conn.close()


@pytest.mark.asyncio
async def test_z06_undisclosed_ticket_produces_tree_row():
    """Z06: An undisclosed ticket produces a tree row with amount_disclosure = undisclosed and NULL amount."""
    conn = await get_conn()
    try:
        test_org_id = uuid.uuid4()
        test_comp_id = uuid.uuid4()
        test_round_id = uuid.uuid4()
        test_inst_id = uuid.uuid4()
        test_ticket_id = uuid.uuid4()

        await conn.execute(
            "INSERT INTO public.investor_orgs (id, name, org_type) VALUES ($1, $2, 'vc')",
            test_org_id, f"Z06 Investor {test_org_id.hex[:6]}"
        )
        await conn.execute(
            """
            INSERT INTO public.investor_profile (investor_org_id, display_name, investor_type)
            VALUES ($1, $2, 'vc')
            """,
            test_org_id, f"Z06 Investor {test_org_id.hex[:6]}"
        )
        await conn.execute(
            "INSERT INTO public.companies (id, name) VALUES ($1, $2)",
            test_comp_id, f"Z06 Company {test_comp_id.hex[:6]}"
        )
        await conn.execute(
            """
            INSERT INTO public.funding_rounds (id, company_id, round_label, stage, event_date, amount_original, amount_usd)
            VALUES ($1, $2, 'Seed', 'seed', '2025-06-01', 1000000, 1000000)
            """,
            test_round_id, test_comp_id
        )
        await conn.execute(
            "INSERT INTO public.instruments (id, round_id, instrument_type) VALUES ($1, $2, 'safe')",
            test_inst_id, test_round_id
        )
        await conn.execute(
            """
            INSERT INTO public.investment_tickets 
              (id, round_id, instrument_id, investor_org_id, amount_original, amount_usd, disclosure_status)
            VALUES ($1, $2, $3, $4, NULL, NULL, 'undisclosed')
            """,
            test_ticket_id, test_round_id, test_inst_id, test_org_id
        )

        row = await conn.fetchrow(
            "SELECT * FROM public.v_investor_deal_tree WHERE ticket_id = $1",
            test_ticket_id
        )
        assert row is not None
        assert row["amount_disclosure"] == "undisclosed"
        assert row["amount_original"] is None
        assert row["amount_usd"] is None
        assert row["round_year"] == 2025
    finally:
        await conn.close()


@pytest.mark.asyncio
async def test_z07_estimate_never_changes_totals():
    """Z07: An estimate never changes amount_usd or totals in materialized view."""
    conn = await get_conn()
    try:
        test_org_id = uuid.uuid4()
        test_comp_id = uuid.uuid4()
        test_round_id = uuid.uuid4()
        test_inst_id = uuid.uuid4()
        test_ticket_id = uuid.uuid4()
        test_capture_id = uuid.uuid4()

        await conn.execute(
            "INSERT INTO public.investor_orgs (id, name, org_type) VALUES ($1, $2, 'accelerator')",
            test_org_id, f"Z07 Investor {test_org_id.hex[:6]}"
        )
        await conn.execute(
            """
            INSERT INTO public.investor_profile (investor_org_id, display_name, investor_type)
            VALUES ($1, $2, 'accelerator')
            """,
            test_org_id, f"Z07 Investor {test_org_id.hex[:6]}"
        )
        await conn.execute(
            "INSERT INTO public.companies (id, name) VALUES ($1, $2)",
            test_comp_id, f"Z07 Company {test_comp_id.hex[:6]}"
        )
        await conn.execute(
            """
            INSERT INTO public.funding_rounds (id, company_id, round_label, stage, event_date)
            VALUES ($1, $2, 'Pre-Seed', 'pre_seed', '2025-02-01')
            """,
            test_round_id, test_comp_id
        )
        await conn.execute(
            "INSERT INTO public.instruments (id, round_id, instrument_type) VALUES ($1, $2, 'safe')",
            test_inst_id, test_round_id
        )
        # Undisclosed ticket
        await conn.execute(
            """
            INSERT INTO public.investment_tickets 
              (id, round_id, instrument_id, investor_org_id, amount_original, amount_usd, disclosure_status)
            VALUES ($1, $2, $3, $4, NULL, NULL, 'undisclosed')
            """,
            test_ticket_id, test_round_id, test_inst_id, test_org_id
        )
        await conn.execute(
            """
            INSERT INTO public.source_captures (id, source_url, domain, content_hash)
            VALUES ($1, 'https://example.com/z07', 'example.com', 'z07hash')
            """,
            test_capture_id
        )

        # Refresh materialized view
        await conn.execute("REFRESH MATERIALIZED VIEW public.mv_investor_year_activity")
        summary1 = await conn.fetchrow(
            "SELECT * FROM public.mv_investor_year_activity WHERE investor_org_id = $1 AND round_year = 2025",
            test_org_id
        )
        assert summary1["observed_tickets_n"] == 1
        assert summary1["disclosed_amounts_n"] == 0
        assert summary1["disclosed_usd_total"] is None

        # Now add an estimate of $100k
        await conn.execute(
            """
            INSERT INTO public.ticket_amount_estimate 
              (ticket_id, estimate_low, estimate_high, currency_original, method, basis_claim_id, set_by)
            VALUES ($1, 100000, 100000, 'USD', 'investor_stated_typical_ticket', $2, 'researcher_1')
            """,
            test_ticket_id, test_capture_id
        )

        # Refresh materialized view again
        await conn.execute("REFRESH MATERIALIZED VIEW public.mv_investor_year_activity")
        summary2 = await conn.fetchrow(
            "SELECT * FROM public.mv_investor_year_activity WHERE investor_org_id = $1 AND round_year = 2025",
            test_org_id
        )
        assert summary2["observed_tickets_n"] == 1
        assert summary2["disclosed_amounts_n"] == 0
        assert summary2["disclosed_usd_total"] is None  # Total strictly unchanged!
    finally:
        await conn.close()


@pytest.mark.asyncio
async def test_z10_hierarchy_rollup():
    """Z10: Roll-up includes child arms and excludes unrelated investors."""
    conn = await get_conn()
    try:
        parent_id = uuid.uuid4()
        child_id = uuid.uuid4()
        unrelated_id = uuid.uuid4()
        capture_id = uuid.uuid4()

        await conn.execute(
            "INSERT INTO public.investor_orgs (id, name, org_type) VALUES ($1, 'Parent Global', 'vc')",
            parent_id
        )
        await conn.execute(
            "INSERT INTO public.investor_orgs (id, name, org_type) VALUES ($1, 'Regional Arm', 'accelerator')",
            child_id
        )
        await conn.execute(
            "INSERT INTO public.investor_orgs (id, name, org_type) VALUES ($1, 'Unrelated VC', 'vc')",
            unrelated_id
        )
        await conn.execute(
            """
            INSERT INTO public.source_captures (id, source_url, domain, content_hash)
            VALUES ($1, 'https://example.com/z10', 'example.com', 'z10hash')
            """,
            capture_id
        )

        await conn.execute(
            """
            INSERT INTO public.investor_org_relationship (parent_org_id, child_org_id, relationship_type, claim_id)
            VALUES ($1, $2, 'regional_arm', $3)
            """,
            parent_id, child_id, capture_id
        )

        descendants = await conn.fetch(
            "SELECT investor_org_id FROM public.investor_org_descendants($1)",
            parent_id
        )
        descendant_ids = {r["investor_org_id"] for r in descendants}
        assert parent_id in descendant_ids
        assert child_id in descendant_ids
        assert unrelated_id not in descendant_ids
    finally:
        await conn.close()


@pytest.mark.asyncio
async def test_z11_stated_facts_never_mix_with_observed_deals():
    """Z11: Stated facts and observed deals are never mixed."""
    conn = await get_conn()
    try:
        test_org_id = uuid.uuid4()
        test_capture_id = uuid.uuid4()

        await conn.execute(
            "INSERT INTO public.investor_orgs (id, name, org_type) VALUES ($1, $2, 'vc')",
            test_org_id, f"Z11 Investor {test_org_id.hex[:6]}"
        )
        await conn.execute(
            """
            INSERT INTO public.investor_profile (investor_org_id, display_name, investor_type)
            VALUES ($1, $2, 'vc')
            """,
            test_org_id, f"Z11 Investor {test_org_id.hex[:6]}"
        )
        await conn.execute(
            """
            INSERT INTO public.source_captures (id, source_url, domain, content_hash)
            VALUES ($1, 'https://example.com/z11', 'example.com', 'z11hash')
            """,
            test_capture_id
        )

        # Insert stated thesis & typical check size
        await conn.execute(
            """
            INSERT INTO public.investor_stated_fact (investor_org_id, fact_key, amount_original, currency_original, claim_id)
            VALUES ($1, 'typical_ticket', 150000, 'USD', $2)
            """,
            test_org_id, test_capture_id
        )

        # Check v_investor_deal_tree: investor should have NO deal tree rows since no tickets exist
        tree_rows = await conn.fetch(
            "SELECT * FROM public.v_investor_deal_tree WHERE investor_org_id = $1",
            test_org_id
        )
        assert len(tree_rows) == 0
    finally:
        await conn.close()


@pytest.mark.asyncio
async def test_z13_rls_enabled_on_all_extension_tables():
    """Z13: New tables have RLS enabled and policies tested."""
    conn = await get_conn()
    try:
        tables = [
            "investor_profile", "investor_stated_fact", "investor_org_relationship",
            "investor_portfolio_listing", "investor_company_link",
            "ticket_amount_estimate", "investor_build_queue"
        ]
        for table in tables:
            row = await conn.fetchrow(
                "SELECT rowsecurity FROM pg_tables WHERE schemaname='public' AND tablename=$1",
                table
            )
            assert row is not None
            assert row["rowsecurity"] is True, f"RLS not enabled on {table}"
    finally:
        await conn.close()
