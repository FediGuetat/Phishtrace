import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Annotated

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from phishtrace.analyzer import analyze, analyze_link
from phishtrace.explainer import Explanation, explain, make_client
from phishtrace.limiter import RateLimiter
from phishtrace.model import load_model
from phishtrace.rules import Finding
from phishtrace.safe_parser import ServerBusy, UnreadableEmail, parse_untrusted

MAX_EMAIL_BYTES = 5_000_000
MAX_ITEMS = 100

load_dotenv()

requests_per_client = RateLimiter(limit=20, seconds=60)
# the api key has one limit for everybody so this one counts all clients together
explanations_per_day = RateLimiter(limit=100, seconds=24 * 60 * 60)


class FindingResult(BaseModel):
    name: str
    severity: str
    detail: str


class LinkResult(BaseModel):
    text: str
    url: str


class EmailResponse(BaseModel):
    score: int
    level: str
    probability: float
    verified_sender: bool
    sender: str
    subject: str
    findings: list[FindingResult]
    links: list[LinkResult]
    attachments: list[str]
    explanation: Explanation | None


class UrlRequest(BaseModel):
    url: str = Field(min_length=1, max_length=2048)


class UrlResponse(BaseModel):
    score: int
    level: str
    findings: list[FindingResult]


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    app.state.model = load_model()
    app.state.llm = make_client()
    yield


app = FastAPI(title="Phishtrace", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[os.environ.get("FRONTEND_ORIGIN", "http://localhost:5173")],
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)


def client_address(request: Request) -> str:
    # behind a proxy every visitor has the address of the proxy
    header = os.environ.get("CLIENT_ADDRESS_HEADER")
    if header and header in request.headers:
        # visitors can send this header too, the proxy adds the real address at the end
        return request.headers.getlist(header)[-1].split(",")[-1].strip()
    return request.client.host if request.client else "unknown"


def limit_requests(request: Request) -> None:
    if not requests_per_client.allow(client_address(request)):
        raise HTTPException(429, "too many requests, try again in a minute")


async def read_email(request: Request) -> bytes:
    raw = bytearray()
    # count while reading because the content-length header can lie
    async for chunk in request.stream():
        raw += chunk
        if len(raw) > MAX_EMAIL_BYTES:
            raise HTTPException(413, "email is larger than 5 MB")
    if not raw.strip():
        raise HTTPException(422, "email is empty")
    return bytes(raw)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post(
    "/analyze",
    dependencies=[Depends(limit_requests)],
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {"message/rfc822": {"schema": {"type": "string"}}},
        }
    },
)
def analyze_email(
    request: Request,
    raw: Annotated[bytes, Depends(read_email)],
    explanation: bool = False,
) -> EmailResponse:
    try:
        email = parse_untrusted(raw)
    except UnreadableEmail:
        raise HTTPException(422, "this email could not be read") from None
    except ServerBusy:
        raise HTTPException(503, "the server is busy, try again in a minute") from None

    analysis = analyze(email, request.app.state.model)
    # off by default because it sends the email to google
    answer = None
    llm = request.app.state.llm
    if explanation and llm and explanations_per_day.allow("all"):
        answer = explain(llm, analysis)

    return EmailResponse(
        score=analysis.score,
        level=analysis.level,
        probability=analysis.probability,
        verified_sender=analysis.verified_sender,
        sender=email.sender,
        subject=email.subject,
        findings=_finding_results(analysis.findings),
        links=[
            LinkResult(text=link.text, url=link.url) for link in email.links[:MAX_ITEMS]
        ],
        attachments=[file.filename for file in email.attachments[:MAX_ITEMS]],
        explanation=answer,
    )


@app.post("/analyze/url", dependencies=[Depends(limit_requests)])
def analyze_url(body: UrlRequest) -> UrlResponse:
    try:
        analysis = analyze_link(body.url)
    except ValueError:
        raise HTTPException(422, "this is not a web address") from None
    return UrlResponse(
        score=analysis.score,
        level=analysis.level,
        findings=_finding_results(analysis.findings),
    )


# in docker the api also serves the finished website, it comes last to not hide the api
if website := os.environ.get("WEBSITE_DIR"):
    app.mount("/", StaticFiles(directory=website, html=True))


def _finding_results(findings: list[Finding]) -> list[FindingResult]:
    return [
        FindingResult(
            name=finding.name,
            severity=finding.severity.name.lower(),
            detail=finding.detail,
        )
        for finding in findings[:MAX_ITEMS]
    ]
