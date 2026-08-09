from app.services.market_intel_matching import compute_overlap_score


def test_perfect_overlap_scores_100():
    score = compute_overlap_score(
        entity_sectors=["Fintech"], entity_countries=["Nigeria"], entity_stages=["Seed"],
        entity_business_model="B2B",
        target_sectors=["Fintech"], target_countries=["Nigeria"], target_stages=["Seed"],
        target_business_model="B2B",
    )
    assert score == 100


def test_no_overlap_scores_zero():
    score = compute_overlap_score(
        entity_sectors=["Fintech"], entity_countries=["Nigeria"], entity_stages=["Seed"],
        entity_business_model="B2B",
        target_sectors=["Agritech"], target_countries=["Kenya"], target_stages=["Series A"],
        target_business_model="B2C",
    )
    assert score == 0


def test_pan_africa_investor_counts_as_full_geo_match():
    score = compute_overlap_score(
        entity_sectors=[], entity_countries=["Nigeria"], entity_stages=[],
        entity_business_model=None,
        target_sectors=[], target_countries=["Pan-Africa"], target_stages=[],
        target_business_model=None,
    )
    assert score == 30  # full geography weight


def test_partial_word_overlap_scores_partial_credit():
    score = compute_overlap_score(
        entity_sectors=["Climate Tech"], entity_countries=[], entity_stages=[],
        entity_business_model=None,
        target_sectors=["Climate Fintech"], target_countries=[], target_stages=[],
        target_business_model=None,
    )
    assert score == 20  # shares the word "climate" -> partial sector credit


def test_missing_data_on_either_side_scores_zero_for_that_dimension():
    score = compute_overlap_score(
        entity_sectors=[], entity_countries=["Nigeria"], entity_stages=["Seed"],
        entity_business_model="B2B",
        target_sectors=["Fintech"], target_countries=["Nigeria"], target_stages=["Seed"],
        target_business_model="B2B",
    )
    # sector dimension contributes 0 since entity has no sectors set
    assert score == 30 + 20 + 10


def test_score_never_exceeds_100():
    score = compute_overlap_score(
        entity_sectors=["Fintech"], entity_countries=["Nigeria"], entity_stages=["Seed"],
        entity_business_model="B2B",
        target_sectors=["Fintech"], target_countries=["Nigeria"], target_stages=["Seed"],
        target_business_model="B2B",
    )
    assert score <= 100
