import time
from collections import Counter
from threading import Lock


class RateLimiter:
    def __init__(self, limit: int, seconds: float) -> None:
        self.limit = limit
        self.seconds = seconds
        self.started = time.monotonic()
        self.counts = Counter()
        self.lock = Lock()

    def allow(self, key: str) -> bool:
        with self.lock:
            # starting over also stops the counter from growing forever
            if time.monotonic() - self.started >= self.seconds:
                self.started = time.monotonic()
                self.counts.clear()
            self.counts[key] += 1
            return self.counts[key] <= self.limit
