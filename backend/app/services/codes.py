"""Random 6-character order codes.

Alphabet excludes 0/O/1/I/L to avoid visual confusion (SPEC 5.1 step 6).
"""
from __future__ import annotations

import secrets

_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
_LENGTH = 6


def generate_code() -> str:
    return "".join(secrets.choice(_ALPHABET) for _ in range(_LENGTH))
