from collections import defaultdict
from collections.abc import Sequence
from pathlib import Path

import joblib
from scipy.sparse.csgraph import connected_components
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import precision_score, recall_score
from sklearn.model_selection import StratifiedGroupKFold, cross_val_predict
from sklearn.pipeline import Pipeline

from phishtrace.analyzer import final_score
from phishtrace.dataset import Sample, load_dataset, organization
from phishtrace.features import clean_text, text_and_rule_features, text_features
from phishtrace.model import MODEL_PATH
from phishtrace.parser import ParsedEmail
from phishtrace.rules import is_verified_brand, run_all_rules
from phishtrace.scorer import risk_level, score

DATA_DIR = Path("data/raw")
SAME_CAMPAIGN = 0.7


def build_model(features) -> Pipeline:
    # more real mail than phishing so balanced makes both count the same
    classifier = LogisticRegression(class_weight="balanced", max_iter=1000)
    return Pipeline([("features", features), ("classifier", classifier)])


def find_campaigns(emails: list[ParsedEmail]) -> Sequence[int]:
    vectorizer = TfidfVectorizer(preprocessor=clean_text, stop_words="english")
    vectors = vectorizer.fit_transform(emails)
    similar = (vectors @ vectors.T) > SAME_CAMPAIGN
    _, campaigns = connected_components(similar)
    return campaigns


def find_groups(samples: list[Sample]) -> list[str]:
    # own mail is grouped by sender so the model is tested on shops it never saw
    public = [sample.email for sample in samples if sample.source != "own"]
    campaigns = iter(find_campaigns(public))
    return [
        organization(sample.email.sender)
        if sample.source == "own"
        else f"campaign {next(campaigns)}"
        for sample in samples
    ]


def cross_validate(
    model: Pipeline, samples: list[Sample], groups: Sequence[str]
) -> list[float]:
    # near copies of one campaign on both sides would be testing on training data
    folds = StratifiedGroupKFold(n_splits=5, shuffle=True, random_state=42)
    emails = [sample.email for sample in samples]
    labels = [sample.is_phishing for sample in samples]
    chances = cross_val_predict(
        model,
        emails,
        labels,
        groups=groups,
        cv=folds,
        n_jobs=5,
        method="predict_proba",
    )
    return [float(phishing) for _, phishing in chances]


def rules_predict(samples: list[Sample]) -> list[bool]:
    return [
        risk_level(score(run_all_rules(sample.email))) != "low" for sample in samples
    ]


def final_levels(samples: list[Sample], chances: list[float]) -> list[str]:
    return [
        risk_level(
            final_score(
                run_all_rules(sample.email), chance, is_verified_brand(sample.email)
            )
        )
        for sample, chance in zip(samples, chances)
    ]


def report(name: str, samples: list[Sample], predicted: Sequence[bool]) -> None:
    actual = [sample.is_phishing for sample in samples]
    # hard ham is real marketing mail that looks a lot like phishing
    hard = [p for s, p in zip(samples, predicted) if s.source == "hard_ham"]
    print(
        f"{name:14} precision {precision_score(actual, predicted):.3f}"
        f"  recall {recall_score(actual, predicted):.3f}"
        f"  hard ham flagged {sum(hard)}/{len(hard)}"
    )


def report_sources(samples: list[Sample], levels: list[str]) -> None:
    by_source = defaultdict(list)
    for sample, level in zip(samples, levels):
        by_source[sample.source].append(level)
    for source, found in by_source.items():
        warned = sum(level != "low" for level in found) / len(found)
        high = found.count("high") / len(found)
        print(f"  {source:14} {len(found):5}  medium+ {warned:.3f}  high {high:.3f}")


def top_words(model: Pipeline, count: int = 15) -> tuple[list[str], list[str]]:
    words = model["features"].get_feature_names_out()
    order = model["classifier"].coef_[0].argsort()
    legitimate = [words[i] for i in order[:count]]
    phishing = [words[i] for i in order[::-1][:count]]
    return phishing, legitimate


def main() -> None:
    samples = load_dataset(DATA_DIR)
    emails = [sample.email for sample in samples]
    labels = [sample.is_phishing for sample in samples]
    print(f"{len(samples)} unique emails, {sum(labels)} phishing")

    text_model = build_model(text_features())
    combined = build_model(text_and_rule_features())
    groups = find_groups(samples)

    report("rules only", samples, rules_predict(samples))
    text_chances = cross_validate(text_model, samples, groups)
    report("text only", samples, [chance > 0.5 for chance in text_chances])
    both_chances = cross_validate(combined, samples, groups)
    report("text + rules", samples, [chance > 0.5 for chance in both_chances])

    levels = final_levels(samples, text_chances)
    report("final medium+", samples, [level != "low" for level in levels])
    report("final high", samples, [level == "high" for level in levels])
    report_sources(samples, levels)

    # rules added nothing on top of the text and the scorer already uses them
    text_model.fit(emails, labels)
    phishing, legitimate = top_words(text_model)
    print("phishing words:  ", ", ".join(phishing))
    print("legitimate words:", ", ".join(legitimate))

    MODEL_PATH.parent.mkdir(exist_ok=True)
    joblib.dump(text_model, MODEL_PATH)
    print(f"saved {MODEL_PATH}")


if __name__ == "__main__":
    main()
