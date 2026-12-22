import time

from phishtrace.features import clean_text, rule_severities, text_features
from phishtrace.parser import parse_email


def _email(body, subject="Hi"):
    return parse_email(f"Subject: {subject}\n\n{body}".encode())


def test_clean_text_hides_urls_and_addresses():
    email = _email("Mail bob@monkey.org or open http://evil.ru/login now")

    text = clean_text(email)

    assert "someaddress" in text
    assert "someurl" in text
    assert "monkey" not in text
    assert "evil" not in text


def test_clean_text_includes_the_subject():
    assert "urgent" in clean_text(_email("hello", subject="URGENT"))


def test_clean_text_hides_the_owner_name():
    text = clean_text(_email("DearFedi, your parcel is here fediguetat99"))

    assert "fedi" not in text
    assert "parcel" in text


def test_rule_severities_keeps_the_worst_per_rule():
    email = _email("open https://bit.ly/x or http://192.168.1.1/login")

    assert rule_severities(email) == {"suspicious_url": 3}


def test_vocabulary_has_no_numbers_or_dataset_names():
    emails = [_email("Dear jose verify account 2002")] * 5

    vectorizer = text_features().fit(emails)

    assert set(vectorizer.get_feature_names_out()) == {"dear", "verify", "account"}


def test_clean_text_is_fast_on_one_long_word():
    # this took minutes when the pattern could start inside a word
    started = time.perf_counter()

    clean_text(_email("a" * 100_000))

    assert time.perf_counter() - started < 5
