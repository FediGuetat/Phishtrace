import mailbox
import re
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass
from pathlib import Path

from phishtrace.parser import ParsedEmail, parse_email

PHISHING = [
    "nazario/phishing0.mbox",
    "nazario/phishing1.mbox",
    "nazario/phishing2.mbox",
]
LEGITIMATE = [
    "spamassassin/easy_ham",
    "spamassassin/easy_ham_2",
    "spamassassin/hard_ham",
]


@dataclass
class Sample:
    email: ParsedEmail
    is_phishing: bool
    source: str


def load_dataset(root: Path) -> list[Sample]:
    sources = PHISHING + LEGITIMATE
    # parsing is slow so every source gets its own process
    with ProcessPoolExecutor(max_workers=4) as pool:
        loaded = pool.map(load_emails, [root / source for source in sources])
        samples = [
            Sample(email, source in PHISHING, Path(source).stem)
            for source, emails in zip(sources, loaded)
            for email in emails
        ]
    return remove_duplicates(samples)


def load_emails(path: Path) -> list[ParsedEmail]:
    return [parse_email(raw) for raw in _read_raw(path)]


def remove_duplicates(samples: list[Sample]) -> list[Sample]:
    unique = {}
    for sample in samples:
        # same campaign with a new case number is still the same email
        key = letters_only(sample.email.body)
        unique.setdefault(key, sample)
    return list(unique.values())


def letters_only(text: str) -> str:
    return re.sub(r"[\W\d_]", "", text.lower())


def _read_raw(path: Path) -> list[bytes]:
    if path.is_dir():
        # cmds is a script that came with the archive not an email
        files = sorted(file for file in path.iterdir() if file.name != "cmds")
        return [file.read_bytes() for file in files]
    # mailbox creates a missing file by default instead of failing
    box = mailbox.mbox(path, create=False)
    return [box.get_bytes(key) for key in box.keys()]
