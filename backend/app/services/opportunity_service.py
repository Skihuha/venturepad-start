"""
VenturePrep Opportunity Provider Ingestion & Link Resolution (v2.0)
Implements Section 12:
- Loop A: Opportunity source -> listed opportunities -> Provider registry
- Loop B: Organization registry -> official organization channels -> opportunities
- Distinguishes Provider (organization) from Source/Publisher (directory/media)
- Direct Application Link Resolution: validates direct form/portal vs bare homepage
- Category-aware (grants, accelerators, angels, vc pitch calls)
"""

import re
import uuid
from typing import Dict, Any, List, Optional
from urllib.parse import urlparse


DIRECT_APPLICATION_DOMAINS = {
    "airtable.com",
    "typeform.com",
    "forms.gle",
    "docs.google.com",
    "f6s.com",
    "submittable.com",
    "gust.com",
    "notion.site",
    "jotform.com",
    "tally.so",
    "apply.",
    "lever.co",
    "greenhouse.io",
    "slideroom.com",
    "smapply.io",
    "openpitch.com",
    "tefconnect.net"
}

APPLICATION_KEYWORDS = {
    "apply",
    "application",
    "cohort",
    "fellowship",
    "grant",
    "intake",
    "register",
    "submit",
    "pitch",
    "form",
}


def resolve_application_endpoint(url: Optional[str]) -> Dict[str, Any]:
    """
    Section 12.5: Application-link resolution.
    Determines whether a candidate URL is a verified direct application endpoint,
    a generic homepage, or needs human review.
    """
    if not url or not url.strip():
        return {
            "is_direct": False,
            "endpoint_status": "not_found",
            "url": None,
            "reason": "empty_url"
        }

    raw = url.strip()
    if raw in ("#", "/", "null", "None"):
        return {
            "is_direct": False,
            "endpoint_status": "not_found",
            "url": None,
            "reason": "invalid_placeholder"
        }

    try:
        parsed = urlparse(raw if raw.startswith("http") else f"https://{raw}")
        hostname = (parsed.hostname or "").lower().replace("www.", "")
        path = (parsed.path or "").lower().rstrip("/")
        query = (parsed.query or "").lower()
        full_path = f"{path}?{query}" if query else path

        # 1. Recognized external application portals
        if any(portal in hostname for portal in DIRECT_APPLICATION_DOMAINS):
            return {
                "is_direct": True,
                "endpoint_status": "verified_direct",
                "url": raw,
                "reason": f"portal_domain:{hostname}"
            }

        # 2. Reject bare homepages
        if not path or path in ("/", "/index.html", "/home", "/about", "/about-us"):
            return {
                "is_direct": False,
                "endpoint_status": "generic_homepage",
                "url": raw,
                "reason": "bare_homepage"
            }

        # 3. Direct path keywords
        if any(kw in path or kw in query for kw in APPLICATION_KEYWORDS):
            return {
                "is_direct": True,
                "endpoint_status": "verified_direct",
                "url": raw,
                "reason": "application_keyword_match"
            }

        # 4. Deep multi-level path (e.g. /programs/fall-cohort-2026)
        segments = [s for s in path.split("/") if s]
        if len(segments) >= 2:
            return {
                "is_direct": True,
                "endpoint_status": "verified_direct",
                "url": raw,
                "reason": "deep_program_path"
            }

        return {
            "is_direct": False,
            "endpoint_status": "needs_review",
            "url": raw,
            "reason": "shallow_unrecognized_path"
        }

    except Exception as e:
        return {
            "is_direct": False,
            "endpoint_status": "error",
            "url": raw,
            "reason": str(e)
        }


def process_discovered_opportunity(
    raw_item: Dict[str, Any],
    source_publisher_url: str,
) -> Dict[str, Any]:
    """
    Ingests an opportunity listing and decouples publisher source from genuine provider.
    Sections 12.2 & 12.3.
    """
    provider_name = raw_item.get("organization") or raw_item.get("provider_name")
    publisher_domain = urlparse(source_publisher_url).netloc

    app_resolution = resolve_application_endpoint(raw_item.get("application_url"))

    # Canonical decoupled structure
    return {
        "opportunity_title": raw_item.get("name") or raw_item.get("title"),
        "category": raw_item.get("category", "grants"),  # grants, accelerators, angels, vcs
        "provider": {
            "name": provider_name,
            "official_website": raw_item.get("website"),
        },
        "publisher_source": {
            "source_url": source_publisher_url,
            "publisher_domain": publisher_domain,
            "role": "publisher" if publisher_domain not in (raw_item.get("website") or "") else "official_channel"
        },
        "application_endpoint": app_resolution,
        "eligibility_criteria": raw_item.get("eligibility_criteria"),
        "deadline": raw_item.get("deadline"),
        "is_rolling": raw_item.get("is_rolling", False),
        "amount_display": raw_item.get("amount_display"),
        "is_equity_free": raw_item.get("is_equity_free", False),
        "geography_focus": raw_item.get("geography_focus", ["Pan-Africa"]),
        "status": "open" if not raw_item.get("deadline") or raw_item.get("is_rolling") else "upcoming"
    }
