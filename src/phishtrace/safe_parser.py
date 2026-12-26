import pickle
import subprocess
import sys

from phishtrace.parser import ParsedEmail

PARSE_SECONDS = 5
# more than double the biggest text in 5000 real emails
MAX_TEXT = 500_000
MAX_LINKS = 5_000


class UnreadableEmail(Exception):
    pass


def parse_untrusted(raw: bytes, seconds: float = PARSE_SECONDS) -> ParsedEmail:
    # a few kb of broken html can keep an older python busy for minutes
    # a thread cant be stopped but a process can
    command = [sys.executable, "-m", "phishtrace.parse_worker"]
    try:
        worker = subprocess.run(
            command, input=raw, capture_output=True, timeout=seconds, check=True
        )
    except subprocess.SubprocessError as error:
        raise UnreadableEmail from error

    email = pickle.loads(worker.stdout)
    # refuse instead of cutting or an attacker hides the bad part at the end
    if len(email.subject) + len(email.body) > MAX_TEXT or len(email.links) > MAX_LINKS:
        raise UnreadableEmail("too much text")
    return email
