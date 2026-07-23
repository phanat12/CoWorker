"""JWT, password hashing, and AES-256-GCM encryption for secret answers.

There is exactly one code path that decrypts secrets (``decrypt``), used only
by the admin order-detail endpoint. Plaintext must never be logged.
"""
from __future__ import annotations

import base64
import os
from datetime import datetime, timedelta, timezone

import jwt
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from passlib.context import CryptContext

from .config import settings

_pwd = CryptContext(schemes=["argon2", "bcrypt"], deprecated="auto")

_ALGO = "HS256"
_ADMIN_SUBJECT = "admin"


# ── password ────────────────────────────────────────────────
def hash_password(raw: str) -> str:
    return _pwd.hash(raw)


def verify_password(raw: str, hashed: str) -> bool:
    try:
        return _pwd.verify(raw, hashed)
    except Exception:
        return False


# ── JWT ─────────────────────────────────────────────────────
def create_admin_token() -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": _ADMIN_SUBJECT,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(hours=settings.JWT_TTL_HOURS)).timestamp()),
    }
    return jwt.encode(payload, settings.JWT_SECRET, algorithm=_ALGO)


def verify_admin_token(token: str) -> bool:
    try:
        payload = jwt.decode(token, settings.JWT_SECRET, algorithms=[_ALGO])
    except jwt.PyJWTError:
        return False
    return payload.get("sub") == _ADMIN_SUBJECT


# ── AES-256-GCM ─────────────────────────────────────────────
def _b64url(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def _b64url_decode(text: str) -> bytes:
    pad = "=" * (-len(text) % 4)
    return base64.urlsafe_b64decode(text + pad)


def _aad(field_key: str) -> bytes:
    return f"order_field:{field_key}".encode()


def encrypt(plaintext: str, field_key: str) -> str:
    """Return ``v1.<nonce_b64url>.<ciphertext_b64url>`` for a secret answer."""
    aes = AESGCM(settings.enc_key_bytes)
    nonce = os.urandom(12)
    ct = aes.encrypt(nonce, plaintext.encode("utf-8"), _aad(field_key))
    return f"v1.{_b64url(nonce)}.{_b64url(ct)}"


def decrypt(stored: str, field_key: str) -> str:
    """Reverse of :func:`encrypt`. Raises ``ValueError`` on malformed input."""
    try:
        version, nonce_b64, ct_b64 = stored.split(".", 2)
    except ValueError as exc:
        raise ValueError("malformed ciphertext") from exc
    if version != "v1":
        raise ValueError(f"unsupported ciphertext version: {version}")
    aes = AESGCM(settings.enc_key_bytes)
    plaintext = aes.decrypt(
        _b64url_decode(nonce_b64), _b64url_decode(ct_b64), _aad(field_key)
    )
    return plaintext.decode("utf-8")
