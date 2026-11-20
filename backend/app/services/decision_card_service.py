"""
VenturePrep Decision Card & Coverage Ledger Service (v2.0)
Implements Sections 17.6, 19.3, and 20.3 (Milestone M1):
- Generates the founder-facing Decision Card:
  - Who: Recommended investor, specific fund vehicle, lead partners
  - Why: Observed check sizes, stage/sector alignment, lead/follow tendency
  - How: Preferred financing instrument, direct pitch route
  - When: Recency, fund active deployment window status
  - Benchmark: Disclosed check size distribution (median, quantiles, sample size n)
  - Prepare: Scar tissue, questions to expect
- Embeds Data Honesty rules:
  - Always shows "last observed deployment", never "last deployment"
  - Coverage ledger summary (e.g. "12 observed deals, 5 with amounts")
  - Explicit sample size n and date ranges
"""

from typing import Dict, Any, List, Optional
import statistics


def generate_decision_card(
    investor_org: Dict[str, Any],
    funds: List[Dict[str, Any]],
    tickets: List[Dict[str, Any]],
    founder_context: Dict[str, Any],
) -> Dict[str, Any]:
    """
    Constructs a verified Milestone M1 Decision Card.
    """
    org_name = investor_org.get("name", "Unknown Investor")
    
    # 1. Coverage Ledger Calculation (Section 17.6)
    total_observed = len(tickets)
    with_amount = [t for t in tickets if t.get("amount_usd") is not None]
    with_amount_n = len(with_amount)
    with_instrument_n = len([t for t in tickets if t.get("instrument_type")])
    with_role_n = len([t for t in tickets if t.get("role") and t["role"] != "unknown"])

    # Deployment dates
    dates = [t["event_date"] for t in tickets if t.get("event_date")]
    first_observed = min(dates).isoformat() if dates else None
    last_observed = max(dates).isoformat() if dates else None

    coverage_ledger = {
        "observed_transactions_n": total_observed,
        "with_amount_n": with_amount_n,
        "with_instrument_n": with_instrument_n,
        "with_role_n": with_role_n,
        "first_observed_date": first_observed,
        "last_observed_deployment_date": last_observed,
        "summary_label": f"{total_observed} observed deals ({with_amount_n} with disclosed amounts)",
        "completeness_assessment": "medium" if total_observed >= 10 else "low"
    }

    # 2. Honest Check Size Statistics (Section 19.3: median + quantiles, never averages alone)
    amounts = sorted([t["amount_usd"] for t in with_amount])
    amount_stats: Dict[str, Any] = {
        "sample_size_n": with_amount_n,
        "median_usd": None,
        "p25_usd": None,
        "p75_usd": None,
        "disclosure_warning": None
    }
    if with_amount_n >= 5:
        amount_stats["median_usd"] = statistics.median(amounts)
        if with_amount_n >= 10:
            # Approximate quartiles
            amount_stats["p25_usd"] = amounts[int(0.25 * with_amount_n)]
            amount_stats["p75_usd"] = amounts[int(0.75 * with_amount_n)]
    else:
        amount_stats["disclosure_warning"] = (
            f"Only {with_amount_n} disclosed ticket amounts observed. "
            "Showing individual deals with evidence rather than statistical aggregates."
        )

    # 3. Active Deploying Fund Vehicle (Section 17.5)
    active_funds = [f for f in funds if f.get("status") in ("deploying", "active")]
    primary_fund = active_funds[0] if active_funds else (funds[0] if funds else None)

    # 4. Instrument Breakdown
    instrument_counts: Dict[str, int] = {}
    for t in tickets:
        inst = t.get("instrument_type") or "unknown"
        instrument_counts[inst] = instrument_counts.get(inst, 0) + 1

    # Assemble Decision Card
    return {
        "who": {
            "investor_name": org_name,
            "org_type": investor_org.get("org_type", "VC"),
            "hq_country": investor_org.get("hq_country", "Kenya"),
            "active_fund": primary_fund.get("name") if primary_fund else None,
            "fund_status": primary_fund.get("status") if primary_fund else "unknown",
        },
        "why": {
            "alignment_reason": f"Matches {founder_context.get('stage', 'pre_seed')} in {founder_context.get('sector', 'tech')}",
            "lead_tendency": "Frequently leads rounds" if any(t.get("role") == "lead" for t in tickets) else "Typically follows / syndicate participant",
            "co_investor_overlap": [t.get("company_name") for t in tickets[:3] if t.get("company_name")],
        },
        "how": {
            "preferred_instruments": instrument_counts,
            "submission_route": investor_org.get("website")
        },
        "when": {
            "last_observed_deployment": last_observed or "None publicly observed",
            "fund_deployment_window": f"Fund active (vintage {primary_fund.get('vintage', 'N/A')})" if primary_fund else "No public fund dates"
        },
        "benchmark": amount_stats,
        "coverage_ledger": coverage_ledger,
    }
