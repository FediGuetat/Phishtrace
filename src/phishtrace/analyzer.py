from dataclasses import dataclass

from sklearn.pipeline import Pipeline

from phishtrace.model import phishing_probability
from phishtrace.parser import ParsedEmail
from phishtrace.rules import Finding, check_link, is_verified_brand, run_all_rules
from phishtrace.scorer import combine, risk_level, score, trust_sender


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
    points = final_score(findings, probability, verified)
    return Analysis(email, findings, probability, points, risk_level(points), verified)


def final_score(findings: list[Finding], probability: float, verified: bool) -> int:
    points = combine(score(findings), probability)
    # any trick found by a rule cancels the trust
    if verified and not findings:
        return trust_sender(points)
    return points


def analyze_link(url: str) -> LinkAnalysis:
    # rules only because the model learned from whole emails
    findings = check_link(url)
    points = score(findings)
    return LinkAnalysis(findings, points, risk_level(points))
