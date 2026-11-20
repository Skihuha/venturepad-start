"""
Test Suite for Milestone M1 Decision Card & Coverage Ledger
Verifies:
1. Honest labeling: 'last observed deployment' and sample size n
2. Correct median/quartiles when n >= 5 and warning when n < 5
3. Coverage ledger calculation
"""

import unittest
from datetime import date
from app.services.decision_card_service import generate_decision_card


class TestDecisionCardService(unittest.TestCase):

    def test_decision_card_generation_with_small_sample(self):
        # Small sample (3 tickets) -> warning should be triggered
        investor = {"name": "Novastar Ventures", "org_type": "vc", "hq_country": "Kenya"}
        funds = [{"name": "Fund II", "status": "deploying", "vintage": 2018}]
        tickets = [
            {"amount_usd": 250_000.0, "instrument_type": "safe", "role": "lead", "event_date": date(2023, 1, 15)},
            {"amount_usd": 400_000.0, "instrument_type": "safe", "role": "lead", "event_date": date(2023, 8, 20)},
            {"amount_usd": None, "instrument_type": "grant", "role": "participant", "event_date": date(2024, 2, 10)}
        ]
        context = {"stage": "pre_seed", "sector": "Fintech"}

        card = generate_decision_card(investor, funds, tickets, context)

        # Check honest label
        self.assertEqual(card["when"]["last_observed_deployment"], "2024-02-10")
        
        # Check coverage ledger
        self.assertEqual(card["coverage_ledger"]["observed_transactions_n"], 3)
        self.assertEqual(card["coverage_ledger"]["with_amount_n"], 2)
        self.assertEqual(card["coverage_ledger"]["summary_label"], "3 observed deals (2 with disclosed amounts)")

        # Check sample size threshold behavior (n < 5 means warning rather than statistical aggregate)
        self.assertIsNotNone(card["benchmark"]["disclosure_warning"])
        self.assertIsNone(card["benchmark"]["median_usd"])

    def test_decision_card_generation_with_sufficient_sample(self):
        # 6 tickets with disclosed amounts
        investor = {"name": "Antler East Africa", "org_type": "accelerator", "hq_country": "Kenya"}
        funds = [{"name": "Antler Fund I", "status": "deploying", "vintage": 2021}]
        tickets = [
            {"amount_usd": 100_000.0, "instrument_type": "safe", "role": "lead", "event_date": date(2022, 1, 1)},
            {"amount_usd": 150_000.0, "instrument_type": "safe", "role": "lead", "event_date": date(2022, 6, 1)},
            {"amount_usd": 150_000.0, "instrument_type": "safe", "role": "lead", "event_date": date(2023, 1, 1)},
            {"amount_usd": 150_000.0, "instrument_type": "safe", "role": "lead", "event_date": date(2023, 7, 1)},
            {"amount_usd": 200_000.0, "instrument_type": "safe", "role": "lead", "event_date": date(2024, 1, 1)},
            {"amount_usd": 250_000.0, "instrument_type": "safe", "role": "lead", "event_date": date(2024, 6, 1)}
        ]
        context = {"stage": "pre_seed", "sector": "B2B"}

        card = generate_decision_card(investor, funds, tickets, context)

        # Check median calculation
        self.assertEqual(card["benchmark"]["sample_size_n"], 6)
        self.assertEqual(card["benchmark"]["median_usd"], 150_000.0)
        self.assertIsNone(card["benchmark"]["disclosure_warning"])


if __name__ == "__main__":
    unittest.main()
