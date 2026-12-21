from phishtrace import limiter
from phishtrace.limiter import RateLimiter


def test_limit_counts_each_client_alone():
    limit = RateLimiter(limit=2, seconds=60)

    assert [limit.allow("a") for _ in range(3)] == [True, True, False]
    assert limit.allow("b")


def test_limit_starts_over_after_the_window(monkeypatch):
    now = 0.0
    monkeypatch.setattr(limiter.time, "monotonic", lambda: now)
    limit = RateLimiter(limit=1, seconds=60)
    assert limit.allow("a")
    assert not limit.allow("a")

    now = 60.0

    assert limit.allow("a")
