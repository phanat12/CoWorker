"""Encryption + field-validation unit tests (SPEC M2, 3.3, 4.1)."""
import base64
import os

os.environ.setdefault("SECRET_ENC_KEY", base64.b64encode(os.urandom(32)).decode())
os.environ.setdefault("ADMIN_PASSWORD_HASH", "x")
os.environ.setdefault("ENV", "development")

import pytest

from app.security import decrypt, encrypt
from app.services.fields import FieldError, validate_answers, validate_schema
from app.services.slipok import acct_matches, normalize_acct


def test_encrypt_decrypt_roundtrip():
    plaintext = "sup3r-secret-ป้าสวัสดี"
    token = encrypt(plaintext, "school_password")
    assert token.startswith("v1.")
    assert plaintext not in token
    assert decrypt(token, "school_password") == plaintext


def test_decrypt_wrong_field_key_fails():
    token = encrypt("hello", "school_password")
    with pytest.raises(Exception):
        decrypt(token, "other_key")  # AAD mismatch


def test_password_field_forced_secret():
    schema = validate_schema(
        [{"key": "pw", "label": "รหัส", "type": "password", "secret": False}]
    )
    assert schema[0]["secret"] is True


def test_select_requires_options():
    with pytest.raises(FieldError):
        validate_schema([{"key": "s", "label": "s", "type": "select", "options": []}])


def test_unknown_answer_key_rejected():
    schema = validate_schema([{"key": "name", "label": "ชื่อ", "type": "text"}])
    with pytest.raises(FieldError) as exc:
        validate_answers(schema, {"name": "a", "surprise": "b"})
    assert exc.value.http_status == 400


def test_answers_split_plain_and_secret():
    schema = validate_schema(
        [
            {"key": "email", "label": "อีเมล", "type": "email", "required": True},
            {"key": "pw", "label": "รหัส", "type": "password", "required": True},
        ]
    )
    plain, secret = validate_answers(schema, {"email": "a@b.co", "pw": "topsecret"})
    assert plain == {"email": "a@b.co"}
    assert secret == {"pw": "topsecret"}


def test_acct_matches_masked():
    assert normalize_acct("XXX-X-XX123-4") == "xxxxxx1234"
    # Same normalized length (10), digits align at the unmasked positions.
    assert acct_matches("XXX-X-XX123-4", "9999991234") is True
    assert acct_matches("xxx-x-x0209-x", "123-4-50209-1") is True
    # Different normalized length must never match.
    assert acct_matches("xxx-x-x0209", "123-4-50209-1") is False
