from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from phishtrace import api, safe_parser
from phishtrace.explainer import Explanation
from phishtrace.limiter import RateLimiter

RAW = (Path(__file__).parent / "fixtures" / "simple.eml").read_bytes()
ANSWER = Explanation(summary="Looks bad.", reasons=["Fake name."], advice="Delete it.")


class FakeModel:
    def predict_proba(self, emails):
        return [[0.9, 0.1] for _ in emails]


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(api, "load_model", FakeModel)
    monkeypatch.setattr(api, "make_client", lambda: "fake llm")
    monkeypatch.setattr(api, "explain", lambda llm, analysis: ANSWER)
    monkeypatch.setattr(api, "requests_per_client", RateLimiter(20, 60))
    monkeypatch.setattr(api, "explanations_per_day", RateLimiter(1, 60))
    with TestClient(api.app) as client:
        yield client


def test_health(client):
    assert client.get("/health").json() == {"status": "ok"}


def test_analyze_returns_the_full_result(client):
    result = client.post("/analyze", content=RAW).json()

    assert result["level"] == "high"
    assert result["probability"] == 0.1
    assert result["verified_sender"] is False
    assert "paypa1-security.com" in result["sender"]
    assert result["findings"][0].keys() == {"name", "severity", "detail"}
    assert "high" in [finding["severity"] for finding in result["findings"]]


def test_explanation_only_when_asked_and_within_the_daily_limit(client):
    url = "/analyze?explanation=true"

    assert client.post("/analyze", content=RAW).json()["explanation"] is None
    assert client.post(url, content=RAW).json()["explanation"] == ANSWER.model_dump()
    over_limit = client.post(url, content=RAW)
    assert over_limit.json()["explanation"] is None
    assert over_limit.json()["score"] > 0


def test_analyze_url(client):
    result = client.post("/analyze/url", json={"url": "http://paypa1.com"}).json()

    assert result["level"] == "medium"
    assert result["findings"][0]["name"] == "lookalike_domain"


@pytest.mark.parametrize(
    "url", ["", "hello", "javascript:alert(1)", "http://a.b/" + "a" * 2048]
)
def test_bad_url_is_refused(client, url):
    assert client.post("/analyze/url", json={"url": url}).status_code == 422


def test_empty_email_is_refused(client):
    assert client.post("/analyze", content=b" \n").status_code == 422


def test_large_email_is_refused(client, monkeypatch):
    monkeypatch.setattr(api, "MAX_EMAIL_BYTES", 100)

    assert client.post("/analyze", content=b"a" * 101).status_code == 413


def test_unreadable_email_is_refused(client):
    raw = b"From: " + b"(" * 10_000 + b"\n\nx"

    response = client.post("/analyze", content=raw)

    assert response.status_code == 422
    assert response.json() == {"detail": "this email could not be read"}


def test_busy_server_says_so(client, monkeypatch):
    monkeypatch.setattr(safe_parser, "WAIT_SECONDS", 0.01)

    with safe_parser.one_at_a_time:
        assert client.post("/analyze", content=RAW).status_code == 503


@pytest.mark.parametrize(
    "header, addresses, last",
    [
        ("X-Forwarded-For", ("1.1.1.1", "2.2.2.2"), 200),
        ("X-Forwarded-For", ("9.9.9.9, 1.1.1.1", "8.8.8.8, 1.1.1.1"), 429),
        ("", ("1.1.1.1", "2.2.2.2"), 429),
    ],
    ids=["two visitors", "one visitor with fake addresses", "no proxy"],
)
def test_visitors_behind_a_proxy(client, monkeypatch, header, addresses, last):
    monkeypatch.setenv("CLIENT_ADDRESS_HEADER", header)
    monkeypatch.setattr(api, "requests_per_client", RateLimiter(1, 60))

    codes = [
        client.post(
            "/analyze/url",
            json={"url": "a.com"},
            headers={"X-Forwarded-For": address},
        ).status_code
        for address in addresses
    ]

    assert codes == [200, last]


def test_too_many_requests_are_refused(client, monkeypatch):
    monkeypatch.setattr(api, "requests_per_client", RateLimiter(1, 60))

    codes = [
        client.post("/analyze/url", json={"url": "a.com"}).status_code for _ in range(2)
    ]

    assert codes == [200, 429]


@pytest.mark.parametrize(
    "origin, allowed", [("http://localhost:5173", True), ("https://evil.ru", False)]
)
def test_only_our_frontend_may_read_answers(client, origin, allowed):
    response = client.get("/health", headers={"Origin": origin})

    assert ("access-control-allow-origin" in response.headers) == allowed
