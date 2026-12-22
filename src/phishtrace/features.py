import re

from sklearn.feature_extraction import DictVectorizer
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.pipeline import FeatureUnion, make_pipeline
from sklearn.preprocessing import FunctionTransformer

from phishtrace.parser import ParsedEmail
from phishtrace.rules import run_all_rules
from phishtrace.scorer import worst_by_rule

URL = re.compile(r"(https?://|www\.)\S+")
# only starts at a new word or one long line takes minutes to scan
ADDRESS = re.compile(r"(?<!\S)\S+@\S+")

# names of the people and lists the training mail came from
DATASET_WORDS = ["jose", "monkey", "spamassassin", "ilug"]
# usernames glue the name to other letters so whole words are not enough
OWNER_NAME = re.compile(r"\b\w*(?:fedi|guetat|fettii)\w*")


def clean_text(email: ParsedEmail) -> str:
    text = f"{email.subject} {email.body}".lower()
    # real addresses would teach it who got the mail not what phishing looks like
    text = URL.sub(" someurl ", text)
    text = ADDRESS.sub(" someaddress ", text)
    return OWNER_NAME.sub(" ", text)


def rule_severities(email: ParsedEmail) -> dict[str, int]:
    worst = worst_by_rule(run_all_rules(email))
    return {name: int(severity) for name, severity in worst.items()}


def all_rule_severities(emails: list[ParsedEmail]) -> list[dict[str, int]]:
    return [rule_severities(email) for email in emails]


def text_features():
    # letters only so years like 2002 cant give away which dataset it came from
    return TfidfVectorizer(
        preprocessor=clean_text,
        token_pattern=r"[a-z]{3,}",
        stop_words=DATASET_WORDS,
        min_df=5,
        sublinear_tf=True,
    )


def rule_features():
    return make_pipeline(FunctionTransformer(all_rule_severities), DictVectorizer())


def text_and_rule_features():
    return FeatureUnion([("text", text_features()), ("rules", rule_features())])
