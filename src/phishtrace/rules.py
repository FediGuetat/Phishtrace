import ipaddress
import re
from dataclasses import dataclass
from email.utils import parseaddr
from enum import IntEnum
from urllib.parse import urlparse

from phishtrace.parser import ParsedEmail

# only compare when the text looks like an address click here has nothing to compare
DOMAIN_LIKE = re.compile(
    r"^(https?://)?([a-z0-9-]+\.)+[a-z]{2,}(/\S*)?$", re.IGNORECASE
)

# brands send from several domains keep these complete or real mail gets flagged
# no gmail.com or amazonses.com in here anyone can send from those
BRANDS = {
    "paypal": ["paypal.com"],
    "microsoft": [
        "microsoft.com",
        "microsoftonline.com",
        "outlook.com",
        "office.com",
        "office365.com",
        "live.com",
    ],
    "apple": ["apple.com", "icloud.com"],
    "amazon": [
        "amazon.com",
        "amazon.co.uk",
        "amazon.de",
        "amazon.fr",
        "amazon.it",
        "amazon.es",
        "amazon.ca",
    ],
    "google": ["google.com"],
    "netflix": ["netflix.com"],
    "dhl": ["dhl.com", "dhl.de"],
    "facebook": ["facebook.com", "facebookmail.com"],
    "meta": ["meta.com", "facebook.com", "facebookmail.com"],
    "instagram": ["instagram.com", "facebookmail.com"],
    "linkedin": ["linkedin.com"],
}

# anybody can send from here so these prove nothing about the sender
PUBLIC_MAIL_DOMAINS = ["outlook.com", "live.com", "icloud.com", "groups.google.com"]

LOOKALIKES = [("rn", "m"), ("vv", "w"), ("0", "o"), ("1", "l")]

SHORTENERS = {
    "bit.ly",
    "tinyurl.com",
    "t.co",
    "goo.gl",
    "ow.ly",
    "is.gd",
    "buff.ly",
    "rebrand.ly",
    "cutt.ly",
    "shorturl.at",
    "tiny.cc",
}

URGENCY_PATTERNS = [
    r"urgent",
    r"immediately",
    r"act now",
    r"final notice",
    r"action required",
    r"account (is |has been )?(suspended|locked|disabled|closed)",
    r"verify your (account|identity)",
    r"confirm your (account|identity|password)",
    r"within \d+ hours",
    r"unusual (sign-in |login )?activity",
    r"password (will )?expires?",
    r"last warning",
]

# windows runs these on double click
EXECUTABLE_EXTENSIONS = {
    "exe", "scr", "com", "bat", "cmd", "pif", "vbs", "vbe",
    "js", "jse", "wsf", "hta", "ps1", "msi", "jar", "lnk",
}  # fmt: skip

# disk images get past mail filters and macros or offline login pages do the rest
RISKY_EXTENSIONS = {"iso", "img", "vhd", "docm", "xlsm", "pptm", "html", "htm"}

# own list because mimetypes reads the windows registry and differs per machine
DOCUMENT_TYPES = {
    "pdf": "application/pdf",
    "doc": "application/msword",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "xls": "application/vnd.ms-excel",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "jpg": "image/jpeg",
    "jpeg": "image/jpeg",
    "png": "image/png",
    "txt": "text/plain",
}


class Severity(IntEnum):
    LOW = 1
    MEDIUM = 2
    HIGH = 3


@dataclass
class Finding:
    name: str
    severity: Severity
    detail: str


# none neutral and temperror arent here they say nothing about the sender
AUTH_FAILURES = {
    ("dmarc", "fail"): Severity.HIGH,
    ("spf", "fail"): Severity.MEDIUM,
    ("dkim", "fail"): Severity.MEDIUM,
    ("spf", "softfail"): Severity.LOW,
}


def check_link_mismatch(email: ParsedEmail) -> list[Finding]:
    findings = []
    for link in email.links:
        if not DOMAIN_LIKE.match(link.text):
            continue
        shown = _host(link.text)
        real = _host(link.url)
        if not real:
            continue
        if _is_within(real, shown):
            continue
        detail = f"link shows {shown} but goes to {real}"
        findings.append(Finding("link_mismatch", Severity.HIGH, detail))
    return findings


def check_reply_to_mismatch(email: ParsedEmail) -> list[Finding]:
    sender = _email_domain(email.sender)
    reply_to = _email_domain(email.reply_to)
    if not sender or not reply_to:
        return []
    if _same_org(sender, reply_to):
        return []
    detail = f"replies go to {reply_to} instead of {sender}"
    return [Finding("reply_to_mismatch", Severity.MEDIUM, detail)]


def check_brand_impersonation(email: ParsedEmail) -> list[Finding]:
    name, _ = parseaddr(email.sender)
    sender = _email_domain(email.sender)
    if not name or not sender:
        return []

    findings = []
    for brand, domains in BRANDS.items():
        # word match so metadata team doesnt count as meta
        if not re.search(rf"\b{brand}\b", name, re.IGNORECASE):
            continue
        if any(_is_within(sender, domain) for domain in domains):
            continue
        detail = f"display name says {brand} but mail comes from {sender}"
        findings.append(Finding("brand_impersonation", Severity.HIGH, detail))
    return findings


def check_lookalike_domain(email: ParsedEmail) -> list[Finding]:
    domains = [_email_domain(email.sender), _email_domain(email.reply_to)]
    domains += [_host(link.url) for link in email.links]

    findings = []
    # dedupe but keep the order
    for domain in dict.fromkeys(domains):
        finding = check_domain(domain)
        if finding:
            findings.append(finding)
    return findings


def check_domain(domain: str) -> Finding | None:
    if not domain or _is_official(domain):
        return None
    if any(label.startswith("xn--") for label in domain.split(".")):
        detail = f"{domain} uses punycode which can hide lookalike letters"
        return Finding("lookalike_domain", Severity.HIGH, detail)
    brand = _hidden_brand(domain)
    if brand:
        detail = f"{domain} looks like {brand}"
        return Finding("lookalike_domain", Severity.HIGH, detail)
    return None


def check_suspicious_urls(email: ParsedEmail) -> list[Finding]:
    findings = []
    for url in dict.fromkeys(link.url for link in email.links):
        findings.extend(check_url(url))
    return findings


def check_url(url: str) -> list[Finding]:
    try:
        parts = urlparse(url)
        host = parts.hostname or ""
    except ValueError:
        return []
    if parts.scheme not in ("http", "https") or not host:
        return []
    host = host.removeprefix("www.")

    findings = []
    # browsers ignore everything before the @ so paypal.com@evil.ru goes to evil.ru
    if "@" in parts.netloc:
        detail = f"link hides its real host {host} behind an @"
        findings.append(Finding("suspicious_url", Severity.HIGH, detail))
    if _is_ip(host):
        detail = f"link goes to a raw ip address {host}"
        findings.append(Finding("suspicious_url", Severity.HIGH, detail))
    if host in SHORTENERS:
        detail = f"link uses the shortener {host} so the real target is hidden"
        findings.append(Finding("suspicious_url", Severity.MEDIUM, detail))
    return findings


def check_link(url: str) -> list[Finding]:
    # people paste paypal.com without the http part
    url = url.strip()
    if "://" not in url:
        url = "http://" + url
    host = _host(url)
    is_web = url.lower().startswith(("http://", "https://"))
    if not is_web or not ("." in host or _is_ip(host)):
        raise ValueError("not a web address")

    findings = check_url(url)
    lookalike = check_domain(host)
    if lookalike:
        findings.append(lookalike)
    return findings


def check_urgency_language(email: ParsedEmail) -> list[Finding]:
    # html to text can break a phrase over two lines
    text = " ".join(f"{email.subject} {email.body}".split())

    found = []
    for pattern in URGENCY_PATTERNS:
        match = re.search(rf"\b{pattern}\b", text, re.IGNORECASE)
        if match:
            found.append(match.group(0).lower())
    if not found:
        return []

    # real banks say action required too so this alone never goes above medium
    severity = Severity.MEDIUM if len(found) > 1 else Severity.LOW
    detail = f"pressure words found: {', '.join(found)}"
    return [Finding("urgency_language", severity, detail)]


def check_dangerous_attachments(email: ParsedEmail) -> list[Finding]:
    findings = []
    for attachment in email.attachments:
        finding = check_attachment(attachment.filename, attachment.content_type)
        if finding:
            findings.append(finding)
    return findings


def check_attachment(filename: str, content_type: str) -> Finding | None:
    # windows drops trailing dots and spaces so invoice.exe. still runs as exe
    parts = filename.lower().rstrip(". ").split(".")
    if len(parts) < 2:
        return None
    ext = parts[-1]
    before = parts[-2] if len(parts) > 2 else ""

    # one finding per file so invoice.pdf.exe isnt counted twice
    if ext in EXECUTABLE_EXTENSIONS and before in DOCUMENT_TYPES:
        detail = f"{filename} pretends to be a {before} but is really {ext}"
        return Finding("dangerous_attachment", Severity.HIGH, detail)
    if ext in EXECUTABLE_EXTENSIONS:
        detail = f"{filename} is a program that runs when opened"
        return Finding("dangerous_attachment", Severity.HIGH, detail)
    if ext in RISKY_EXTENSIONS:
        detail = f"{filename} is a {ext} file which is often used for malware"
        return Finding("dangerous_attachment", Severity.MEDIUM, detail)
    # lots of normal mail clients send octet-stream for everything
    expected = DOCUMENT_TYPES.get(ext)
    if expected and content_type not in (expected, "application/octet-stream"):
        detail = f"{filename} is named {ext} but claims to be {content_type}"
        return Finding("dangerous_attachment", Severity.MEDIUM, detail)
    return None


def check_auth_failure(email: ParsedEmail) -> list[Finding]:
    results = {
        "spf": email.auth.spf,
        "dkim": email.auth.dkim,
        "dmarc": email.auth.dmarc,
    }
    failed = []
    severities = []
    for method, value in results.items():
        severity = AUTH_FAILURES.get((method, value))
        if severity:
            failed.append(f"{method}={value}")
            severities.append(severity)
    if not failed:
        return []

    # a fake sender usually fails all three so report it once
    detail = f"sender checks failed: {', '.join(failed)}"
    return [Finding("auth_failure", max(severities), detail)]


def is_verified_brand(email: ParsedEmail) -> bool:
    # dmarc=pass means the mail provider checked that the domain is not faked
    domain = _email_domain(email.sender)
    is_public = any(_is_within(domain, public) for public in PUBLIC_MAIL_DOMAINS)
    return email.auth.dmarc == "pass" and _is_official(domain) and not is_public


def _is_ip(host: str) -> bool:
    # http://3232235777 is an ip written as one number and browsers still open it
    try:
        ipaddress.ip_address(int(host) if host.isdigit() else host)
    except ValueError:
        return False
    return True


def _hidden_brand(domain: str) -> str:
    unmasked = domain
    for fake, real in LOOKALIKES:
        unmasked = unmasked.replace(fake, real)
    # only counts if swapping the fake letters is what reveals the brand
    for brand in BRANDS:
        if brand in unmasked and brand not in domain:
            return brand
    return ""


def _is_official(domain: str) -> bool:
    return any(
        _is_within(domain, official)
        for officials in BRANDS.values()
        for official in officials
    )


def _email_domain(address: str) -> str:
    _, addr = parseaddr(address)
    if "@" not in addr:
        return ""
    return addr.rpartition("@")[2].lower()


def _same_org(a: str, b: str) -> bool:
    # mail.company.com replying to company.com is still the same org
    return _is_within(a, b) or _is_within(b, a)


def _is_within(domain: str, parent: str) -> bool:
    # login.paypal.com is fine for paypal.com but paypal.com.evil.ru isnt
    return domain == parent or domain.endswith("." + parent)


def _host(url: str) -> str:
    # urlparse needs a scheme or it treats the whole thing as a path
    if "://" not in url:
        url = "http://" + url
    try:
        host = urlparse(url).hostname or ""
    except ValueError:
        return ""
    return host.removeprefix("www.")


RULES = [
    check_link_mismatch,
    check_reply_to_mismatch,
    check_brand_impersonation,
    check_lookalike_domain,
    check_suspicious_urls,
    check_urgency_language,
    check_dangerous_attachments,
    check_auth_failure,
]


def run_all_rules(email: ParsedEmail) -> list[Finding]:
    findings = []
    for rule in RULES:
        findings.extend(rule(email))
    return findings
