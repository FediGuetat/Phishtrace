import sys
from pathlib import Path

from dotenv import load_dotenv

from phishtrace.analyzer import analyze
from phishtrace.explainer import explain, make_client
from phishtrace.model import load_model
from phishtrace.parser import parse_email


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit("usage: python -m phishtrace email.eml")
    load_dotenv()

    email = parse_email(Path(sys.argv[1]).read_bytes())
    analysis = analyze(email, load_model())
    print(f"score {analysis.score}/100 ({analysis.level})")
    for finding in analysis.findings:
        print(f"- {finding.severity.name.lower()}: {finding.detail}")

    client = make_client()
    if client is None:
        print("\nno explanation because ANTHROPIC_API_KEY is not set")
        return
    explanation = explain(client, analysis)
    if explanation:
        print(f"\n{explanation.summary}")
        for reason in explanation.reasons:
            print(f"- {reason}")
        print(explanation.advice)


if __name__ == "__main__":
    main()
