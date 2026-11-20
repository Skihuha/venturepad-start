"""
Tests for Grounded Extractor and Span Check Service (Stages 3, 4, 5, 6)
"""
import pytest
from app.services.grounded_extractor import (
    verify_evidence_span,
    verify_extraction_spans,
    compute_cluster_hash,
)

SAMPLE_ARTICLE = """
Nairobi, Kenya — Today, Kenyan climate-tech startup Amini announced that it has closed 
a $2 million pre-seed funding round led by Pale Blue Dot, with participation from Superorganism.
The capital was secured using post-money SAFE agreements to scale environmental data collection across Africa.
"""


def test_verify_evidence_span_exact_match():
    quote = "$2 million pre-seed funding round"
    res = verify_evidence_span(SAMPLE_ARTICLE, quote)
    assert res.valid
    assert res.offset_found is not None


def test_verify_evidence_span_hallucination_fails():
    quote = "$15 million Series B round led by Sequoia"
    res = verify_evidence_span(SAMPLE_ARTICLE, quote)
    assert not res.valid
    assert "not found" in res.reason


def test_verify_extraction_spans_accepted():
    valid_extraction = {
        "schema_version": "extract_v1",
        "rounds": [
            {
                "company": {
                    "name": {
                        "value": "Amini",
                        "span": {"text": "Amini", "start": 57, "end": 62}
                    }
                },
                "total_amount": {
                    "amount_original": {
                        "value": 2000000.0,
                        "span": {"text": "$2 million", "start": 87, "end": 97}
                    }
                },
                "tickets": [
                    {
                        "investor_name": {
                            "value": "Pale Blue Dot",
                            "span": {"text": "Pale Blue Dot", "start": 130, "end": 143}
                        }
                    }
                ]
            }
        ]
    }
    res = verify_extraction_spans(SAMPLE_ARTICLE, valid_extraction)
    assert res.accepted
    assert len(res.passed_spans) == 3
    assert len(res.failed_spans) == 0


def test_verify_extraction_spans_critical_rejection():
    hallucinated_extraction = {
        "schema_version": "extract_v1",
        "rounds": [
            {
                "company": {
                    "name": {
                        "value": "Fictional Corp",
                        "span": {"text": "Fictional Corp", "start": 0, "end": 14}
                    }
                }
            }
        ]
    }
    res = verify_extraction_spans(SAMPLE_ARTICLE, hallucinated_extraction)
    assert not res.accepted
    assert "Critical span check failed" in res.rejection_reason


def test_compute_cluster_hash_grouping():
    # Two articles about the same round in the same month should have identical cluster hashes
    hash1 = compute_cluster_hash("Amini", "pre_seed", "2023-05-10")
    hash2 = compute_cluster_hash("Amini Ltd.", "Pre-Seed", "2023-05-22")
    assert hash1 == hash2
