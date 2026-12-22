from phishtrace.rules import Finding, Severity

# started as guesses then held up on the real mail in step 3
POINTS = {Severity.HIGH: 40, Severity.MEDIUM: 20, Severity.LOW: 10}


def worst_by_rule(findings: list[Finding]) -> dict[str, Severity]:
    # three bad links are one trick not three so each rule counts once
    worst = {}
    for finding in findings:
        worst[finding.name] = max(finding.severity, worst.get(finding.name, 0))
    return worst


def score(findings: list[Finding]) -> int:
    worst = worst_by_rule(findings)
    return min(100, sum(POINTS[severity] for severity in worst.values()))


def combine(rule_points: int, probability: float) -> int:
    # rules and model catch different things so the more worried one wins
    return max(rule_points, round(probability * 100))


def trust_sender(points: int) -> int:
    # real companies also send text from strangers like a fake paypal invoice
    # so a high score only drops to medium
    return min(points, 40 if points >= 60 else 20)


def risk_level(points: int) -> str:
    # one strong sign alone is only medium it takes two to say high
    if points >= 60:
        return "high"
    if points >= 25:
        return "medium"
    return "low"
