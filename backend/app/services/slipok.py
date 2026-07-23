"""Slip verification (SPEC 6.2–6.7).

Strategy pattern: ``SlipOKVerifier`` calls the real SlipOK API, ``ManualVerifier``
routes every slip to admin review. Selected by config so the whole app keeps
working with SlipOK disabled.

The returned :class:`SlipCheck` tells the router exactly what to do: whether the
payment is verified, the HTTP status/message to return to the customer, whether
this counts as an attempt, whether the order needs review, and how long (if any)
to block re-uploads.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone

import httpx

from ..config import settings

# ── receiver verification (SPEC 6.5) ────────────────────────
_TITLE_PREFIXES = ("นาย", "นางสาว", "นาง", "mr.", "mr", "ms.", "ms", "mrs.", "mrs")


def normalize_acct(v: str) -> str:
    """'XXX-X-XX123-4' -> 'xxxxxx1234' (keep digits and x/X, lowercase)."""
    return "".join(c for c in (v or "") if c.isdigit() or c in "xX").lower()


def acct_matches(masked: str, real: str) -> bool:
    m, r = normalize_acct(masked), normalize_acct(real)
    if not m or not r or len(m) != len(r):
        return False
    return all(a == "x" or a == b for a, b in zip(m, r))


def _normalize_name(v: str) -> str:
    name = (v or "").strip().lower()
    name = " ".join(name.split())
    for prefix in _TITLE_PREFIXES:
        if name.startswith(prefix):
            name = name[len(prefix):].strip()
            break
    return " ".join(name.split())


def _name_matches(masked: str, real: str) -> bool:
    m, r = _normalize_name(masked), _normalize_name(real)
    if not m or not r:
        return False
    # Names are truncated by the bank; substring / startswith either way.
    shorter, longer = (m, r) if len(m) <= len(r) else (r, m)
    return longer.startswith(shorter) or shorter in longer


def verify_receiver(data: dict) -> bool:
    """Verify the slip's receiver against our configured account (SPEC 6.5).

    Both account and name must pass. If the corresponding env is blank, that
    check is skipped (acceptable because ``log: true`` makes SlipOK reject
    wrong receivers with error 1014 anyway).
    """
    receiver = data.get("receiver") or {}

    want_acct = settings.PROMPTPAY_RECEIVER_ACCOUNT.strip()
    want_name = settings.PROMPTPAY_RECEIVER_NAME.strip()

    account_ok = True
    if want_acct:
        candidates = [
            (receiver.get("account") or {}).get("value"),
            (receiver.get("proxy") or {}).get("value"),
            data.get("ref1"),
        ]
        account_ok = any(acct_matches(c, want_acct) for c in candidates if c)

    name_ok = True
    if want_name:
        candidates = [receiver.get("displayName"), receiver.get("name")]
        name_ok = any(_name_matches(c, want_name) for c in candidates if c)

    return account_ok and name_ok


# ── result object ───────────────────────────────────────────
@dataclass
class SlipCheck:
    verified: bool
    http_status: int
    message: str
    counts_as_attempt: bool = False
    needs_review: bool = False
    retry_after: datetime | None = None
    reject_reason: str | None = None
    slipok_code: int | None = None
    trans_ref: str | None = None
    sender_name: str | None = None
    receiver_name: str | None = None
    amount_satang: int | None = None
    trans_timestamp: datetime | None = None
    raw_response: dict = field(default_factory=dict)
    admin_alert: bool = False  # error 1001–1004 / 1015


_REVIEW_MESSAGE = (
    "ระบบตรวจสลิปอัตโนมัติไม่พร้อมใช้งานชั่วคราว "
    "สลิปของคุณถูกส่งให้ผู้ดูแลตรวจแล้ว จะอัปเดตสถานะให้ภายหลัง"
)


def _parse_ts(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None


class BaseVerifier:
    async def verify(self, image_bytes: bytes, filename: str,
                     amount_satang: int) -> SlipCheck:  # pragma: no cover
        raise NotImplementedError


class ManualVerifier(BaseVerifier):
    """Used when SlipOK is disabled: every slip goes to admin review."""

    async def verify(self, image_bytes: bytes, filename: str,
                     amount_satang: int) -> SlipCheck:
        return SlipCheck(
            verified=False,
            http_status=200,
            message=_REVIEW_MESSAGE,
            counts_as_attempt=False,
            needs_review=True,
        )


class SlipOKVerifier(BaseVerifier):
    BASE = "https://api.slipok.com/api/line/apikey"

    def __init__(self):
        self.branch_id = settings.SLIPOK_BRANCH_ID
        self.api_key = settings.SLIPOK_API_KEY

    async def verify(self, image_bytes: bytes, filename: str,
                     amount_satang: int) -> SlipCheck:
        amount_baht = round(amount_satang / 100, 2)
        url = f"{self.BASE}/{self.branch_id}"
        headers = {"x-authorization": self.api_key}
        files = {"files": (filename, image_bytes)}
        data = {"log": "true", "amount": str(amount_baht)}

        timeout = httpx.Timeout(connect=5.0, read=20.0, write=20.0, pool=5.0)
        resp = None
        for attempt in range(2):  # retry once, only on network/timeout errors
            try:
                async with httpx.AsyncClient(timeout=timeout) as client:
                    resp = await client.post(
                        url, headers=headers, files=files, data=data
                    )
                break
            except (httpx.TimeoutException, httpx.TransportError):
                if attempt == 1:
                    return SlipCheck(
                        verified=False,
                        http_status=200,
                        message=_REVIEW_MESSAGE,
                        counts_as_attempt=False,
                        needs_review=True,
                        reject_reason="slipok_network_error",
                    )

        assert resp is not None
        try:
            body = resp.json()
        except Exception:
            body = {}

        if resp.status_code == 200 and body.get("success"):
            return self._handle_success(body, amount_satang)
        return self._handle_error(body, amount_satang)

    # ── success path (SPEC 6.4 step 7) ──────────────────────
    def _handle_success(self, body: dict, amount_satang: int) -> SlipCheck:
        data = body.get("data") or {}
        trans_ref = data.get("transRef")
        slip_amount_satang = round(float(data.get("amount", 0)) * 100)
        ts = _parse_ts(data.get("transTimestamp"))
        sender_name = (data.get("sender") or {}).get("displayName")
        receiver_name = (data.get("receiver") or {}).get("displayName")

        base = dict(
            slipok_code=None,
            trans_ref=trans_ref,
            sender_name=sender_name,
            receiver_name=receiver_name,
            amount_satang=slip_amount_satang,
            trans_timestamp=ts,
            raw_response=body,
            counts_as_attempt=True,
        )

        # a. amount
        if slip_amount_satang != amount_satang:
            return SlipCheck(
                verified=False,
                http_status=422,
                message=(
                    f"ยอดในสลิปคือ ฿{slip_amount_satang / 100:.2f} "
                    f"แต่งานนี้ราคา ฿{amount_satang / 100:.2f} กรุณาโอนใหม่ให้ตรงยอด"
                ),
                reject_reason="AMOUNT_MISMATCH",
                **base,
            )

        # c. timestamp within last 7 days
        if ts is not None:
            now = datetime.now(timezone.utc)
            age_days = (now - ts).total_seconds() / 86400
            if age_days > 7:
                return SlipCheck(
                    verified=False,
                    http_status=422,
                    message="สลิปนี้เก่าเกินไป กรุณาใช้สลิปของรายการล่าสุด",
                    reject_reason="SLIP_TOO_OLD",
                    **base,
                )

        # d. receiver
        if not verify_receiver(data):
            return SlipCheck(
                verified=False,
                http_status=422,
                message="สลิปนี้โอนไปบัญชีอื่น กรุณาสแกน QR ในหน้านี้เท่านั้น",
                reject_reason="WRONG_RECEIVER",
                **base,
            )

        # b. duplicate transRef is enforced by the router against the DB
        # (unique constraint) — here we mark it verified.
        return SlipCheck(
            verified=True,
            http_status=200,
            message="ยืนยันการชำระเงินเรียบร้อย",
            **base,
        )

    # ── error path (SPEC 6.3) ───────────────────────────────
    def _handle_error(self, body: dict, amount_satang: int) -> SlipCheck:
        code = body.get("code")
        api_message = body.get("message") or ""
        data = body.get("data") or {}
        trans_ref = data.get("transRef")

        base = dict(
            slipok_code=code if isinstance(code, int) else None,
            trans_ref=trans_ref,
            raw_response=body,
        )

        # System / config problems: never punish the customer, alert admin.
        if code in (1000, 1001, 1002, 1003, 1004, 1015):
            return SlipCheck(
                verified=False,
                http_status=200,
                message=_REVIEW_MESSAGE,
                counts_as_attempt=False,
                needs_review=True,
                admin_alert=code in (1001, 1002, 1003, 1004, 1015),
                reject_reason=f"slipok_{code}",
                **base,
            )

        # Image problems (customer must retake): count attempt, 422.
        if code in (1005, 1006, 1007, 1008, 1011):
            messages = {
                1005: "ไฟล์นี้ไม่ใช่รูปภาพ อัปได้เฉพาะ .jpg .png .webp",
                1006: "อ่านรูปไม่ได้ ลองแคปหน้าจอสลิปใหม่อีกครั้ง",
                1007: "ถ่ายให้เห็น QR มุมขวาล่างของสลิปให้ชัด",
                1008: "รูปนี้ไม่ใช่สลิปโอนเงิน",
                1011: "ตรวจไม่พบรายการโอนนี้ในระบบธนาคาร",
            }
            # Do not hardcode from code alone — prefer SlipOK's message (SPEC 6.3).
            return SlipCheck(
                verified=False,
                http_status=422,
                message=api_message or messages.get(code, "อ่านสลิปไม่ได้ กรุณาลองใหม่"),
                counts_as_attempt=True,
                reject_reason=f"slipok_{code}",
                **base,
            )

        # 1009: bank data glitch — no quota spent, retry in 15 min, no attempt.
        if code == 1009:
            return SlipCheck(
                verified=False,
                http_status=422,
                message="ระบบธนาคารขัดข้องชั่วคราว ลองใหม่ในอีก 15 นาที",
                counts_as_attempt=False,
                retry_after=self._retry_after(15),
                reject_reason="slipok_1009",
                **base,
            )

        # 1010: BBL/SCB delay — read data.delay, block until then.
        if code == 1010:
            delay = int(data.get("delay") or 15)
            bank_name = data.get("bankName") or "ที่คุณใช้"
            retry_at = self._retry_after(delay)
            return SlipCheck(
                verified=False,
                http_status=422,
                message=(
                    f"สลิปธนาคาร{bank_name} ต้องรออีก {delay} นาทีถึงตรวจได้ "
                    "กดตรวจอีกครั้งได้เมื่อครบเวลา"
                ),
                counts_as_attempt=False,
                retry_after=retry_at,
                reject_reason="slipok_1010",
                **base,
            )

        # 1012: duplicate slip.
        if code == 1012:
            ts = data.get("transTimestamp") or ""
            return SlipCheck(
                verified=False,
                http_status=422,
                message=api_message or f"สลิปนี้ถูกใช้ยืนยันไปแล้วเมื่อ {ts}",
                counts_as_attempt=True,
                reject_reason="slipok_1012",
                **base,
            )

        # 1013: amount mismatch (SlipOK's own check).
        if code == 1013:
            slip_amount = data.get("amount")
            msg = api_message
            if slip_amount is not None:
                msg = (
                    f"ยอดในสลิปคือ ฿{float(slip_amount):.2f} "
                    f"แต่งานนี้ราคา ฿{amount_satang / 100:.2f}"
                )
            return SlipCheck(
                verified=False,
                http_status=422,
                message=msg or "ยอดในสลิปไม่ตรงกับราคางาน",
                counts_as_attempt=True,
                reject_reason="slipok_1013",
                **base,
            )

        # 1014: wrong receiver.
        if code == 1014:
            return SlipCheck(
                verified=False,
                http_status=422,
                message=api_message or "โอนผิดบัญชี กรุณาสแกน QR ในหน้านี้เท่านั้น",
                counts_as_attempt=True,
                reject_reason="slipok_1014",
                **base,
            )

        # Unknown / timeout / other: needs review, do not punish.
        return SlipCheck(
            verified=False,
            http_status=200,
            message=_REVIEW_MESSAGE,
            counts_as_attempt=False,
            needs_review=True,
            reject_reason=f"slipok_unknown_{code}",
            **base,
        )

    @staticmethod
    def _retry_after(minutes: int) -> datetime:
        from datetime import timedelta

        return datetime.now(timezone.utc) + timedelta(minutes=minutes)


def get_verifier() -> BaseVerifier:
    if settings.slipok_active:
        return SlipOKVerifier()
    return ManualVerifier()


# ── quota (SPEC 6.6) ────────────────────────────────────────
async def fetch_quota() -> dict | None:
    if not settings.slipok_active:
        return None
    url = f"{SlipOKVerifier.BASE}/{settings.SLIPOK_BRANCH_ID}/quota"
    headers = {"x-authorization": settings.SLIPOK_API_KEY}
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(10.0)) as client:
            resp = await client.get(url, headers=headers)
            body = resp.json()
    except Exception:
        return None
    if not body.get("success"):
        return None
    return body.get("data")
