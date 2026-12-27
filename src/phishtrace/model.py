import os
from base64 import b64decode
from io import BytesIO
from pathlib import Path

import joblib
from sklearn.pipeline import Pipeline

from phishtrace.parser import ParsedEmail

MODEL_PATH = Path("models/phishing.joblib")


def load_model(path: Path = MODEL_PATH) -> Pipeline:
    # joblib runs code while loading so only ever open files we trained ourselves
    # hosts keep secret files as text so there the model is stored as base64
    if secret := os.environ.get("MODEL_BASE64_FILE"):
        return joblib.load(BytesIO(b64decode(Path(secret).read_bytes())))
    return joblib.load(path)


def phishing_probability(model: Pipeline, email: ParsedEmail) -> float:
    # column 1 is the chance of True which means phishing
    return float(model.predict_proba([email])[0][1])
