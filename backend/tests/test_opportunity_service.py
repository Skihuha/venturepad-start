"""
Test Suite for Opportunity Link Resolution and Provider Decoupling (Section 12)
Verifies:
1. Direct application form identification (Typeform, Google Forms, Apply portals)
2. Bare homepage rejection (never labeled as direct application endpoint)
3. Decoupling of publisher/aggregator from true capital provider
"""

import unittest
from app.services.opportunity_service import resolve_application_endpoint, process_discovered_opportunity


class TestOpportunityService(unittest.TestCase):

    def test_direct_portal_resolution(self):
        # Recognized portal
        res = resolve_application_endpoint("https://tefconnect.net/apply")
        self.assertTrue(res["is_direct"])
        self.assertEqual(res["endpoint_status"], "verified_direct")

        # Typeform
        res_tf = resolve_application_endpoint("https://form.typeform.com/to/abc12345")
        self.assertTrue(res_tf["is_direct"])

    def test_bare_homepage_rejection(self):
        # Section 12.5 acceptance rule: generic homepage is NEVER direct application link
        res = resolve_application_endpoint("https://tonyelumelufoundation.org")
        self.assertFalse(res["is_direct"])
        self.assertEqual(res["endpoint_status"], "generic_homepage")

        res_slash = resolve_application_endpoint("https://usaid.gov/")
        self.assertFalse(res_slash["is_direct"])

    def test_provider_vs_publisher_decoupling(self):
        # Section 12.2: Aggregator listing should not be confused with the grantmaker
        raw = {
            "name": "Africa Tech Fellowship Grant",
            "organization": "Jack Ma Foundation",
            "category": "grants",
            "website": "https://africabusinessheroes.org",
            "application_url": "https://africabusinessheroes.org/en/register",
            "is_equity_free": True
        }
        publisher_url = "https://disrupt-africa.com/2026/02/jack-ma-call"
        
        processed = process_discovered_opportunity(raw, publisher_url)

        self.assertEqual(processed["provider"]["name"], "Jack Ma Foundation")
        self.assertEqual(processed["publisher_source"]["publisher_domain"], "disrupt-africa.com")
        self.assertEqual(processed["publisher_source"]["role"], "publisher")
        self.assertTrue(processed["application_endpoint"]["is_direct"])


if __name__ == "__main__":
    unittest.main()
