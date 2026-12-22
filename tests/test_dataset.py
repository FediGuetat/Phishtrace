import mailbox

import pytest

from phishtrace.dataset import (
    MAX_PER_SENDER,
    Sample,
    is_english,
    limit_per_sender,
    load_emails,
    organization,
    remove_duplicates,
)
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


def test_one_sender_cannot_flood_the_data():
    shop = [f"From: news@mail.shop.de\n\n{i}".encode() for i in range(50)]
    friend = b"From: a@friend.com\n\nhi"

    picked = limit_per_sender([*shop, friend])

    assert len(picked) == MAX_PER_SENDER + 1
    assert friend in picked


def test_organization_ignores_the_subdomain():
    assert organization("Shop <news@mail.shop.de>") == "shop.de"


def test_own_mail_keeps_only_english(tmp_path):
    path = tmp_path / "own.mbox"
    box = mailbox.mbox(path)
    box.add(b"From: a@shop.de\nSubject: en\n\nThank you for your order with us")
    box.add(b"From: b@laden.de\nSubject: de\n\nDie Ware ist mit der Post da")
    box.close()

    assert [email.subject for email in load_emails(path, is_own=True)] == ["en"]
    assert len(load_emails(path)) == 2


def test_french_is_not_english():
    assert not is_english("Votre colis est en attente pour vous")


def test_same_text_with_other_numbers_is_a_duplicate():
    samples = [
        _sample("Your case 1234 is open."),
        _sample("your case 98-765 is open"),
        _sample("Your account is closed."),
    ]

    assert remove_duplicates(samples) == [samples[0], samples[2]]
