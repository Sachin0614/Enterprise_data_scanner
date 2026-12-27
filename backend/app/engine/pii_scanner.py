from dataclasses import dataclass
import re
from typing import Iterable

from app.db.models import PolicyRule


@dataclass
class DetectedFinding:
    finding_type: str
    severity: str
    detector_name: str
    match_count: int
    masked_snippet: str
    rule_id: str | None = None


# Verhoeff multiplication and permutation tables for checksum validation
_VERHOEFF_D = (
    (0, 1, 2, 3, 4, 5, 6, 7, 8, 9),
    (1, 2, 3, 4, 0, 6, 7, 8, 9, 5),
    (2, 3, 4, 0, 1, 7, 8, 9, 5, 6),
    (3, 4, 0, 1, 2, 8, 9, 5, 6, 7),
    (4, 0, 1, 2, 3, 9, 5, 6, 7, 8),
    (5, 9, 8, 7, 6, 0, 4, 3, 2, 1),
    (6, 5, 9, 8, 7, 1, 0, 4, 3, 2),
    (7, 6, 5, 9, 8, 2, 1, 0, 4, 3),
    (8, 7, 6, 5, 9, 3, 2, 1, 0, 4),
    (9, 8, 7, 6, 5, 4, 3, 2, 1, 0),
)
_VERHOEFF_P = (
    (0, 1, 2, 3, 4, 5, 6, 7, 8, 9),
    (1, 5, 7, 6, 2, 8, 3, 0, 9, 4),
    (5, 8, 0, 3, 7, 9, 6, 1, 4, 2),
    (8, 9, 1, 6, 0, 4, 3, 5, 2, 7),
    (9, 4, 5, 3, 1, 2, 6, 8, 7, 0),
    (4, 2, 8, 6, 5, 7, 3, 9, 0, 1),
    (2, 7, 9, 3, 8, 0, 6, 4, 1, 5),
    (7, 0, 4, 6, 9, 1, 3, 2, 5, 8),
)


def _digits_only(value: str) -> str:
    return "".join(ch for ch in value if ch.isdigit())


def _verhoeff_valid(digits: str) -> bool:
    if len(digits) != 12 or not digits.isdigit() or digits[0] in {"0", "1"}:
        return False
    checksum = 0
    for idx, ch in enumerate(reversed(digits)):
        checksum = _VERHOEFF_D[checksum][_VERHOEFF_P[idx % 8][int(ch)]]
    return checksum == 0


def _luhn_valid(digits: str) -> bool:
    if not (13 <= len(digits) <= 19) or not digits.isdigit():
        return False
    if len(set(digits)) == 1:
        return False
    total = 0
    reverse_digits = digits[::-1]
    for idx, ch in enumerate(reverse_digits):
        n = int(ch)
        if idx % 2 == 1:
            n *= 2
            if n > 9:
                n -= 9
        total += n
    return total % 10 == 0


def _mask_value(finding_type: str, raw: str) -> str:
    if finding_type == "aadhaar":
        return "[AADHAAR-REDACTED]"
    if finding_type == "credit_card":
        digits = _digits_only(raw)
        return f"****-****-****-{digits[-4:]}" if len(digits) >= 4 else "[CARD-REDACTED]"
    if finding_type == "pan":
        return f"{raw[:2]}******{raw[-2:]}" if len(raw) >= 4 else "[PAN-REDACTED]"
    if finding_type == "email" and "@" in raw:
        local, domain = raw.split("@", 1)
        head = local[:2] if len(local) > 2 else local[:1]
        return f"{head}***@{domain}"
    if finding_type == "phone":
        digits = _digits_only(raw)
        return f"******{digits[-4:]}" if len(digits) >= 4 else "[PHONE-REDACTED]"
    if finding_type == "api_secret":
        return "[SECRET-REDACTED]"
    if len(raw) <= 4:
        return "****"
    return f"{raw[:2]}***{raw[-2:]}"


_AADHAAR_RE = re.compile(r"(?<!\d)[2-9]\d{3}[\s-]?\d{4}[\s-]?\d{4}(?!\d)")
_PAN_RE = re.compile(r"\b[A-Z]{5}[0-9]{4}[A-Z]\b")
_CARD_RE = re.compile(r"(?<!\d)(?:\d[ -]?){13,19}(?!\d)")
_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
_PHONE_RE = re.compile(
    r"(?<!\d)(?:\+?91[\s-]?)?[6-9]\d{9}(?!\d)|(?<!\d)\+[1-9]\d{0,2}[\s-]?\d{3,5}[\s-]?\d{4,6}(?!\d)"
)
_SECRET_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("aws_access_key", re.compile(r"\bAKIA[0-9A-Z]{16}\b")),
    ("github_token", re.compile(r"\bgh[pousr]_[A-Za-z0-9_]{20,}\b")),
    ("sk_api_key", re.compile(r"\bsk-[A-Za-z0-9_-]{20,}\b")),
    (
        "private_key_block",
        re.compile(r"-----BEGIN (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----"),
    ),
    (
        "generic_secret",
        re.compile(
            r"(?i)\b(?:api[_-]?key|secret[_-]?key|access[_-]?token|db[_-]?password|password)\s*[:=]\s*['\"]?([A-Za-z0-9_\-./+=]{10,})['\"]?"
        ),
    ),
]


def _redact_neighboring_sensitive_values(snippet: str) -> str:
    """Scrub any other PII or secrets that happen to fall inside the snippet window."""
    redacted = snippet

    for _label, pattern in _SECRET_PATTERNS:
        redacted = pattern.sub("[SECRET-REDACTED]", redacted)

    redacted = _AADHAAR_RE.sub(
        lambda m: "[AADHAAR-REDACTED]"
        if _verhoeff_valid(_digits_only(m.group(0)))
        else m.group(0),
        redacted,
    )
    redacted = _CARD_RE.sub(
        lambda m: _mask_value("credit_card", m.group(0))
        if _luhn_valid(_digits_only(m.group(0)))
        else m.group(0),
        redacted,
    )
    redacted = _PAN_RE.sub(lambda m: _mask_value("pan", m.group(0)), redacted)
    redacted = _EMAIL_RE.sub(lambda m: _mask_value("email", m.group(0)), redacted)
    redacted = _PHONE_RE.sub(lambda m: _mask_value("phone", m.group(0)), redacted)

    return redacted


def _build_masked_snippet(
    text: str,
    start: int,
    end: int,
    finding_type: str,
    raw_match: str,
    window: int = 40,
) -> str:
    snippet_start = max(0, start - window)
    snippet_end = min(len(text), end + window)
    prefix = text[snippet_start:start]
    suffix = text[end:snippet_end]
    masked = _mask_value(finding_type, raw_match)
    combined = f"{prefix}{masked}{suffix}"
    if raw_match and raw_match in combined:
        combined = combined.replace(raw_match, masked)
    combined = _redact_neighboring_sensitive_values(combined)
    combined = re.sub(r"\s+", " ", combined).strip()
    if snippet_start > 0:
        combined = f"...{combined}"
    if snippet_end < len(text):
        combined = f"{combined}..."
    return combined[:240]


def scan_text_for_sensitive_data(
    content_text: str,
    custom_rules: Iterable[PolicyRule] = (),
) -> list[DetectedFinding]:
    if not content_text or not content_text.strip():
        return []

    findings: list[DetectedFinding] = []

    # 1. Aadhaar (12-digit + Verhoeff checksum)
    aadhaar_matches = [
        m for m in _AADHAAR_RE.finditer(content_text) if _verhoeff_valid(_digits_only(m.group(0)))
    ]
    if aadhaar_matches:
        first = aadhaar_matches[0]
        findings.append(
            DetectedFinding(
                finding_type="aadhaar",
                severity="critical",
                detector_name="builtin_aadhaar_verhoeff",
                match_count=len(aadhaar_matches),
                masked_snippet=_build_masked_snippet(
                    content_text, first.start(), first.end(), "aadhaar", first.group(0)
                ),
            )
        )

    # 2. Credit Cards (13-19 digits + Luhn checksum)
    card_matches = [
        m for m in _CARD_RE.finditer(content_text) if _luhn_valid(_digits_only(m.group(0)))
    ]
    if card_matches:
        first = card_matches[0]
        findings.append(
            DetectedFinding(
                finding_type="credit_card",
                severity="critical",
                detector_name="builtin_card_luhn",
                match_count=len(card_matches),
                masked_snippet=_build_masked_snippet(
                    content_text, first.start(), first.end(), "credit_card", first.group(0)
                ),
            )
        )

    # 3. API Keys, Tokens & Private Keys
    for detector_label, pattern in _SECRET_PATTERNS:
        matches = list(pattern.finditer(content_text))
        if matches:
            first = matches[0]
            findings.append(
                DetectedFinding(
                    finding_type="api_secret",
                    severity="critical",
                    detector_name=f"builtin_{detector_label}",
                    match_count=len(matches),
                    masked_snippet=_build_masked_snippet(
                        content_text, first.start(), first.end(), "api_secret", first.group(0)
                    ),
                )
            )

    # 4. Indian PAN
    pan_matches = list(_PAN_RE.finditer(content_text))
    if pan_matches:
        first = pan_matches[0]
        findings.append(
            DetectedFinding(
                finding_type="pan",
                severity="high",
                detector_name="builtin_pan",
                match_count=len(pan_matches),
                masked_snippet=_build_masked_snippet(
                    content_text, first.start(), first.end(), "pan", first.group(0)
                ),
            )
        )

    # 5. Phone Numbers
    phone_matches = list(_PHONE_RE.finditer(content_text))
    if phone_matches:
        first = phone_matches[0]
        findings.append(
            DetectedFinding(
                finding_type="phone",
                severity="medium",
                detector_name="builtin_phone",
                match_count=len(phone_matches),
                masked_snippet=_build_masked_snippet(
                    content_text, first.start(), first.end(), "phone", first.group(0)
                ),
            )
        )

    # 6. Email Addresses
    email_matches = list(_EMAIL_RE.finditer(content_text))
    if email_matches:
        first = email_matches[0]
        findings.append(
            DetectedFinding(
                finding_type="email",
                severity="low",
                detector_name="builtin_email",
                match_count=len(email_matches),
                masked_snippet=_build_masked_snippet(
                    content_text, first.start(), first.end(), "email", first.group(0)
                ),
            )
        )

    # 7. Custom Policy Rules (keyword or regex)
    for rule in custom_rules:
        if not rule.is_active or not rule.pattern:
            continue
        try:
            if rule.rule_type == "regex":
                compiled = re.compile(rule.pattern, re.IGNORECASE)
            else:
                compiled = re.compile(re.escape(rule.pattern), re.IGNORECASE)
        except re.error:
            continue

        matches = list(compiled.finditer(content_text))
        if matches:
            first = matches[0]
            findings.append(
                DetectedFinding(
                    finding_type=rule.finding_type or "custom_policy",
                    severity=rule.severity or "medium",
                    detector_name=f"policy:{rule.name}",
                    match_count=len(matches),
                    masked_snippet=_build_masked_snippet(
                        content_text,
                        first.start(),
                        first.end(),
                        rule.finding_type or "custom_policy",
                        first.group(0),
                    ),
                    rule_id=rule.id,
                )
            )

    return findings