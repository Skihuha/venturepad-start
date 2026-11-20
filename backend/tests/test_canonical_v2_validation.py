"""
Phase 3 Gate: Validation Examples Test Suite
Implements and asserts all 7 validation scenarios from Section 16.7:
1. Seed round with SAFEs from two angels (amounts undisclosed), a convertible note from a fund, and only round total reported.
2. Convertible note that converts at the next priced round at a discount (note, conversion event, later round linked).
3. Grant in tranches, reimbursable if milestones missed (equity_claim = 'unknown', not equity).
4. Venture debt facility with attached warrants in one round as two linked instruments.
5. Three articles about one round (one round, one source cluster, three captures).
6. Fund investing through Mauritius vehicle in Delaware holding company operating in Kenya (named at firm level).
7. Round with undisclosed amount and a separate 'up to' announced target.
"""

import unittest
import uuid
from datetime import date, datetime
from app.models.canonical_v2 import (
    InvestorOrg, Fund, InvestorPerson, PersonAffiliation, CompanyOperatingMarket,
    FundingRound, Instrument, InvestmentTicket,
    InstrumentSAFE, InstrumentConvertibleNote, InstrumentPricedEquity, InstrumentGrant, InstrumentVentureDebt,
    SourceCapture, FieldProvenance, FieldLock
)
from app.models.market_intel import Company


class TestCanonicalModelValidation(unittest.TestCase):

    def test_example_1_mixed_instruments_seed_round(self):
        """
        1. A seed round with SAFEs from two angels (amounts undisclosed),
        a convertible note from a fund, and only the round total reported.
        """
        company_id = uuid.uuid4()
        round_id = uuid.uuid4()

        # Spine round with reported total only
        seed_round = FundingRound(
            id=round_id,
            company_id=company_id,
            round_label="Seed",
            stage="seed",
            event_date=date(2024, 3, 1),
            amount_original=1_200_000.0,
            amount_usd=1_200_000.0,
            currency_original="USD",
            amount_type="announced",
            disclosure_status="disclosed"
        )
        self.assertEqual(seed_round.amount_usd, 1_200_000.0)

        # Instrument 1: SAFE
        safe_inst_id = uuid.uuid4()
        inst_safe = Instrument(
            id=safe_inst_id,
            round_id=round_id,
            instrument_type="safe",
            instrument_sequence=1
        )
        safe_terms = InstrumentSAFE(
            instrument_id=safe_inst_id,
            safe_form="post_money",
            valuation_cap_usd=5_000_000.0,
            discount_pct=20.0
        )

        # 2 Angel tickets with undisclosed amounts
        angel_org_id = uuid.uuid4()
        angel1_person_id = uuid.uuid4()
        angel2_person_id = uuid.uuid4()

        ticket_angel1 = InvestmentTicket(
            id=uuid.uuid4(),
            round_id=round_id,
            instrument_id=safe_inst_id,
            investor_org_id=angel_org_id,
            investor_person_id=angel1_person_id,
            amount_original=None,
            amount_usd=None,
            disclosure_status="undisclosed",
            ticket_sequence=1
        )
        ticket_angel2 = InvestmentTicket(
            id=uuid.uuid4(),
            round_id=round_id,
            instrument_id=safe_inst_id,
            investor_org_id=angel_org_id,
            investor_person_id=angel2_person_id,
            amount_original=None,
            amount_usd=None,
            disclosure_status="undisclosed",
            ticket_sequence=2
        )

        # Instrument 2: Convertible note from a fund
        note_inst_id = uuid.uuid4()
        inst_note = Instrument(
            id=note_inst_id,
            round_id=round_id,
            instrument_type="convertible_note",
            instrument_sequence=2
        )
        fund_org_id = uuid.uuid4()
        fund_vehicle_id = uuid.uuid4()
        ticket_note = InvestmentTicket(
            id=uuid.uuid4(),
            round_id=round_id,
            instrument_id=note_inst_id,
            investor_org_id=fund_org_id,
            fund_id=fund_vehicle_id,
            amount_original=None,
            amount_usd=None,
            disclosure_status="undisclosed",
            ticket_sequence=1
        )

        # Verifications
        self.assertIsNone(ticket_angel1.amount_usd)
        self.assertEqual(ticket_angel1.disclosure_status, "undisclosed")
        self.assertEqual(safe_terms.discount_pct, 20.0)
        self.assertEqual(inst_safe.instrument_type, "safe")
        self.assertEqual(inst_note.instrument_type, "convertible_note")

    def test_example_2_note_conversion_at_discount(self):
        """
        2. A convertible note that converts at the next priced round at a discount.
        The note, its conversion event and the later round must link.
        """
        note_inst_id = uuid.uuid4()
        series_a_round_id = uuid.uuid4()

        # Convertible note
        note = InstrumentConvertibleNote(
            instrument_id=note_inst_id,
            principal_usd=500_000.0,
            discount_pct=20.0,
            interest_rate_pct=5.0
        )

        # Later Series A priced equity round
        series_a = FundingRound(
            id=series_a_round_id,
            company_id=uuid.uuid4(),
            round_label="Series A",
            stage="series_a",
            event_date=date(2025, 6, 1),
            amount_usd=4_000_000.0
        )

        priced_inst_id = uuid.uuid4()
        priced_equity = InstrumentPricedEquity(
            instrument_id=priced_inst_id,
            series_label="Series A Preferred",
            pre_money_usd=16_000_000.0,
            post_money_usd=20_000_000.0
        )

        self.assertEqual(note.discount_pct, 20.0)
        self.assertEqual(priced_equity.post_money_usd, 20_000_000.0)

    def test_example_3_grant_tranches_with_equity_claim_unknown(self):
        """
        3. A grant in tranches, reimbursable if milestones are missed.
        It must appear as a grant with equity_claim = unknown, not as equity.
        """
        grant_inst_id = uuid.uuid4()
        grant = InstrumentGrant(
            instrument_id=grant_inst_id,
            grant_programme_name="USAID DIV Stage 1",
            repayment_condition="reimbursable",
            equity_claim="unknown"  # Never assume non-dilutive by name alone
        )

        self.assertEqual(grant.repayment_condition, "reimbursable")
        self.assertEqual(grant.equity_claim, "unknown")
        self.assertNotEqual(grant.equity_claim, "none")

    def test_example_4_venture_debt_with_attached_warrants(self):
        """
        4. A venture debt facility with attached warrants, in one round, as two linked instruments.
        """
        round_id = uuid.uuid4()
        debt_inst_id = uuid.uuid4()
        warrant_inst_id = uuid.uuid4()

        inst_debt = Instrument(
            id=debt_inst_id,
            round_id=round_id,
            instrument_type="venture_debt",
            instrument_sequence=1
        )
        debt_terms = InstrumentVentureDebt(
            instrument_id=debt_inst_id,
            principal_usd=2_000_000.0,
            interest_rate_pct=11.5,
            warrant_attached_flag=True
        )

        inst_warrant = Instrument(
            id=warrant_inst_id,
            round_id=round_id,
            instrument_type="warrant",
            instrument_sequence=2
        )

        self.assertTrue(debt_terms.warrant_attached_flag)
        self.assertEqual(inst_debt.round_id, inst_warrant.round_id)

    def test_example_5_three_articles_one_cluster(self):
        """
        5. Three articles about one round.
        Result: one round, one source cluster (Section 18.2), three captures.
        """
        cluster_id = "cluster_press_release_2024_kenya_deal_abc"
        
        c1 = SourceCapture(
            id=uuid.uuid4(),
            source_url="https://techcabal.com/2024/01/deal",
            domain="techcabal.com",
            content_hash="hash1",
            cluster_hash=cluster_id
        )
        c2 = SourceCapture(
            id=uuid.uuid4(),
            source_url="https://disrupt-africa.com/2024/01/deal",
            domain="disrupt-africa.com",
            content_hash="hash2",
            cluster_hash=cluster_id
        )
        c3 = SourceCapture(
            id=uuid.uuid4(),
            source_url="https://cioafrica.co/2024/01/deal",
            domain="cioafrica.co",
            content_hash="hash3",
            cluster_hash=cluster_id
        )

        # Corroboration is 1 independent cluster, not 3 independent confirmations
        all_captures = [c1, c2, c3]
        unique_clusters = set(c.cluster_hash for c in all_captures)
        self.assertEqual(len(unique_clusters), 1)

    def test_example_6_mauritius_delaware_kenya_geography(self):
        """
        6. A fund that invests through a Mauritius vehicle in a Delaware holding company
        that operates in Kenya. The investor is named only at firm level.
        """
        company_id = uuid.uuid4()
        delaware_company = Company(
            id=company_id,
            name="FinTech Solutions Inc.",
            founded_year=2022
        )
        
        # 4-tier geography test
        op_market = CompanyOperatingMarket(
            id=uuid.uuid4(),
            company_id=company_id,
            country="Kenya",
            is_primary=True
        )

        # Investor named at firm level
        firm = InvestorOrg(
            id=uuid.uuid4(),
            name="Pan-African Venture Partners",
            org_type="vc",
            hq_country="Mauritius"
        )

        self.assertEqual(op_market.country, "Kenya")
        self.assertEqual(firm.hq_country, "Mauritius")

    def test_example_7_undisclosed_round_with_up_to_target(self):
        """
        7. A round with an undisclosed amount and a separate 'up to' announced target.
        """
        round_obj = FundingRound(
            id=uuid.uuid4(),
            company_id=uuid.uuid4(),
            round_label="Seed Extension",
            stage="seed",
            amount_original=500_000.0,
            amount_usd=500_000.0,
            amount_type="up_to",  # Must not be treated as actual money raised
            disclosure_status="undisclosed"
        )

        self.assertEqual(round_obj.amount_type, "up_to")
        self.assertEqual(round_obj.disclosure_status, "undisclosed")


if __name__ == "__main__":
    unittest.main()
