from dataclasses import dataclass

from sklearn.pipeline import Pipeline

from phishtrace.model import phishing_probability
from phishtrace.parser import ParsedEmail, parse_email
from phishtrace.rules import Finding, run_all_rules
from phishtrace.scorer import combine, risk_level, score


@dataclass
class Analysis:
    email: ParsedEmail
    findings: list[Finding]
    probability: float
    score: int
    level: str


def analyze(raw: bytes, model: Pipeline) -> Analysis:
    email = parse_email(raw)
    findings = run_all_rules(email)
    probability = phishing_probability(model, email)
    points = combine(score(findings), probability)
    return Analysis(email, findings, probability, points, risk_level(points))
