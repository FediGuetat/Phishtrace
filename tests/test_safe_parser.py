from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest

from phishtrace import safe_parser
from phishtrace.parser import parse_email
from phishtrace.safe_parser import (
    MAX_TEXT,
    ServerBusy,
    UnreadableEmail,
    parse_untrusted,
)

FIXTURES = Path(__file__).parent / "fixtures"


def test_gives_the_same_result_as_the_normal_parser():
    raw = (FIXTURES / "simple.eml").read_bytes()

    assert parse_untrusted(raw) == parse_email(raw)


def test_slow_email_is_stopped():
    # no process starts this fast so every email is too slow here
    with pytest.raises(UnreadableEmail):
        parse_untrusted(b"\n\nhello", seconds=0.001)


def test_emails_are_parsed_one_after_the_other(monkeypatch):
    real_run, running, most = safe_parser.subprocess.run, [], []

    def run(*args, **options):
        running.append(1)
        most.append(len(running))
        try:
            return real_run(*args, **options)
        finally:
            running.pop()

    monkeypatch.setattr(safe_parser.subprocess, "run", run)
    with ThreadPoolExecutor(3) as pool:
        emails = list(pool.map(parse_untrusted, [b"\n\none", b"\n\ntwo", b"\n\nthree"]))

    assert [email.body.strip() for email in emails] == ["one", "two", "three"]
    assert max(most) == 1


def test_waiting_too_long_is_refused(monkeypatch):
    monkeypatch.setattr(safe_parser, "WAIT_SECONDS", 0.01)

    with safe_parser.one_at_a_time, pytest.raises(ServerBusy):
        parse_untrusted(b"\n\nhello")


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
