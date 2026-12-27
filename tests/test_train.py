from base64 import b64encode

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
    find_groups,
    report,
    report_sources,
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


@pytest.mark.parametrize("as_text", [False, True])
def test_saved_model_gives_the_same_answer(
    tmp_path, monkeypatch, emails, labels, as_text
):
    model = build_model(text_features()).fit(emails, labels)
    path = tmp_path / "model.joblib"
    joblib.dump(model, path)

    if as_text:
        text = tmp_path / "model.txt"
        text.write_bytes(b64encode(path.read_bytes()))
        monkeypatch.setenv("MODEL_BASE64_FILE", str(text))
        path.unlink()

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


def test_own_mail_is_grouped_by_sender():
    news = parse_email(b"From: a@news.shop.de\n\nBig winter sale today")
    order = parse_email(b"From: b@shop.de\n\nYour receipt number")
    samples = [
        Sample(news, False, "own"),
        Sample(_email(PHISHING), True, "phishing0"),
        Sample(order, False, "own"),
    ]

    assert find_groups(samples) == ["shop.de", "campaign 0", "shop.de"]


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


def test_report_sources_shows_each_source(capsys):
    own = Sample(_email(LEGITIMATE), False, "own")

    report_sources([own, own], ["low", "high"])

    assert "medium+ 0.500  high 0.500" in capsys.readouterr().out


def test_rules_predict_and_report(capsys):
    phishing = Sample(_email("http://192.168.1.1/login"), True, "phishing0")
    real = Sample(_email(LEGITIMATE), False, "hard_ham")

    predicted = rules_predict([phishing, real])
    report("rules only", [phishing, real], predicted)

    assert predicted == [True, False]
    assert "precision 1.000  recall 1.000  hard ham flagged 0/1" in (
        capsys.readouterr().out
    )
