from pathlib import Path

import pytest

from phishtrace.analyzer import analyze, analyze_link
from phishtrace.parser import parse_email

FIXTURES = Path(__file__).parent / "fixtures"


class FakeModel:
    def __init__(self, probability):
        self.probability = probability

    def predict_proba(self, emails):
        return [[1 - self.probability, self.probability] for _ in emails]


def test_rules_alone_can_raise_the_score():
    email = parse_email((FIXTURES / "simple.eml").read_bytes())

    analysis = analyze(email, FakeModel(0.1))

    assert analysis.level == "high"
    assert analysis.probability == pytest.approx(0.1)
    assert analysis.findings


def test_model_alone_can_raise_the_score():
    email = parse_email(b"From: a@example.com\n\nHello")

    analysis = analyze(email, FakeModel(0.8))

    assert analysis.findings == []
    assert analysis.score == 80
    assert analysis.level == "high"


def test_link_with_two_tricks_scores_both():
    analysis = analyze_link("http://support@paypa1.com/login")

    names = [finding.name for finding in analysis.findings]
    assert names == ["suspicious_url", "lookalike_domain"]
    assert analysis.level == "high"


def test_normal_link_is_low():
    assert analyze_link("www.paypal.com").level == "low"
