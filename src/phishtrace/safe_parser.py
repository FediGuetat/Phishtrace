import pickle
import subprocess
import sys
from threading import Lock

from phishtrace.parser import ParsedEmail

# a normal email takes almost 4 seconds on a tiny free server
PARSE_SECONDS = 10
WAIT_SECONDS = 30
# more than double the biggest text in 5000 real emails
MAX_TEXT = 500_000
MAX_LINKS = 5_000


class UnreadableEmail(Exception):
    pass


class ServerBusy(Exception):
    pass


# two at once would share a slow cpu and both run out of time
one_at_a_time = Lock()


def parse_untrusted(raw: bytes, seconds: float = PARSE_SECONDS) -> ParsedEmail:
    # a few kb of broken html can keep an older python busy for minutes
    # a thread cant be stopped but a process can
    command = [sys.executable, "-m", "phishtrace.parse_worker"]
    if not one_at_a_time.acquire(timeout=WAIT_SECONDS):
        raise ServerBusy
    try:
        worker = subprocess.run(
            command, input=raw, capture_output=True, timeout=seconds, check=True
        )
    except subprocess.SubprocessError as error:
        raise UnreadableEmail from error
    finally:
        one_at_a_time.release()

    email = pickle.loads(worker.stdout)
    # refuse instead of cutting or an attacker hides the bad part at the end
    if len(email.subject) + len(email.body) > MAX_TEXT or len(email.links) > MAX_LINKS:
        raise UnreadableEmail("too much text")
    return email
