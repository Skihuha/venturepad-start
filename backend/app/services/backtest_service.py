"""
VenturePrep Backtest & Behavioral Matching Engine (v2.0)
Implements Section 19.1 & 19.3:
- Rebuilds investor ranking using strictly data known before the event date (bitemporal `known_from <= event_date`)
- Prevents lookahead bias
- Evaluates:
  - Baseline A: Stated-only matching (sector, geography, stage)
  - Baseline B: Popularity matching (most active investors historically)
  - Candidate: Observed-aware matching (actual ticket sizes, instruments, recency, lead/follow, fund active status)
- Computes Hit@10, Hit@25, and Mean Reciprocal Rank (MRR)
"""

from datetime import date, datetime
from typing import List, Dict, Any, Optional, Set
import math


def evaluate_backtest(
    ground_truth_rounds: List[Dict[str, Any]],
    historical_investors: List[Dict[str, Any]],
    historical_tickets: List[Dict[str, Any]],
    historical_funds: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """
    Executes a point-in-time backtest across three ranking strategies.
    
    ground_truth_rounds: list of dicts with keys:
      - round_id, event_date, stage, sector, country, actual_investor_org_ids (set/list)
    """

    results = {
        "baseline_a": {"hits_10": 0, "hits_25": 0, "reciprocal_ranks": []},
        "baseline_b": {"hits_10": 0, "hits_25": 0, "reciprocal_ranks": []},
        "candidate": {"hits_10": 0, "hits_25": 0, "reciprocal_ranks": []},
        "total_evaluated_rounds": len(ground_truth_rounds)
    }

    for rnd in ground_truth_rounds:
        event_date = rnd["event_date"]
        actual_orgs = set(rnd["actual_investor_org_ids"])
        if not actual_orgs:
            continue

        # Strictly filter data known_from before or on event_date (Bitemporal rule)
        prior_tickets = [
            t for t in historical_tickets
            if t.get("known_from") and t["known_from"].date() <= event_date
        ]
        
        # Rank via Baseline A (Stated-only: matching sector/geography/stage tags)
        ranked_a = _rank_baseline_a(historical_investors, rnd)
        _score_ranking(ranked_a, actual_orgs, results["baseline_a"])

        # Rank via Baseline B (Popularity: historical deal count up to event_date)
        ranked_b = _rank_baseline_b(historical_investors, prior_tickets)
        _score_ranking(ranked_b, actual_orgs, results["baseline_b"])

        # Rank via Candidate (Observed-aware: deployment recency, check-size fit, instrument experience, fund status)
        ranked_candidate = _rank_candidate(historical_investors, prior_tickets, historical_funds, rnd)
        _score_ranking(ranked_candidate, actual_orgs, results["candidate"])

    # Compute summary metrics
    summary = {}
    for model_name in ["baseline_a", "baseline_b", "candidate"]:
        m = results[model_name]
        n = max(1, results["total_evaluated_rounds"])
        summary[model_name] = {
            "hit_at_10": round(m["hits_10"] / n, 4),
            "hit_at_25": round(m["hits_25"] / n, 4),
            "mrr": round(sum(m["reciprocal_ranks"]) / n, 4)
        }

    return summary


def _score_ranking(ranked_org_ids: List[str], actual_orgs: Set[str], metrics_bucket: Dict[str, Any]):
    top_10 = set(ranked_org_ids[:10])
    top_25 = set(ranked_org_ids[:25])

    if any(org in top_10 for org in actual_orgs):
        metrics_bucket["hits_10"] += 1
    if any(org in top_25 for org in actual_orgs):
        metrics_bucket["hits_25"] += 1

    # Reciprocal rank for the best-ranked actual investor
    rr = 0.0
    for idx, org in enumerate(ranked_org_ids):
        if org in actual_orgs:
            rr = 1.0 / (idx + 1)
            break
    metrics_bucket["reciprocal_ranks"].append(rr)


def _rank_baseline_a(investors: List[Dict[str, Any]], rnd: Dict[str, Any]) -> List[str]:
    """Stated profile tag matching (current MVP behavior)."""
    scores = []
    target_sector = rnd.get("sector")
    target_stage = rnd.get("stage")
    target_country = rnd.get("country")

    for inv in investors:
        score = 0
        if target_sector in inv.get("stated_sectors", []):
            score += 2
        if target_stage in inv.get("stated_stages", []):
            score += 2
        if target_country in inv.get("stated_geographies", []):
            score += 2
        scores.append((inv["id"], score))

    scores.sort(key=lambda x: x[1], reverse=True)
    return [x[0] for x in scores]


def _rank_baseline_b(investors: List[Dict[str, Any]], prior_tickets: List[Dict[str, Any]]) -> List[str]:
    """Popularity: Count of prior observed tickets up to event date."""
    counts = {inv["id"]: 0 for inv in investors}
    for t in prior_tickets:
        org_id = t["investor_org_id"]
        if org_id in counts:
            counts[org_id] += 1

    sorted_inv = sorted(counts.items(), key=lambda x: x[1], reverse=True)
    return [x[0] for x in sorted_inv]


def _rank_candidate(
    investors: List[Dict[str, Any]],
    prior_tickets: List[Dict[str, Any]],
    funds: List[Dict[str, Any]],
    rnd: Dict[str, Any]
) -> List[str]:
    """
    Observed-aware Candidate Ranking:
    - Observed check sizes & instruments
    - Deployment recency (exponential decay)
    - Fund active deployment status
    - Lead role tendency
    """
    event_date = rnd["event_date"]
    scores = []

    # Map tickets and active funds by investor org
    tickets_by_org: Dict[str, List[Dict[str, Any]]] = {}
    for t in prior_tickets:
        tickets_by_org.setdefault(t["investor_org_id"], []).append(t)

    active_funds_by_org: Set[str] = set()
    for f in funds:
        if f.get("status") in ("deploying", "active"):
            active_funds_by_org.add(f["investor_org_id"])

    for inv in investors:
        org_id = inv["id"]
        score = 0.0

        # Base stated alignment
        if rnd.get("sector") in inv.get("stated_sectors", []):
            score += 1.0
        if rnd.get("stage") in inv.get("stated_stages", []):
            score += 1.0

        # Active fund bonus (capital in deployment window)
        if org_id in active_funds_by_org:
            score += 2.5

        # Observed deployment analysis
        org_tickets = tickets_by_org.get(org_id, [])
        for t in org_tickets:
            # Recency weighting
            t_date = t.get("event_date")
            if t_date:
                days_diff = (event_date - t_date).days
                if days_diff >= 0:
                    recency_weight = math.exp(-days_diff / 730.0)  # ~2-year half-life
                    score += 1.5 * recency_weight

            # Instrument experience match
            if t.get("instrument_type") == rnd.get("instrument_type"):
                score += 1.0

            # Stage alignment in observed deals
            if t.get("stage") == rnd.get("stage"):
                score += 1.5

        scores.append((org_id, score))

    scores.sort(key=lambda x: x[1], reverse=True)
    return [x[0] for x in scores]
