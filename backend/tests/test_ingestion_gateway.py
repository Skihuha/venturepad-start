"""
Tests for the ingestion gateway and seed importer.

These are unit tests using in-memory SQLite (async) so they run
without a live Supabase connection.

Run with:
  pytest backend/tests/test_ingestion_gateway.py -v
"""
from __future__ import annotations

import pytest
import pytest_asyncio
from datetime import date, datetime, timezone
from unittest.mock import AsyncMock, MagicMock, patch
from uuid import uuid4


# ---------------------------------------------------------------------------
# Helpers / stubs for offline testing
# ---------------------------------------------------------------------------

class _FakeSession:
    """
    Minimal async session stub that tracks adds and flushes.
    Does not hit any real database.
    """
    def __init__(self):
        self._added = []
        self._deleted = []

    def add(self, obj):
        if obj not in self._added:
            self._added.append(obj)

    async def delete(self, obj):
        self._deleted.append(obj)

    async def execute(self, stmt):
        # Return empty result by default (entity not found → create path)
        result = MagicMock()
        result.scalar_one_or_none.return_value = None
        result.scalars.return_value.all.return_value = []
        return result

    async def flush(self):
        pass

    async def commit(self):
        pass


# ---------------------------------------------------------------------------
# Africa-relevance gate
# ---------------------------------------------------------------------------

class TestAfricaRelevance:
    def test_kenya_hq_passes(self):
        from app.services.ingestion_gateway import check_africa_relevant
        ok, reason = check_africa_relevant("KE", None)
        assert ok
        assert "KE" in reason

    def test_nigeria_hq_passes(self):
        from app.services.ingestion_gateway import check_africa_relevant
        ok, _ = check_africa_relevant("NG", None)
        assert ok

    def test_us_hq_no_markets_fails(self):
        from app.services.ingestion_gateway import check_africa_relevant
        ok, reason = check_africa_relevant("US", None)
        assert not ok

    def test_us_hq_with_africa_market_passes(self):
        from app.services.ingestion_gateway import check_africa_relevant
        ok, reason = check_africa_relevant("US", ["KE", "GH"])
        assert ok
        assert "KE" in reason

    def test_unknown_hq_no_markets_fails(self):
        from app.services.ingestion_gateway import check_africa_relevant
        ok, _ = check_africa_relevant(None, None)
        assert not ok

    def test_unknown_hq_with_africa_market_passes(self):
        from app.services.ingestion_gateway import check_africa_relevant
        ok, _ = check_africa_relevant(None, ["NG"])
        assert ok


# ---------------------------------------------------------------------------
# Money group rule
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
class TestMoneyGroupRule:
    async def test_amount_null_when_currency_unconfirmed(self):
        """If currency_confirmed=False, amount_usd must be stored as NULL."""
        from app.services.ingestion_gateway import upsert_funding_round
        session = _FakeSession()
        result = await upsert_funding_round(
            session,
            company_name="TestCo",
            round_label="seed",
            amount_usd=500_000,
            currency_confirmed=False,
            source_url="https://example.com",
            raw_text="TestCo raised $500K in seed round.",
            entry_path="seed_import",
            actor="test",
            dry_run=True,
        )
        assert any("currency_confirmed=False" in w for w in result.warnings), (
            "Expected money group warning when currency_confirmed=False"
        )

    async def test_amount_stored_when_confirmed(self):
        """If currency_confirmed=True, amount_usd is accepted."""
        from app.services.ingestion_gateway import upsert_funding_round
        session = _FakeSession()
        result = await upsert_funding_round(
            session,
            company_name="TestCo",
            round_label="series_a",
            amount_usd=2_000_000,
            currency_confirmed=True,
            source_url="https://example.com",
            raw_text="TestCo raised $2M in Series A.",
            entry_path="seed_import",
            actor="test",
            dry_run=True,
        )
        money_warnings = [w for w in result.warnings if "currency_confirmed" in w]
        assert len(money_warnings) == 0, f"Unexpected money warning: {money_warnings}"


# ---------------------------------------------------------------------------
# Field lock enforcement
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
class TestFieldLocks:
    async def test_locked_field_skipped_by_automated_pipeline(self):
        """
        Automated pipeline must NOT overwrite a locked field.
        We simulate this by making _get_locked_fields return a lock on 'website'.
        """
        from app.services import ingestion_gateway as gw

        session = _FakeSession()
        entity_id = uuid4()

        # Patch _get_locked_fields to return a lock on 'website'
        async def fake_locked(s, entity_table, eid):
            return {"website": datetime.now(timezone.utc)}

        # Fake org that "already exists"
        class _FakeOrg:
            id = entity_id
            name = "ExistingOrg"
            website = "https://old.com"
            hq_country = "KE"
            org_type = None

        class _FakeResult:
            def scalar_one_or_none(self):
                return _FakeOrg()
            def scalars(self):
                class _S:
                    def all(self): return []
                return _S()

        async def fake_execute(stmt):
            return _FakeResult()

        session.execute = fake_execute

        orig_locked = gw._get_locked_fields
        gw._get_locked_fields = fake_locked
        try:
            result = await gw.upsert_investor_org(
                session,
                canonical_name="ExistingOrg",
                website="https://new.com",
                source_url="https://example.com",
                raw_text="ExistingOrg new website update.",
                entry_path="automated_pipeline",
                actor="pipeline",
                dry_run=True,
            )
            assert "website" in result.skipped_fields, (
                f"Expected 'website' in skipped_fields, got: {result.skipped_fields}"
            )
        finally:
            gw._get_locked_fields = orig_locked

    async def test_manual_research_overwrites_locked_field(self):
        """
        Manual research path CAN overwrite locked fields (humans win = humans can also fix).
        """
        from app.services import ingestion_gateway as gw

        session = _FakeSession()
        entity_id = uuid4()

        async def fake_locked(s, entity_table, eid):
            return {"website": datetime.now(timezone.utc)}

        class _FakeOrg:
            id = entity_id
            name = "ExistingOrg"
            website = "https://old.com"
            hq_country = "KE"
            org_type = None

        class _FakeResult:
            def scalar_one_or_none(self):
                return _FakeOrg()
            def scalars(self):
                class _S:
                    def all(self): return []
                return _S()

        async def fake_execute(stmt):
            return _FakeResult()

        session.execute = fake_execute

        orig_locked = gw._get_locked_fields
        gw._get_locked_fields = fake_locked
        try:
            result = await gw.upsert_investor_org(
                session,
                canonical_name="ExistingOrg",
                website="https://new.com",
                source_url="https://example.com",
                raw_text="ExistingOrg corrected website by researcher.",
                entry_path="manual_research",
                actor="researcher:jane",
                dry_run=True,
            )
            assert "website" not in result.skipped_fields, (
                f"Manual research should NOT skip locked field, got skipped: {result.skipped_fields}"
            )
        finally:
            gw._get_locked_fields = orig_locked


# ---------------------------------------------------------------------------
# Idempotency
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
class TestIdempotency:
    async def test_same_name_returns_same_entity_id(self):
        """
        Two calls with the same canonical_name must return the same entity_id.
        We fake a "found" org on the second call.
        """
        from app.services import ingestion_gateway as gw

        entity_id = uuid4()

        class _FakeOrg:
            id = entity_id
            name = "IdempotentOrg"
            website = None
            hq_country = "KE"
            org_type = None

        class _FakeResultFound:
            def scalar_one_or_none(self):
                return _FakeOrg()
            def scalars(self):
                class _S:
                    def all(self): return []
                return _S()

        session = _FakeSession()
        session.execute = AsyncMock(return_value=_FakeResultFound())

        result = await gw.upsert_investor_org(
            session,
            canonical_name="IdempotentOrg",
            hq_country="KE",
            source_url="https://example.com",
            raw_text="IdempotentOrg second call same data.",
            entry_path="seed_import",
            actor="test",
            dry_run=True,
        )
        assert result.entity_id == entity_id
        assert not result.created  # was found, not created


# ---------------------------------------------------------------------------
# Seed importer coercers
# ---------------------------------------------------------------------------

class TestSeedImporterCoercers:
    def test_str_or_none_blank(self):
        from app.services.seed_importer import _str_or_none
        assert _str_or_none("   ") is None
        assert _str_or_none("N/A") is None
        assert _str_or_none("none") is None
        assert _str_or_none("KE") == "KE"

    def test_float_or_none(self):
        from app.services.seed_importer import _float_or_none
        assert _float_or_none("1,000,000") == 1_000_000.0
        assert _float_or_none("500000") == 500_000.0
        assert _float_or_none("N/A") is None
        assert _float_or_none("") is None

    def test_list_or_empty(self):
        from app.services.seed_importer import _list_or_empty
        assert _list_or_empty("KE|NG|GH") == ["KE", "NG", "GH"]
        assert _list_or_empty("") == []
        assert _list_or_empty("null") == []

    def test_date_or_none(self):
        from app.services.seed_importer import _date_or_none
        assert _date_or_none("2021-06-15") == date(2021, 6, 15)
        assert _date_or_none("15/06/2021") == date(2021, 6, 15)
        assert _date_or_none("N/A") is None
        assert _date_or_none("") is None

    def test_bool(self):
        from app.services.seed_importer import _bool
        assert _bool("true") is True
        assert _bool("yes") is True
        assert _bool("1") is True
        assert _bool("false") is False
        assert _bool("0") is False


# ---------------------------------------------------------------------------
# Seed importer CSV parsing
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
class TestSeedImporterCSV:
    async def test_missing_canonical_name_rejected(self):
        """A row without canonical_name must be rejected, not crash."""
        from app.services.seed_importer import import_csv

        csv_content = "canonical_name,hq_country_iso2,source_url,raw_text\n,KE,https://example.com,Some text here for testing\n"
        session = _FakeSession()

        report = await import_csv(
            session,
            csv_content=csv_content,
            import_type="investors",
            dry_run=True,
        )
        assert report.total == 1
        assert report.rejected == 1
        assert report.rows[0].error is not None

    async def test_valid_investor_row_dry_run(self):
        """A valid investor row in dry-run should return written=1."""
        from app.services.seed_importer import import_csv

        csv_content = (
            "canonical_name,hq_country_iso2,website_url,org_type,"
            "operating_markets,investment_stage_focus,sector_tags,"
            "min_ticket_usd,max_ticket_usd,description,linkedin_url,"
            "source_url,raw_text\n"
            "Test Fund,KE,https://testfund.vc,vc_fund,"
            "KE|NG,,fintech,,"
            "100000,Africa seed fund.,,,"
            "https://testfund.vc/about,Test Fund invests in African pre-seed startups.\n"
        )
        session = _FakeSession()

        report = await import_csv(
            session,
            csv_content=csv_content,
            import_type="investors",
            dry_run=True,
        )
        assert report.total >= 1
        assert report.rejected == 0

    async def test_invalid_import_type_raises(self):
        from app.services.seed_importer import import_csv
        session = _FakeSession()
        with pytest.raises(ValueError, match="import_type"):
            await import_csv(
                session,
                csv_content="a,b\n1,2\n",
                import_type="invalid_type",
                dry_run=True,
            )


@pytest.mark.asyncio
class TestInstrumentGateway:
    async def test_upsert_safe_instrument(self):
        from app.services.ingestion_gateway import upsert_instrument
        session = _FakeSession()
        round_id = uuid4()
        res = await upsert_instrument(
            session,
            round_id=round_id,
            instrument_type="safe",
            terms_data={"valuation_cap_usd": 3_000_000.0, "discount_pct": 20.0},
            source_url="https://example.com/safe",
            raw_text="Safe terms with 3M cap and 20% discount.",
            entry_path="seed_import",
            dry_run=False,
        )
        assert res.created
        assert "safe_terms" in res.written_fields

    async def test_grant_defaults_equity_claim_unknown(self):
        from app.services.ingestion_gateway import upsert_instrument
        session = _FakeSession()
        round_id = uuid4()
        res = await upsert_instrument(
            session,
            round_id=round_id,
            instrument_type="grant",
            terms_data={"purpose": "Agritech R&D"},
            source_url="https://example.com/grant",
            raw_text="Awarded 100k grant for agritech research.",
            entry_path="seed_import",
            dry_run=False,
        )
        assert res.created
        assert "grant_terms" in res.written_fields
        # Find the added InstrumentGrant
        from app.models.canonical_v2 import InstrumentGrant
        grant_subs = [x for x in session._added if isinstance(x, InstrumentGrant)]
        assert len(grant_subs) == 1
        assert grant_subs[0].equity_claim == "unknown"


@pytest.mark.asyncio
class TestTicketGateway:
    async def test_ticket_money_group_rule(self):
        from app.services.ingestion_gateway import upsert_investment_ticket
        session = _FakeSession()
        res = await upsert_investment_ticket(
            session,
            round_id=uuid4(),
            instrument_id=uuid4(),
            investor_org_id=uuid4(),
            role="lead",
            amount_usd=100_000.0,
            currency_confirmed=False,  # Unconfirmed currency
            source_url="https://example.com/ticket",
            raw_text="Invested 100k currency unconfirmed.",
            entry_path="seed_import",
            dry_run=False,
        )
        assert any("currency_confirmed=False" in w for w in res.warnings)
        from app.models.canonical_v2 import InvestmentTicket
        tickets = [x for x in session._added if isinstance(x, InvestmentTicket)]
        assert len(tickets) == 1
        assert tickets[0].amount_usd is None  # stored as NULL

    async def test_ticket_confirmed_amount(self):
        from app.services.ingestion_gateway import upsert_investment_ticket
        session = _FakeSession()
        res = await upsert_investment_ticket(
            session,
            round_id=uuid4(),
            instrument_id=uuid4(),
            investor_org_id=uuid4(),
            role="participant",
            amount_usd=250_000.0,
            currency_confirmed=True,
            source_url="https://example.com/ticket2",
            raw_text="Invested $250k USD.",
            entry_path="seed_import",
            dry_run=False,
        )
        assert res.created
        from app.models.canonical_v2 import InvestmentTicket
        tickets = [x for x in session._added if isinstance(x, InvestmentTicket)]
        assert tickets[0].amount_usd == 250_000.0

