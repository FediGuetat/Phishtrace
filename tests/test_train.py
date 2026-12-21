import joblib
import pytest

from phishtrace.dataset import Sample
from phishtrace.features import text_and_rule_features, text_features
from phishtrace.model import load_model, phishing_probability
from phishtrace.parser import parse_email
from phishtrace.train import (
    build_model,
    final_levels,
    find_campaigns,
    report,
    rules_predict,
    top_words,
)

PHISHING = "Please verify your bank account"
LEGITIMATE = "The meeting notes are on the wiki"


def _email(body):
    return parse_email(f"Subject: hello\n\n{body}".encode())


@pytest.fixture
def emails():
    return [_email(PHISHING)] * 6 + [_email(LEGITIMATE)] * 6


@pytest.fixture
def labels():
    return [True] * 6 + [False] * 6


@pytest.mark.parametrize("features", [text_features, text_and_rule_features])
def test_model_learns_the_difference(features, emails, labels):
    model = build_model(features()).fit(emails, labels)

    assert phishing_probability(model, _email(PHISHING)) > 0.5
    assert phishing_probability(model, _email(LEGITIMATE)) < 0.5


def test_saved_model_gives_the_same_answer(tmp_path, emails, labels):
    model = build_model(text_features()).fit(emails, labels)
    path = tmp_path / "model.joblib"
    joblib.dump(model, path)

    loaded = load_model(path)

    email = _email(PHISHING)
    assert phishing_probability(loaded, email) == phishing_probability(model, email)


def test_near_copies_are_one_campaign():
    emails = [
        _email("Paypal limited your account please confirm billing details Anna"),
        _email("Paypal limited your account please confirm billing details Peter"),
        _email("Lunch tomorrow near the office"),
    ]

    first, second, other = find_campaigns(emails)

    assert first == second
    assert first != other


def test_top_words_point_the_right_way(emails, labels):
    model = build_model(text_features()).fit(emails, labels)

    phishing, legitimate = top_words(model, count=4)

    assert "verify" in phishing
    assert "meeting" in legitimate


def test_final_levels_use_both_sides():
    bad_link = Sample(_email("http://192.168.1.1/login"), True, "phishing0")
    plain = Sample(_email(LEGITIMATE), False, "hard_ham")

    levels = final_levels([bad_link, plain, plain], [0.1, 0.1, 0.9])

    assert levels == ["medium", "low", "high"]


def test_rules_predict_and_report(capsys):
    phishing = Sample(_email("http://192.168.1.1/login"), True, "phishing0")
    real = Sample(_email(LEGITIMATE), False, "hard_ham")

    predicted = rules_predict([phishing, real])
    report("rules only", [phishing, real], predicted)

    assert predicted == [True, False]
    assert "precision 1.000  recall 1.000  hard ham flagged 0/1" in (
        capsys.readouterr().out
    )
