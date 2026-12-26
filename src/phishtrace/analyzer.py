import re
from dataclasses import dataclass

from sklearn.pipeline import Pipeline

from phishtrace.model import phishing_probability
from phishtrace.parser import ParsedEmail
from phishtrace.rules import Finding, check_link, is_verified_brand, run_all_rules
from phishtrace.scorer import combine, risk_level, score, trust_sender

SHORT_EMAIL = 100
# a domain, an address or a long number is a way to reach the scammer
CONTACT = re.compile(r"\w[.@]\w|\d{4}")


@dataclass
class Analysis:
    email: ParsedEmail
    findings: list[Finding]
    probability: float
    score: int
    level: str
    verified_sender: bool


@dataclass
class LinkAnalysis:
    findings: list[Finding]
    score: int
    level: str


def analyze(email: ParsedEmail, model: Pipeline) -> Analysis:
    findings = run_all_rules(email)
    probability = phishing_probability(model, email)
    verified = is_verified_brand(email)
    points = final_score(email, findings, probability)
    return Analysis(email, findings, probability, points, risk_level(points), verified)


def final_score(email: ParsedEmail, findings: list[Finding], probability: float) -> int:
    points = combine(score(findings), probability)
    # any trick found by a rule cancels the trust
    if findings:
        return points
    # an unknown text scores about 40 so on a short one that means nothing
    if is_verified_brand(email) or (probability < 0.5 and is_short_and_harmless(email)):
        return trust_sender(points)
    return points


def is_short_and_harmless(email: ParsedEmail) -> bool:
    text = f"{email.subject} {email.body}".strip()
    # no words at all can mean that the message is hidden in a picture
    if not 0 < len(text) < SHORT_EMAIL:
        return False
    return not (email.links or email.attachments or CONTACT.search(text))


def analyze_link(url: str) -> LinkAnalysis:
    # rules only because the model learned from whole emails
    findings = check_link(url)
    points = score(findings)
    return LinkAnalysis(findings, points, risk_level(points))
