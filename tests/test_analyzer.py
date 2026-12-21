from pathlib import Path

import pytest

from phishtrace.analyzer import analyze

FIXTURES = Path(__file__).parent / "fixtures"


class FakeModel:
    def __init__(self, probability):
        self.probability = probability

    def predict_proba(self, emails):
        return [[1 - self.probability, self.probability] for _ in emails]


def test_rules_alone_can_raise_the_score():
    raw = (FIXTURES / "simple.eml").read_bytes()

    analysis = analyze(raw, FakeModel(0.1))

    assert analysis.level == "high"
    assert analysis.probability == pytest.approx(0.1)
    assert analysis.findings


def test_model_alone_can_raise_the_score():
    analysis = analyze(b"From: a@example.com\n\nHello", FakeModel(0.8))

    assert analysis.findings == []
    assert analysis.score == 80
    assert analysis.level == "high"
