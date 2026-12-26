from pathlib import Path

import pytest

from phishtrace.parser import parse_email
from phishtrace.safe_parser import MAX_TEXT, UnreadableEmail, parse_untrusted

FIXTURES = Path(__file__).parent / "fixtures"


def test_gives_the_same_result_as_the_normal_parser():
    raw = (FIXTURES / "simple.eml").read_bytes()

    assert parse_untrusted(raw) == parse_email(raw)


def test_slow_email_is_stopped():
    # no process starts this fast so every email is too slow here
    with pytest.raises(UnreadableEmail):
        parse_untrusted(b"\n\nhello", seconds=0.001)


@pytest.mark.parametrize(
    "raw",
    [
        b"From: " + b"(" * 10_000 + b"\n\nx",
        b"\n\n" + b"a" * (MAX_TEXT + 1),
        b"\n\n" + b"http://a.b " * 6_000,
    ],
    ids=["crash", "text", "links"],
)
def test_crashing_or_huge_email_is_refused(raw):
    with pytest.raises(UnreadableEmail):
        parse_untrusted(raw)
