from pathlib import Path

import joblib
from sklearn.pipeline import Pipeline

from phishtrace.parser import ParsedEmail

MODEL_PATH = Path("models/phishing.joblib")


def load_model(path: Path = MODEL_PATH) -> Pipeline:
    # joblib runs code while loading so only ever open files we trained ourselves
    return joblib.load(path)


def phishing_probability(model: Pipeline, email: ParsedEmail) -> float:
    # column 1 is the chance of True which means phishing
    return float(model.predict_proba([email])[0][1])
