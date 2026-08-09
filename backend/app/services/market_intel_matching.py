"""
Market Intelligence Matching — Briter-style "% overlap" scoring.

Lightweight, deterministic discovery-ranking score used by the Investor Finder
and Similar Organisations surfaces. Distinct from investors.py::_compute_match_score
(which powers the deeper /matched endpoint) and crm.py::match_investor_thesis
(LLM-based CRM relevance score) — this is a shared, simpler formula reused across
both investor and company overlap badges.

Weights: Sector 40% / Geography 30% / Stage 20% / Business Model 10%.

Sector/geography/stage are compared as lists on both sides (callers wrap a single
value in a one-item list). Business model is a single categorical field.
"""

from typing import List, Optional

PAN_AFRICA_TOKENS = {"pan-africa", "pan africa", "sub-saharan africa", "africa", "global"}


def _list_overlap_score(entity: List[str], target: List[str], full_points: int, partial_points: int) -> int:
    if not entity or not target:
        return 0
    entity = [s.lower().strip() for s in entity if s]
    target = [s.lower().strip() for s in target if s]

    if any(e == t or e in t or t in e or t == "all sectors" or t in PAN_AFRICA_TOKENS or e in PAN_AFRICA_TOKENS for e in entity for t in target):
        return full_points

    entity_words = set(w for s in entity for w in s.replace("-", " ").split())
    target_words = set(w for s in target for w in s.replace("-", " ").split())
    if entity_words & target_words:
        return partial_points
    return 0


def _business_model_score(entity_model: Optional[str], target_model: Optional[str]) -> int:
    if not entity_model or not target_model:
        return 0
    return 10 if entity_model.lower().strip() == target_model.lower().strip() else 0


def compute_overlap_score(
    entity_sectors: List[str],
    entity_countries: List[str],
    entity_stages: List[str],
    entity_business_model: Optional[str],
    target_sectors: List[str],
    target_countries: List[str],
    target_stages: List[str],
    target_business_model: Optional[str],
) -> int:
    """0-100 weighted overlap score: sector 40 / geo 30 / stage 20 / business model 10."""
    score = 0
    score += _list_overlap_score(entity_sectors, target_sectors, full_points=40, partial_points=20)
    score += _list_overlap_score(entity_countries, target_countries, full_points=30, partial_points=10)
    score += _list_overlap_score(entity_stages, target_stages, full_points=20, partial_points=8)
    score += _business_model_score(entity_business_model, target_business_model)
    return min(100, score)
