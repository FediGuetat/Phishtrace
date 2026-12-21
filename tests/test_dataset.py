import mailbox

import pytest

from phishtrace.dataset import Sample, load_emails, remove_duplicates
from phishtrace.parser import parse_email


def _sample(body, is_phishing=True):
    raw = f"Subject: test\n\n{body}".encode()
    return Sample(parse_email(raw), is_phishing, "test")


def test_load_folder_skips_the_cmds_file(tmp_path):
    (tmp_path / "0001.abc").write_bytes(b"Subject: first\n\nhello")
    (tmp_path / "0002.def").write_bytes(b"Subject: second\n\nhello")
    (tmp_path / "cmds").write_bytes(b"mv 1 0001.abc")

    emails = load_emails(tmp_path)

    assert [email.subject for email in emails] == ["first", "second"]


def test_load_mbox(tmp_path):
    path = tmp_path / "phishing.mbox"
    box = mailbox.mbox(path)
    box.add(b"Subject: first\n\nhello")
    box.add(b"Subject: second\n\nhello")
    box.close()

    emails = load_emails(path)

    assert [email.subject for email in emails] == ["first", "second"]


def test_missing_mbox_fails_loudly(tmp_path):
    path = tmp_path / "missing.mbox"

    with pytest.raises(mailbox.NoSuchMailboxError):
        load_emails(path)
    assert not path.exists()


def test_same_text_with_other_numbers_is_a_duplicate():
    samples = [
        _sample("Your case 1234 is open."),
        _sample("your case 98-765 is open"),
        _sample("Your account is closed."),
    ]

    assert remove_duplicates(samples) == [samples[0], samples[2]]
