"""
Covers the hybrid investor verification logic: personal email domains must be
rejected outright, and a work-email domain that matches an existing
InvestorListing's website should be recognized as a match.
"""
from app.routers.investor import _email_domain, _url_domain, PERSONAL_EMAIL_DOMAINS


def test_email_domain_extracts_lowercase_domain():
    assert _email_domain("Jane@SequoiaCap.com") == "sequoiacap.com"


def test_email_domain_handles_missing_at():
    assert _email_domain("not-an-email") == "not-an-email"


def test_personal_domains_are_flagged():
    for personal in ["gmail.com", "yahoo.com", "outlook.com", "icloud.com"]:
        assert _email_domain(f"someone@{personal}") in PERSONAL_EMAIL_DOMAINS


def test_work_domain_is_not_flagged_as_personal():
    assert _email_domain("jane@sequoiacap.com") not in PERSONAL_EMAIL_DOMAINS


def test_url_domain_strips_protocol_and_www():
    assert _url_domain("https://www.sequoiacap.com/") == "sequoiacap.com"
    assert _url_domain("http://sequoiacap.com") == "sequoiacap.com"
    assert _url_domain("sequoiacap.com") == "sequoiacap.com"


def test_url_domain_strips_path_and_query():
    assert _url_domain("https://www.novastarventures.com/team/jane") == "novastarventures.com"
    assert _url_domain("https://fund.com?utm_source=x") == "fund.com"


def test_url_domain_handles_empty():
    assert _url_domain("") == ""
    assert _url_domain(None) == ""


def test_email_and_listing_domain_match():
    email_domain = _email_domain("jane@novastarventures.com")
    listing_domain = _url_domain("https://www.novastarventures.com")
    assert email_domain == listing_domain
