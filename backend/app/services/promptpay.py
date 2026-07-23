"""PromptPay QR generation (SPEC 6.1).

Builds an EMVCo/Thai QR Payment payload with the amount baked in, renders it
to a PNG, and returns a base64 data URL. Generated fresh per request — never
cached.

The payload builder is a pure-Python port of the well-known EMVCo TLV format
(the same one used by the reference ``promptpay-qr`` implementations). It
avoids the ``promptpay`` PyPI package, whose ``libscrc`` dependency requires a
C compiler and has no prebuilt wheel on Windows/py3.11.
"""
from __future__ import annotations

import base64
import io
import re

import qrcode

from ..config import settings

_AID = "A000000677010111"  # PromptPay Merchant Account Information AID


def _tlv(tag: str, value: str) -> str:
    return f"{tag}{len(value):02d}{value}"


def _crc16_ccitt_false(data: str) -> str:
    """CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF) as required by EMVCo."""
    crc = 0xFFFF
    for ch in data.encode("ascii"):
        crc ^= ch << 8
        for _ in range(8):
            if crc & 0x8000:
                crc = ((crc << 1) ^ 0x1021) & 0xFFFF
            else:
                crc = (crc << 1) & 0xFFFF
    return f"{crc:04X}"


def _classify_target(digits: str) -> str:
    """Pick the merchant-info sub-tag: 01 mobile, 02 tax ID, 03 e-wallet.

    MUST classify by the length of the raw digit string *before* mobile
    numbers get reformatted/padded to 13 characters below - checking the
    post-format length here would misclassify every mobile number as a
    13-digit Tax ID, which real banking apps then fail to resolve to any
    account (this was a real bug: the QR rendered fine but didn't scan).
    """
    if len(digits) >= 15:
        return "03"  # e-Wallet ID
    if len(digits) >= 13:
        return "02"  # National ID / Tax ID
    return "01"  # Mobile number


def _format_target(digits: str) -> str:
    """13-char merchant-info value. Tax/e-wallet IDs pass through as-is;
    mobile numbers get their leading 0 replaced with 66 then zero-padded,
    e.g. '0812345678' -> '66812345678' -> '0066812345678'."""
    if len(digits) >= 13:
        return digits
    if digits.startswith("0"):
        digits = "66" + digits[1:]
    return digits.zfill(13)


def build_payload(amount_satang: int) -> str:
    """Return the PromptPay EMVCo payload string with the amount included."""
    amount_baht = amount_satang / 100
    digits = re.sub(r"\D", "", settings.PROMPTPAY_ID)
    if not digits:
        raise ValueError(f"invalid PromptPay ID: {settings.PROMPTPAY_ID!r}")

    target_tag = _classify_target(digits)
    target_value = _format_target(digits)
    merchant_info = _tlv("00", _AID) + _tlv(target_tag, target_value)

    data = (
        _tlv("00", "01")  # Payload Format Indicator
        + _tlv("01", "12")  # Point of Initiation Method: 12 = dynamic (has amount)
        + _tlv("29", merchant_info)  # Merchant Account Information — PromptPay
        + _tlv("53", "764")  # Currency: THB
        + _tlv("54", f"{amount_baht:.2f}")  # Transaction amount
        + _tlv("58", "TH")  # Country code
    )

    data_with_checksum_id = data + "6304"
    return data_with_checksum_id + _crc16_ccitt_false(data_with_checksum_id)


def render_qr_png_base64(payload: str) -> str:
    """Render a payload to a PNG and return a base64 data URL."""
    img = qrcode.make(payload)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    encoded = base64.b64encode(buf.getvalue()).decode()
    return f"data:image/png;base64,{encoded}"


def build_promptpay(amount_satang: int) -> dict:
    """Return the ``promptpay`` object embedded in order responses."""
    payload = build_payload(amount_satang)
    return {
        "payload": payload,
        "qr_png_base64": render_qr_png_base64(payload),
        "payee_name": settings.PROMPTPAY_PAYEE_NAME,
    }
