"""
Covers the new classification-field wiring in _compute_match_score: sub_vertical
as a sector refinement, business_model as a small bonus, and operating_countries
widening the geography check beyond the single primary country.
"""
from app.models.users import FounderProfile
from app.routers.investors import _compute_match_score


def _founder(**overrides) -> FounderProfile:
    defaults = dict(
        sector="Fintech",
        sub_vertical=None,
        business_model=None,
        stage="seed",
        country="Nigeria",
        operating_countries=[],
        investor_persona=None,
        founder_dna={},
    )
    defaults.update(overrides)
    return FounderProfile(**defaults)


def _investor(**overrides) -> dict:
    defaults = dict(
        sector_focus_json=["Fintech"],
        stage_focus=["Seed"],
        geography_focus=["Nigeria"],
        category="vcs",
        description="",
    )
    defaults.update(overrides)
    return defaults


def test_sub_vertical_adds_points_when_mentioned_in_thesis():
    investor = _investor(description="We back lending and credit startups across West Africa.")
    baseline = _compute_match_score(investor, _founder())
    with_sub_vertical = _compute_match_score(investor, _founder(sub_vertical="lending / credit"))
    assert with_sub_vertical > baseline


def test_business_model_adds_points_when_mentioned_in_thesis():
    investor = _investor(description="We invest exclusively in b2b saas companies.")
    baseline = _compute_match_score(investor, _founder())
    with_model = _compute_match_score(investor, _founder(business_model="b2b"))
    assert with_model > baseline


def test_operating_countries_widens_geography_match():
    # Founder is primarily based in Nigeria but also operates in Kenya — an
    # investor focused on Kenya only should now match on the secondary market.
    investor = _investor(geography_focus=["Kenya"])
    without_secondary = _compute_match_score(investor, _founder(country="Nigeria", operating_countries=[]))
    with_secondary = _compute_match_score(investor, _founder(country="Nigeria", operating_countries=["Kenya"]))
    assert with_secondary > without_secondary


def test_score_never_exceeds_100():
    investor = _investor(description="We back b2b lending and credit startups.")
    founder = _founder(sub_vertical="lending / credit", business_model="b2b", investor_persona="vc")
    score = _compute_match_score(investor, founder)
    assert score <= 100
