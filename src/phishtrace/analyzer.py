from dataclasses import dataclass

from sklearn.pipeline import Pipeline

from phishtrace.model import phishing_probability
from phishtrace.parser import ParsedEmail
from phishtrace.rules import Finding, check_link, run_all_rules
from phishtrace.scorer import combine, risk_level, score


@dataclass
class Analysis:
    email: ParsedEmail
    findings: list[Finding]
    probability: float
    score: int
    level: str


@dataclass
class LinkAnalysis:
    findings: list[Finding]
    score: int
    level: str


def analyze(email: ParsedEmail, model: Pipeline) -> Analysis:
    findings = run_all_rules(email)
    probability = phishing_probability(model, email)
    points = combine(score(findings), probability)
    return Analysis(email, findings, probability, points, risk_level(points))


def analyze_link(url: str) -> LinkAnalysis:
    # rules only because the model learned from whole emails
    findings = check_link(url)
    points = score(findings)
    return LinkAnalysis(findings, points, risk_level(points))
