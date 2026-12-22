import mailbox
import random
import re
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass
from email.parser import BytesHeaderParser
from email.utils import parseaddr
from pathlib import Path

from phishtrace.parser import ParsedEmail, parse_email

PHISHING = [
    "nazario/phishing0.mbox",
    "nazario/phishing1.mbox",
    "nazario/phishing2.mbox",
    "nazario/phishing-2020",
    "nazario/phishing-2021",
    "nazario/phishing-2022",
    "nazario/phishing-2023",
    "nazario/phishing-2024",
    "nazario/phishing-2025",
]
LEGITIMATE = [
    "spamassassin/easy_ham",
    "spamassassin/easy_ham_2",
    "spamassassin/hard_ham",
]
# modern mail from our own inbox, optional because it is private
OWN_MAIL = "own/*.mbox"
MAX_PER_SENDER = 30

COMMON_ENGLISH = {"the", "and", "you", "your", "for", "this", "with", "are", "have"}
COMMON_OTHER = {"und", "der", "die", "das", "nicht", "ist", "sie", "ihre", "mit"} | {
    "les",
    "des",
    "vous",
    "votre",
    "est",
    "une",
    "pour",
    "dans",
    "avec",
}


@dataclass
class Sample:
    email: ParsedEmail
    is_phishing: bool
    source: str


def load_dataset(root: Path) -> list[Sample]:
    own = [str(path.relative_to(root)) for path in sorted(root.glob(OWN_MAIL))]
    sources = PHISHING + LEGITIMATE + own
    # parsing is slow so every source gets its own process
    with ProcessPoolExecutor(max_workers=8) as pool:
        paths = [root / source for source in sources]
        loaded = pool.map(load_emails, paths, [path in own for path in sources])
        samples = [
            Sample(
                email,
                source in PHISHING,
                "own" if source in own else Path(source).stem,
            )
            for source, emails in zip(sources, loaded)
            for email in emails
        ]
    return remove_duplicates(samples)


def load_emails(path: Path, is_own: bool = False) -> list[ParsedEmail]:
    if not is_own:
        return [parse_email(raw) for raw in _read_raw(path)]
    emails = [parse_email(raw) for raw in limit_per_sender(_read_raw(path))]
    # we have no german or french phishing so the model would learn
    # that every german email is safe
    return [email for email in emails if is_english(email.body)]


def limit_per_sender(raw_emails: list[bytes]) -> list[bytes]:
    # one shop with a thousand newsletters would drown out all the others
    by_sender = defaultdict(list)
    for raw in raw_emails:
        header = str(BytesHeaderParser().parsebytes(raw).get("From", ""))
        by_sender[organization(header)].append(raw)
    pick = random.Random(42).sample
    return [
        raw
        for emails in by_sender.values()
        for raw in pick(emails, min(len(emails), MAX_PER_SENDER))
    ]


def organization(sender: str) -> str:
    # mail.shop.de and news.shop.de are the same shop
    domain = parseaddr(sender)[1].rpartition("@")[2].lower()
    return ".".join(domain.split(".")[-2:])


def is_english(text: str) -> bool:
    words = text.lower().split()
    english = sum(word in COMMON_ENGLISH for word in words)
    other = sum(word in COMMON_OTHER for word in words)
    return english >= other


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
