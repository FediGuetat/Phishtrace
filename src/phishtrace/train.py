from collections.abc import Sequence
from pathlib import Path

import joblib
from scipy.sparse.csgraph import connected_components
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import precision_score, recall_score
from sklearn.model_selection import StratifiedGroupKFold, cross_val_predict
from sklearn.pipeline import Pipeline

from phishtrace.dataset import Sample, load_dataset
from phishtrace.features import clean_text, text_and_rule_features, text_features
from phishtrace.model import MODEL_PATH
from phishtrace.parser import ParsedEmail
from phishtrace.rules import run_all_rules
from phishtrace.scorer import combine, risk_level, score

DATA_DIR = Path("data/raw")
SAME_CAMPAIGN = 0.7


def build_model(features) -> Pipeline:
    # three times more real mail than phishing so balanced makes both count the same
    classifier = LogisticRegression(class_weight="balanced", max_iter=1000)
    return Pipeline([("features", features), ("classifier", classifier)])


def find_campaigns(emails: list[ParsedEmail]) -> Sequence[int]:
    vectorizer = TfidfVectorizer(preprocessor=clean_text, stop_words="english")
    vectors = vectorizer.fit_transform(emails)
    similar = (vectors @ vectors.T) > SAME_CAMPAIGN
    _, campaigns = connected_components(similar)
    return campaigns


def cross_validate(
    model: Pipeline, samples: list[Sample], campaigns: Sequence[int]
) -> list[float]:
    # near copies of one campaign on both sides would be testing on training data
    folds = StratifiedGroupKFold(n_splits=5, shuffle=True, random_state=42)
    emails = [sample.email for sample in samples]
    labels = [sample.is_phishing for sample in samples]
    chances = cross_val_predict(
        model,
        emails,
        labels,
        groups=campaigns,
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
        risk_level(combine(score(run_all_rules(sample.email)), chance))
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
    campaigns = find_campaigns(emails)

    report("rules only", samples, rules_predict(samples))
    text_chances = cross_validate(text_model, samples, campaigns)
    report("text only", samples, [chance > 0.5 for chance in text_chances])
    both_chances = cross_validate(combined, samples, campaigns)
    report("text + rules", samples, [chance > 0.5 for chance in both_chances])

    levels = final_levels(samples, text_chances)
    report("final medium+", samples, [level != "low" for level in levels])
    report("final high", samples, [level == "high" for level in levels])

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
