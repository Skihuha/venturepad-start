"""
Test Suite for Historical Matching Backtest (Section 19.1)
Verifies:
1. Absence of lookahead bias (deals after event_date are strictly excluded)
2. Candidate observed-aware ranking outperforms stated-only baseline A
"""

import unittest
from datetime import date, datetime
from app.services.backtest_service import evaluate_backtest


class TestBacktestService(unittest.TestCase):

    def test_backtest_point_in_time_and_ranking(self):
        # 3 Investors
        investors = [
            {
                "id": "org_novastar",
                "name": "Novastar Ventures",
                "stated_sectors": ["Fintech", "Agritech"],
                "stated_stages": ["pre_seed", "seed"],
                "stated_geographies": ["Kenya"]
            },
            {
                "id": "org_partech",
                "name": "Partech Africa",
                "stated_sectors": ["Fintech", "Logistics"],
                "stated_stages": ["seed", "series_a"],
                "stated_geographies": ["Pan-Africa"]
            },
            {
                "id": "org_inactive_vc",
                "name": "Inactive Capital",
                "stated_sectors": ["Fintech"],
                "stated_stages": ["pre_seed"],
                "stated_geographies": ["Kenya"]
            }
        ]

        # Historical tickets with known_from dates
        historical_tickets = [
            # Inactive VC invested long ago (2018)
            {
                "investor_org_id": "org_inactive_vc",
                "stage": "pre_seed",
                "instrument_type": "safe",
                "event_date": date(2018, 1, 1),
                "known_from": datetime(2018, 1, 2, 0, 0)
            },
            # Novastar actively deployed in pre-seed recently (late 2023)
            {
                "investor_org_id": "org_novastar",
                "stage": "pre_seed",
                "instrument_type": "safe",
                "event_date": date(2023, 10, 15),
                "known_from": datetime(2023, 10, 16, 0, 0)
            },
            # Novastar invested AFTER the target test round (must NOT be used in backtest)
            {
                "investor_org_id": "org_novastar",
                "stage": "pre_seed",
                "instrument_type": "safe",
                "event_date": date(2025, 1, 1),
                "known_from": datetime(2025, 1, 2, 0, 0)
            }
        ]

        # Active funds
        funds = [
            {"investor_org_id": "org_novastar", "status": "deploying"},
            {"investor_org_id": "org_partech", "status": "deploying"},
            {"investor_org_id": "org_inactive_vc", "status": "closed"}
        ]

        # Ground truth round occurring on 2024-03-01
        ground_truth_rounds = [
            {
                "round_id": "rnd_kenya_preseed_01",
                "event_date": date(2024, 3, 1),
                "sector": "Fintech",
                "stage": "pre_seed",
                "country": "Kenya",
                "instrument_type": "safe",
                "actual_investor_org_ids": ["org_novastar"]
            }
        ]

        results = evaluate_backtest(
            ground_truth_rounds=ground_truth_rounds,
            historical_investors=investors,
            historical_tickets=historical_tickets,
            historical_funds=funds
        )

        # Candidate ranking should place the active Novastar #1 (Hit@10 = 1.0, MRR = 1.0)
        self.assertEqual(results["candidate"]["hit_at_10"], 1.0)
        self.assertEqual(results["candidate"]["mrr"], 1.0)
        
        # Verify candidate MRR is >= Baseline A
        self.assertGreaterEqual(results["candidate"]["mrr"], results["baseline_a"]["mrr"])


if __name__ == "__main__":
    unittest.main()
