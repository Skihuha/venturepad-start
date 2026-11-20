"""
VenturePrep V2 Completeness Checker
====================================
Programmatic release gate for the Data Population Plan (§7).

Checks every requirement that must pass before real data loading begins.
Run as a script or call `run_checker()` from tests.

Exit codes (CLI):
  0 — all gates pass
  1 — one or more gates failed
  2 — could not connect to DB

Usage:
  python -m app.services.completeness_checker
  python -m app.services.completeness_checker --json
  python -m app.services.completeness_checker --fail-fast
"""
from __future__ import annotations

import argparse
import asyncio
import json
import logging
import sys
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Check result types
# ---------------------------------------------------------------------------

PASS = "PASS"
FAIL = "FAIL"
WARN = "WARN"
SKIP = "SKIP"


@dataclass
class CheckResult:
    id: str
    section: str
    description: str
    status: str           # PASS | FAIL | WARN | SKIP
    detail: str = ""
    value: Any = None


@dataclass
class CheckerReport:
    checks: List[CheckResult] = field(default_factory=list)

    @property
    def passed(self) -> int:
        return sum(1 for c in self.checks if c.status == PASS)

    @property
    def failed(self) -> int:
        return sum(1 for c in self.checks if c.status == FAIL)

    @property
    def warned(self) -> int:
        return sum(1 for c in self.checks if c.status == WARN)

    @property
    def gate_passes(self) -> bool:
        """Release gate: zero FAILs."""
        return self.failed == 0

    def to_dict(self) -> Dict[str, Any]:
        return {
            "gate_passes": self.gate_passes,
            "summary": {
                "total": len(self.checks),
                "passed": self.passed,
                "failed": self.failed,
                "warned": self.warned,
            },
            "checks": [
                {
                    "id": c.id,
                    "section": c.section,
                    "description": c.description,
                    "status": c.status,
                    "detail": c.detail,
                    "value": c.value,
                }
                for c in self.checks
            ],
        }

    def print_table(self) -> None:
        icons = {PASS: "[PASS]", FAIL: "[FAIL]", WARN: "[WARN]", SKIP: "[SKIP]"}
        print("\n== VenturePrep V2 Completeness Checker =======================")
        for c in self.checks:
            icon = icons.get(c.status, "[?]")
            line = f"{icon} [{c.id}] {c.description}"
            if c.detail:
                line += f"\n     -> {c.detail}"
            print(line)
        print("==============================================================")
        print(
            f"Total: {len(self.checks)} | "
            f"PASS {self.passed} | FAIL {self.failed} | WARN {self.warned}"
        )
        gate = "RELEASE GATE: PASS" if self.gate_passes else "RELEASE GATE: FAIL"
        print(gate)
        print()


# ---------------------------------------------------------------------------
# Individual check functions
# ---------------------------------------------------------------------------

async def _check_db_connection(conn: Any) -> CheckResult:
    """C01 — Can we reach the DB at all?"""
    try:
        result = await conn.fetchval("SELECT 1")
        return CheckResult(
            id="C01", section="§3",
            description="Database connection reachable",
            status=PASS if result == 1 else FAIL,
            detail=f"SELECT 1 returned {result}",
        )
    except Exception as exc:
        return CheckResult(
            id="C01", section="§3",
            description="Database connection reachable",
            status=FAIL, detail=str(exc),
        )


async def _check_table_exists(conn: Any, table: str, check_id: str, section: str) -> CheckResult:
    try:
        count = await conn.fetchval(
            "SELECT COUNT(*) FROM information_schema.tables "
            "WHERE table_schema='public' AND table_name=$1",
            table,
        )
        ok = count and count > 0
        return CheckResult(
            id=check_id, section=section,
            description=f"Table '{table}' exists",
            status=PASS if ok else FAIL,
            detail=f"{'Found' if ok else 'NOT FOUND'} in public schema",
        )
    except Exception as exc:
        return CheckResult(
            id=check_id, section=section,
            description=f"Table '{table}' exists",
            status=FAIL, detail=str(exc),
        )


async def _check_rls_enabled(conn: Any, table: str, check_id: str) -> CheckResult:
    try:
        row = await conn.fetchrow(
            "SELECT rowsecurity FROM pg_tables WHERE schemaname='public' AND tablename=$1",
            table,
        )
        if row is None:
            return CheckResult(
                id=check_id, section="§16",
                description=f"RLS enabled on '{table}'",
                status=FAIL, detail="Table not found",
            )
        ok = row["rowsecurity"] is True
        return CheckResult(
            id=check_id, section="§16",
            description=f"RLS enabled on '{table}'",
            status=PASS if ok else WARN,
            detail=f"rowsecurity={'on' if ok else 'off'}",
        )
    except Exception as exc:
        return CheckResult(
            id=check_id, section="§16",
            description=f"RLS enabled on '{table}'",
            status=FAIL, detail=str(exc),
        )


async def _check_index_exists(conn: Any, index_name: str, check_id: str) -> CheckResult:
    try:
        count = await conn.fetchval(
            "SELECT COUNT(*) FROM pg_indexes WHERE indexname=$1",
            index_name,
        )
        ok = count and count > 0
        return CheckResult(
            id=check_id, section="§16",
            description=f"Index '{index_name}' exists",
            status=PASS if ok else WARN,
            detail=f"{'Found' if ok else 'Missing — queries may be slow'}",
        )
    except Exception as exc:
        return CheckResult(
            id=check_id, section="§16",
            description=f"Index '{index_name}' exists",
            status=WARN, detail=str(exc),
        )


async def _check_view_exists(conn: Any, view_name: str, check_id: str, section: str = "§Z") -> CheckResult:
    try:
        count = await conn.fetchval(
            "SELECT COUNT(*) FROM information_schema.views WHERE table_schema='public' AND table_name=$1",
            view_name,
        )
        if not count:
            count = await conn.fetchval(
                "SELECT COUNT(*) FROM pg_matviews WHERE schemaname='public' AND matviewname=$1",
                view_name,
            )
        ok = count and count > 0
        return CheckResult(
            id=check_id, section=section,
            description=f"View '{view_name}' exists",
            status=PASS if ok else FAIL,
            detail=f"{'Found' if ok else 'NOT FOUND'} in public schema",
        )
    except Exception as exc:
        return CheckResult(
            id=check_id, section=section,
            description=f"View '{view_name}' exists",
            status=FAIL, detail=str(exc),
        )


async def _check_function_exists(conn: Any, func_name: str, check_id: str, section: str = "§Z") -> CheckResult:
    try:
        count = await conn.fetchval(
            "SELECT COUNT(*) FROM pg_proc p JOIN pg_namespace n ON p.pronamespace = n.oid "
            "WHERE n.nspname='public' AND p.proname=$1",
            func_name,
        )
        ok = count and count > 0
        return CheckResult(
            id=check_id, section=section,
            description=f"Function '{func_name}' exists",
            status=PASS if ok else FAIL,
            detail=f"{'Found' if ok else 'NOT FOUND'} in public schema",
        )
    except Exception as exc:
        return CheckResult(
            id=check_id, section=section,
            description=f"Function '{func_name}' exists",
            status=FAIL, detail=str(exc),
        )


async def _check_constraint_exists(conn: Any, table_name: str, match_pattern: str, check_id: str, desc: str, section: str = "§Z") -> CheckResult:
    try:
        count = await conn.fetchval(
            """
            SELECT COUNT(*) FROM pg_constraint c
            JOIN pg_class t ON c.conrelid = t.oid
            JOIN pg_namespace n ON t.relnamespace = n.oid
            WHERE n.nspname = 'public' AND t.relname = $1
              AND (c.conname ILIKE $2 OR pg_get_constraintdef(c.oid) ILIKE $2)
            """,
            table_name, f"%{match_pattern}%",
        )
        ok = count and count > 0
        return CheckResult(
            id=check_id, section=section,
            description=desc,
            status=PASS if ok else FAIL,
            detail=f"Constraint on {table_name}: {'ENFORCED' if ok else 'MISSING'}",
        )
    except Exception as exc:
        return CheckResult(
            id=check_id, section=section,
            description=desc,
            status=FAIL, detail=str(exc),
        )




async def _check_scheduler_jobs(check_id: str = "C30") -> CheckResult:
    """C30 — APScheduler jobs are registered (in-process check)."""
    try:
        from app.tasks.scheduler import scheduler
        jobs = scheduler.get_jobs()
        job_ids = [j.id for j in jobs]
        expected = [
            "investors_daily", "prompts_weekly", "articles_48h",
            "deals_daily", "investor_portfolios_weekly",
            "regulatory_registries_weekly", "subscription_billing_daily",
        ]
        missing = [j for j in expected if j not in job_ids]
        if missing:
            return CheckResult(
                id=check_id, section="§3",
                description="APScheduler jobs registered",
                status=WARN,
                detail=f"Missing jobs: {missing}. Scheduler may not have started yet.",
                value=job_ids,
            )
        return CheckResult(
            id=check_id, section="§3",
            description="APScheduler jobs registered",
            status=PASS,
            detail=f"{len(job_ids)} jobs registered: {job_ids}",
            value=job_ids,
        )
    except Exception as exc:
        return CheckResult(
            id=check_id, section="§3",
            description="APScheduler jobs registered",
            status=WARN, detail=f"Could not inspect scheduler: {exc}",
        )


async def _check_ingestion_gateway(check_id: str = "C40") -> CheckResult:
    """C40 — Ingestion gateway module importable and callable."""
    try:
        from app.services.ingestion_gateway import (
            check_africa_relevant,
            upsert_investor_org,
            upsert_funding_round,
            PATH_SEED_IMPORT,
        )
        ok, reason = check_africa_relevant("KE", None)
        assert ok, f"Africa check for KE failed: {reason}"
        not_ok, _ = check_africa_relevant("US", None)
        assert not not_ok, "Africa check for US should fail"
        return CheckResult(
            id=check_id, section="§11",
            description="Ingestion gateway importable and logic correct",
            status=PASS,
            detail="Africa-relevance check KE->PASS, US->FAIL as expected",
        )
    except Exception as exc:
        return CheckResult(
            id=check_id, section="§11",
            description="Ingestion gateway importable and logic correct",
            status=FAIL, detail=str(exc),
        )


async def _check_seed_importer(check_id: str = "C41") -> CheckResult:
    """C41 — Seed importer module importable and CSV parsing works."""
    try:
        from app.services.seed_importer import _str_or_none, _float_or_none, _list_or_empty, _date_or_none
        assert _str_or_none("  ") is None
        assert _str_or_none("KE") == "KE"
        assert _float_or_none("1,000,000") == 1_000_000.0
        assert _float_or_none("N/A") is None
        assert _list_or_empty("KE|NG|GH") == ["KE", "NG", "GH"]
        assert _date_or_none("2021-06-15").isoformat() == "2021-06-15"
        return CheckResult(
            id=check_id, section="§11",
            description="Seed importer importable and coercers correct",
            status=PASS,
            detail="str/float/list/date coercers all correct",
        )
    except Exception as exc:
        return CheckResult(
            id=check_id, section="§11",
            description="Seed importer importable and coercers correct",
            status=FAIL, detail=str(exc),
        )


async def _check_canonical_models(check_id: str = "C42") -> CheckResult:
    """C42 — All canonical v2 and extension models importable."""
    try:
        from app.models.canonical_v2 import (
            FundingRound, InvestorOrg, InvestorPerson, Fund,
            InvestmentTicket, SourceCapture, FieldProvenance, FieldLock,
            InstrumentSAFE, InstrumentConvertibleNote,
            InstrumentPricedEquity, InstrumentGrant,
            OutcomeAcquisition, OutcomeClosure,
            InvestorCoverageLedger,
            InvestorIntelProfile, InvestorStatedFact, InvestorOrgRelationship,
            InvestorPortfolioListing, InvestorCompanyLink,
            TicketAmountEstimate, InvestorBuildQueue,
        )
        return CheckResult(
            id=check_id, section="§16",
            description="All canonical v2 and extension SQLAlchemy models importable",
            status=PASS,
            detail="FundingRound, InvestorOrg, Extension models, Evidence, Outcomes all OK",
        )
    except Exception as exc:
        return CheckResult(
            id=check_id, section="§16",
            description="All canonical v2 and extension SQLAlchemy models importable",
            status=FAIL, detail=str(exc),
        )


async def _check_live_table_row_counts(conn: Any) -> List[CheckResult]:
    """C20–C29 — Row counts for core canonical tables (WARN if empty)."""
    tables = [
        ("investor_orgs", "C20"),
        ("funding_rounds", "C21"),
        ("investment_tickets", "C22"),
        ("source_captures", "C23"),
        ("field_provenance", "C24"),
        ("field_locks", "C25"),
    ]
    results = []
    for table, cid in tables:
        try:
            count = await conn.fetchval(f"SELECT COUNT(*) FROM {table}")
            results.append(CheckResult(
                id=cid, section="§11",
                description=f"Row count: {table}",
                status=PASS if count and count > 0 else WARN,
                detail=f"{count} rows {'(empty — seed import pending)' if not count else ''}",
                value=count,
            ))
        except Exception as exc:
            results.append(CheckResult(
                id=cid, section="§11",
                description=f"Row count: {table}",
                status=FAIL, detail=str(exc),
            ))
    return results


async def _check_pgcron(conn: Any, check_id: str = "C31") -> CheckResult:
    """C31 — pg_cron availability (WARN-only if absent since we use APScheduler)."""
    try:
        rows = await conn.fetch("SELECT jobname, schedule FROM cron.job")
        return CheckResult(
            id=check_id, section="§3",
            description="pg_cron extension available",
            status=PASS,
            detail=f"{len(rows)} pg_cron jobs registered",
            value=[dict(r) for r in rows],
        )
    except Exception:
        return CheckResult(
            id=check_id, section="§3",
            description="pg_cron extension available",
            status=WARN,
            detail="pg_cron not available — using APScheduler in-process (expected on this plan)",
        )


# ---------------------------------------------------------------------------
# Main checker runner
# ---------------------------------------------------------------------------

# Canonical v2 tables to check (using actual DB table names)
_V2_TABLES = [
    ("investor_orgs", "C10"),
    ("funds", "C11"),
    ("investor_people", "C12"),           # actual name: investor_people (not investor_persons)
    ("person_affiliations", "C13"),
    ("funding_rounds", "C14"),
    ("investment_tickets", "C15"),
    ("instruments", "C16"),
    ("instrument_safes", "C17"),           # actual name: instrument_safes
    ("instrument_convertible_notes", "C18"),
    ("instrument_priced_equities", "C19"),
    ("instrument_grants", "C19b"),
    ("source_captures", "C19c"),
    ("field_provenance", "C19d"),
    ("field_locks", "C19e"),
    ("investor_coverage_ledgers", "C19f"),  # actual name: investor_coverage_ledgers
    ("outcome_acquisitions", "C19g"),
    ("outcome_closures", "C19h"),
    ("company_operating_markets", "C19i"),
    ("canonical_events", "C19j"),
    ("event_organizers", "C19k"),
    ("event_series", "C19l"),
]

# Key indexes to verify (using actual DB index names)
_KEY_INDEXES = [
    ("ix_investor_orgs_name", "IX01"),           # actual: ix_investor_orgs_name
    ("ix_funding_rounds_company", "IX02"),        # actual: ix_funding_rounds_company
    ("ix_source_captures_cluster", "IX03"),       # actual: ix_source_captures_cluster
    ("ix_investment_tickets_round", "IX04"),      # actual: ix_investment_tickets_round
]


async def run_checker(fail_fast: bool = False) -> CheckerReport:
    """
    Run all checks and return a CheckerReport.
    If fail_fast=True, stops at first FAIL.
    """
    import asyncpg
    from app.config import settings

    report = CheckerReport()

    # --- Module-level checks (no DB needed) ---
    for fn in [_check_canonical_models, _check_ingestion_gateway, _check_seed_importer]:
        result = await fn()
        report.checks.append(result)
        if fail_fast and result.status == FAIL:
            return report

    report.checks.append(await _check_scheduler_jobs())

    # --- DB checks ---
    db_url = settings.DATABASE_URL.replace("postgresql+asyncpg://", "postgresql://")
    try:
        conn = await asyncpg.connect(db_url, timeout=15, statement_cache_size=0)
    except Exception as exc:
        report.checks.append(CheckResult(
            id="C01", section="§3",
            description="Database connection reachable",
            status=FAIL, detail=str(exc),
        ))
        return report

    try:
        report.checks.append(await _check_db_connection(conn))
        report.checks.append(await _check_pgcron(conn))

        # Table existence
        for table, cid in _V2_TABLES:
            result = await _check_table_exists(conn, table, cid, "§16")
            report.checks.append(result)
            if fail_fast and result.status == FAIL:
                return report

        # RLS checks on critical tables
        for table, cid in [
            ("investor_orgs", "RLS01"),
            ("funding_rounds", "RLS02"),
            ("source_captures", "RLS03"),
            ("field_locks", "RLS04"),
        ]:
            report.checks.append(await _check_rls_enabled(conn, table, cid))

        # Index checks
        for idx, cid in _KEY_INDEXES:
            report.checks.append(await _check_index_exists(conn, idx, cid))

        # Row counts
        report.checks.extend(await _check_live_table_row_counts(conn))

        # ── Section Z: Investor Profile and Portfolio Extension ──────────────
        _Z_TABLES = [
            ("investor_profile", "ZT01"),
            ("investor_stated_fact", "ZT02"),
            ("investor_org_relationship", "ZT03"),
            ("investor_portfolio_listing", "ZT04"),
            ("investor_company_link", "ZT05"),
            ("ticket_amount_estimate", "ZT06"),
            ("investor_build_queue", "ZT07"),
        ]
        for table, cid in _Z_TABLES:
            result = await _check_table_exists(conn, table, cid, "§Z")
            report.checks.append(result)
            if fail_fast and result.status == FAIL:
                return report

        # Views
        _Z_VIEWS = [
            ("v_investor_deal_tree", "ZV01"),
            ("v_investor_portfolio_by_year", "ZV02"),
            ("mv_investor_year_activity", "ZV03"),
        ]
        for view, cid in _Z_VIEWS:
            result = await _check_view_exists(conn, view, cid, "§Z")
            report.checks.append(result)
            if fail_fast and result.status == FAIL:
                return report

        # Hierarchy function
        report.checks.append(await _check_function_exists(conn, "investor_org_descendants", "ZF01", "§Z"))

        # Section Z RLS (Z13)
        for table, cid in [
            ("investor_profile", "Z13_a"),
            ("investor_stated_fact", "Z13_b"),
            ("investor_org_relationship", "Z13_c"),
            ("investor_portfolio_listing", "Z13_d"),
            ("investor_company_link", "Z13_e"),
            ("ticket_amount_estimate", "Z13_f"),
            ("investor_build_queue", "Z13_g"),
        ]:
            report.checks.append(await _check_rls_enabled(conn, table, cid))

        # Constraints
        report.checks.append(await _check_constraint_exists(conn, "investor_company_link", "investor_company_link", "Z01", "Z01: investor_company_link unique per investor and company"))
        report.checks.append(await _check_constraint_exists(conn, "investor_company_link", "portfolio_status", "Z03", "Z03: portfolio_status other than unknown needs claim"))
        report.checks.append(await _check_constraint_exists(conn, "ticket_amount_estimate", "manual_estimate", "Z08", "Z08: manual_estimate reasoning required"))


    finally:
        await conn.close()

    return report


# ---------------------------------------------------------------------------
# CLI entry point
# ---------------------------------------------------------------------------

async def _cli_main(args: argparse.Namespace) -> None:
    logging.basicConfig(level=logging.WARNING)
    report = await run_checker(fail_fast=args.fail_fast)

    if args.json:
        print(json.dumps(report.to_dict(), indent=2, default=str))
    else:
        report.print_table()

    sys.exit(0 if report.gate_passes else 1)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="VenturePrep V2 Completeness Checker")
    parser.add_argument("--json", action="store_true", help="Output JSON instead of table")
    parser.add_argument("--fail-fast", action="store_true", help="Stop at first failure")
    args = parser.parse_args()
    asyncio.run(_cli_main(args))
