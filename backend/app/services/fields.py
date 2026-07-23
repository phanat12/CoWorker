"""Field schema validation and answer validation (SPEC 3.3).

Two responsibilities:
  * ``validate_schema`` — enforce the rules an admin's field list must obey
    before it is stored on a job.
  * ``validate_answers`` — enforce a customer's submitted answers against a
    job's stored schema, splitting them into plain / secret buckets.

All error messages are Thai (user-facing). Backend is the source of truth;
frontend validation is advisory only.
"""
from __future__ import annotations

import re
from dataclasses import dataclass

KEY_RE = re.compile(r"^[a-z][a-z0-9_]{0,39}$")

SUPPORTED_TYPES = {
    "text",
    "textarea",
    "email",
    "password",
    "number",
    "tel",
    "url",
    "date",
    "select",
    "checkbox",
}

DEFAULT_MAX_LENGTH = 500
TEXTAREA_MAX_LENGTH = 4000
MAX_FIELDS = 20

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_URL_RE = re.compile(r"^https?://\S+$", re.IGNORECASE)
_TEL_RE = re.compile(r"^[0-9+\-\s()]{4,20}$")
_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


class FieldError(Exception):
    """Raised on invalid schema or answers. Carries an error code + field."""

    def __init__(self, code: str, message: str, field: str | None = None,
                 http_status: int = 422):
        super().__init__(message)
        self.code = code
        self.message = message
        self.field = field
        self.http_status = http_status


@dataclass
class NormalizedField:
    key: str
    label: str
    type: str
    required: bool
    secret: bool
    placeholder: str
    help: str
    options: list[str]
    max_length: int


def _default_max_length(ftype: str) -> int:
    return TEXTAREA_MAX_LENGTH if ftype == "textarea" else DEFAULT_MAX_LENGTH


def validate_schema(fields: list[dict]) -> list[dict]:
    """Validate and normalise an admin-supplied field list.

    Returns the normalised list to store. Raises ``FieldError`` (400) on any
    violation of SPEC 3.3.
    """
    if not isinstance(fields, list):
        raise FieldError("INVALID_SCHEMA", "โครงสร้างช่องกรอกไม่ถูกต้อง", http_status=400)
    if len(fields) > MAX_FIELDS:
        raise FieldError(
            "TOO_MANY_FIELDS",
            f"หนึ่งงานมีช่องกรอกได้ไม่เกิน {MAX_FIELDS} ช่อง",
            http_status=400,
        )

    seen_keys: set[str] = set()
    normalized: list[dict] = []

    for raw in fields:
        if not isinstance(raw, dict):
            raise FieldError("INVALID_SCHEMA", "ช่องกรอกไม่ถูกต้อง", http_status=400)

        key = str(raw.get("key", "")).strip()
        if not KEY_RE.match(key):
            raise FieldError(
                "INVALID_KEY",
                f"key ของช่องกรอกไม่ถูกต้อง: '{key}'",
                field=key,
                http_status=400,
            )
        if key in seen_keys:
            raise FieldError(
                "DUPLICATE_KEY", f"key ซ้ำกัน: '{key}'", field=key, http_status=400
            )
        seen_keys.add(key)

        ftype = str(raw.get("type", "text"))
        if ftype not in SUPPORTED_TYPES:
            raise FieldError(
                "INVALID_TYPE",
                f"ชนิดช่องกรอกไม่รองรับ: '{ftype}'",
                field=key,
                http_status=400,
            )

        # Rule 2: password is always secret, regardless of submitted value.
        secret = bool(raw.get("secret", False))
        if ftype == "password":
            secret = True

        options = raw.get("options") or []
        if not isinstance(options, list):
            options = []
        options = [str(o) for o in options if str(o).strip() != ""]
        # Rule 3: select requires at least one option.
        if ftype == "select" and len(options) == 0:
            raise FieldError(
                "SELECT_NEEDS_OPTIONS",
                f"ช่องแบบเลือก '{key}' ต้องมีตัวเลือกอย่างน้อย 1 รายการ",
                field=key,
                http_status=400,
            )

        max_length = raw.get("max_length")
        if not isinstance(max_length, int) or max_length <= 0:
            max_length = _default_max_length(ftype)

        normalized.append(
            {
                "key": key,
                "label": str(raw.get("label", key)) or key,
                "type": ftype,
                "required": bool(raw.get("required", False)),
                "secret": secret,
                "placeholder": str(raw.get("placeholder", "")),
                "help": str(raw.get("help", "")),
                "options": options,
                "max_length": max_length,
            }
        )

    return normalized


def _validate_value(field: dict, value) -> str:
    """Validate a single answer against its field. Returns the string value."""
    key = field["key"]
    label = field["label"]
    ftype = field["type"]

    if ftype == "checkbox":
        # Checkbox arrives as bool-ish; store canonical string.
        truthy = value in (True, "true", "True", "on", "1", 1)
        if field["required"] and not truthy:
            raise FieldError(
                "REQUIRED", f"กรุณาติ๊ก{label}", field=key, http_status=422
            )
        return "true" if truthy else "false"

    text = "" if value is None else str(value).strip()

    if field["required"] and text == "":
        raise FieldError("REQUIRED", f"กรุณากรอก{label}", field=key, http_status=422)

    if text == "":
        return ""

    if len(text) > field["max_length"]:
        raise FieldError(
            "TOO_LONG",
            f"{label}ยาวเกินกำหนด (ไม่เกิน {field['max_length']} ตัวอักษร)",
            field=key,
            http_status=422,
        )

    if ftype == "email" and not _EMAIL_RE.match(text):
        raise FieldError("INVALID_FIELD", f"รูปแบบ{label}ไม่ถูกต้อง", field=key)
    if ftype == "url" and not _URL_RE.match(text):
        raise FieldError("INVALID_FIELD", f"{label}ต้องขึ้นต้นด้วย http:// หรือ https://", field=key)
    if ftype == "tel" and not _TEL_RE.match(text):
        raise FieldError("INVALID_FIELD", f"รูปแบบ{label}ไม่ถูกต้อง", field=key)
    if ftype == "number":
        try:
            float(text)
        except ValueError:
            raise FieldError("INVALID_FIELD", f"{label}ต้องเป็นตัวเลข", field=key)
    if ftype == "date" and not _DATE_RE.match(text):
        raise FieldError("INVALID_FIELD", f"รูปแบบวันที่ของ{label}ไม่ถูกต้อง", field=key)
    if ftype == "select" and text not in field["options"]:
        raise FieldError("INVALID_FIELD", f"ตัวเลือกของ{label}ไม่ถูกต้อง", field=key)

    return text


def validate_answers(
    schema: list[dict], answers: dict
) -> tuple[dict[str, str], dict[str, str]]:
    """Validate submitted answers against a job schema.

    Returns ``(plain_answers, secret_plaintext)``. The caller encrypts the
    secret bucket before persisting. Raises ``FieldError``.
    """
    if not isinstance(answers, dict):
        raise FieldError("INVALID_FIELD", "รูปแบบคำตอบไม่ถูกต้อง", http_status=400)

    schema_keys = {f["key"] for f in schema}

    # Rule 4: unknown key rejects the whole order (400), no silent drop.
    for key in answers:
        if key not in schema_keys:
            raise FieldError(
                "UNKNOWN_FIELD",
                f"มีข้อมูลที่ไม่ตรงกับแบบฟอร์ม: '{key}'",
                field=key,
                http_status=400,
            )

    plain: dict[str, str] = {}
    secret: dict[str, str] = {}

    for field in schema:
        value = answers.get(field["key"])
        cleaned = _validate_value(field, value)
        if field["secret"]:
            # Do not store empty secrets.
            if cleaned != "":
                secret[field["key"]] = cleaned
        else:
            plain[field["key"]] = cleaned

    return plain, secret


def has_secret_field(schema: list[dict]) -> bool:
    return any(f.get("secret") for f in schema)
