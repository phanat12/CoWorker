"""Customer order endpoints: create, view ticket, upload slip.

Note: no ``from __future__ import annotations`` here — FastAPI must see the
real ``UploadFile`` type at runtime for the multipart file parameter, and a
stringified forward-ref breaks its field-model generation.
"""
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, File, Request, UploadFile
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from ..db import get_db
from ..deps import ApiException, limiter
from ..models import Job, Order, Payment, Setting
from ..security import encrypt
from ..services import slipok as slipok_service
from ..services.codes import generate_code
from ..services.fields import FieldError, has_secret_field, validate_answers
from ..services.promptpay import build_promptpay
from .helpers import normalize_name, slots_used

router = APIRouter(prefix="/api", tags=["orders"])

# magic bytes for allowed image types (SPEC 6.4 step 4)
_MAGIC = {
    b"\xff\xd8\xff": "jpg",
    b"\x89PNG\r\n\x1a\n": "png",
    b"RIFF": "webp",  # RIFF....WEBP
}
_ALLOWED_EXT = {".jpg", ".jpeg", ".png", ".jfif", ".webp"}
_MAX_SLIP_BYTES = 5 * 1024 * 1024
_MAX_ATTEMPTS = 5


def _detect_image(data: bytes) -> bool:
    if data[:3] == b"\xff\xd8\xff":
        return True
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return True
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return True
    return False


async def _attempt_count(db: AsyncSession, order_id) -> int:
    """Count attempts that consumed a verification (verified/rejected)."""
    stmt = select(func.count()).select_from(Payment).where(
        Payment.order_id == order_id,
        Payment.result.in_(["verified", "rejected"]),
    )
    return int((await db.execute(stmt)).scalar() or 0)


def _ticket_dict(order: Order, attempts: int, include_qr: bool) -> dict:
    out = {
        "code": order.code,
        "job_title": order.job_title_snapshot,
        "customer_name": order.customer_name,
        "amount_satang": order.amount_satang,
        "status": order.status,
        "needs_review": order.needs_review,
        "payment_attempts": attempts,
        "slip_retry_after": order.slip_retry_after,
        "admin_note": order.admin_note if order.status == "done" else None,
        "created_at": order.created_at,
        "promptpay": None,
    }
    if include_qr and order.status == "awaiting_payment":
        out["promptpay"] = build_promptpay(order.amount_satang)
    return out


@router.post("/orders", status_code=201)
@limiter.limit("10/hour")
async def create_order(
    request: Request,
    payload: dict,
    db: AsyncSession = Depends(get_db),
):
    # Parse via pydantic-ish manual read to keep Thai errors consistent.
    from ..schemas import OrderCreate

    try:
        body = OrderCreate(**payload)
    except Exception:
        raise ApiException(422, "INVALID_BODY", "ข้อมูลที่ส่งมาไม่ถูกต้อง")

    customer_name = body.customer_name.strip()
    if len(customer_name) < 1:
        raise ApiException(422, "REQUIRED", "กรุณากรอกชื่อ", field="customer_name")

    job = await db.get(Job, body.job_id)
    if job is None:
        raise ApiException(404, "JOB_NOT_FOUND", "ไม่พบงานนี้")

    # 1. closed
    if not job.is_open:
        raise ApiException(409, "JOB_CLOSED", "งานนี้ปิดรับแล้ว")

    # 2. slot full
    if job.slot_limit is not None:
        used = await slots_used(db, job.id)
        if used >= job.slot_limit:
            raise ApiException(409, "JOB_FULL", "งานนี้เต็มแล้ว")

    schema = job.fields or []

    # 3. consent required if any secret field
    if has_secret_field(schema) and not body.consent:
        raise ApiException(422, "CONSENT_REQUIRED", "กรุณายินยอมการเก็บข้อมูลก่อนส่ง")

    # 4. validate answers → split plain / secret
    try:
        plain, secret_plain = validate_answers(schema, body.answers)
    except FieldError as e:
        raise ApiException(e.http_status, e.code, e.message, e.field)

    # 5. encrypt secrets
    encrypted = {k: encrypt(v, k) for k, v in secret_plain.items()}

    # Capture job values before the loop: a rollback expires the job instance,
    # and re-reading its attributes would trigger an illegal async lazy-load.
    job_id = job.id
    job_title = job.title
    job_price_satang = job.price_satang  # 7. lock price at order time
    contact = body.contact or None
    note = body.customer_note or None
    name_norm = normalize_name(customer_name)

    # 6. unique code, retry up to 5 times
    order = None
    for _ in range(5):
        candidate = Order(
            code=generate_code(),
            job_id=job_id,
            job_title_snapshot=job_title,
            customer_name=customer_name,
            customer_name_norm=name_norm,
            contact=contact,
            customer_note=note,
            answers=plain,
            secrets=encrypted,
            amount_satang=job_price_satang,
            status="awaiting_payment",
        )
        db.add(candidate)
        try:
            await db.flush()
            order = candidate
            break
        except IntegrityError:
            await db.rollback()
            continue

    if order is None:
        raise ApiException(500, "CODE_COLLISION", "ระบบสร้างรหัสงานไม่สำเร็จ กรุณาลองใหม่")

    await db.refresh(order)
    return _ticket_dict(order, attempts=0, include_qr=True)


@router.get("/orders/{code}")
async def get_order(code: str, db: AsyncSession = Depends(get_db)):
    order = (
        await db.execute(select(Order).where(Order.code == code.upper()))
    ).scalar_one_or_none()
    if order is None:
        raise ApiException(404, "ORDER_NOT_FOUND", "ไม่พบรหัสงานนี้")
    attempts = await _attempt_count(db, order.id)
    return _ticket_dict(order, attempts=attempts, include_qr=True)


@router.post("/orders/{code}/slip")
@limiter.limit("20/hour")
async def upload_slip(
    request: Request,
    code: str,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
):
    order = (
        await db.execute(select(Order).where(Order.code == code.upper()))
    ).scalar_one_or_none()
    if order is None:
        raise ApiException(404, "ORDER_NOT_FOUND", "ไม่พบรหัสงานนี้")

    # 1. must be awaiting payment
    if order.status != "awaiting_payment":
        raise ApiException(409, "ALREADY_PAID", "รายการนี้ยืนยันการชำระเงินแล้ว")

    # 2. retry_after gate
    now = datetime.now(timezone.utc)
    if order.slip_retry_after is not None and order.slip_retry_after > now:
        remaining = int((order.slip_retry_after - now).total_seconds() // 60) + 1
        raise ApiException(
            429, "RETRY_LATER", f"กรุณารออีกประมาณ {remaining} นาทีก่อนตรวจสลิปอีกครั้ง"
        )

    # 3. attempt cap
    attempts = await _attempt_count(db, order.id)
    if attempts >= _MAX_ATTEMPTS:
        order.needs_review = True
        await db.flush()
        raise ApiException(
            429, "TOO_MANY_ATTEMPTS",
            "ตรวจสลิปหลายครั้งแล้ว ระบบส่งให้ผู้ดูแลตรวจสอบ กรุณาติดต่อผู้ดูแล",
        )

    # 4. local file checks before hitting the API
    filename = (file.filename or "").lower()
    ext_ok = any(filename.endswith(e) for e in _ALLOWED_EXT)
    data = await file.read()
    if not ext_ok or not _detect_image(data):
        raise ApiException(422, "BAD_IMAGE", "ไฟล์นี้ไม่ใช่รูปภาพสลิป อัปได้เฉพาะ .jpg .png .webp")
    if len(data) > _MAX_SLIP_BYTES:
        raise ApiException(422, "FILE_TOO_LARGE", "ไฟล์ใหญ่เกิน 5 MB กรุณาย่อขนาดก่อน")

    # 5–7. verify
    verifier = slipok_service.get_verifier()
    check = await verifier.verify(data, file.filename or "slip.jpg", order.amount_satang)

    # 8/9. persist payment record (always, per SPEC 6.3)
    result_kind = "verified" if check.verified else (
        "retry_later" if check.retry_after and not check.counts_as_attempt else (
            "error" if check.needs_review else "rejected"
        )
    )

    # b. duplicate transRef guard against our own DB
    if check.verified and check.trans_ref:
        dup = (
            await db.execute(
                select(Payment).where(Payment.trans_ref == check.trans_ref)
            )
        ).scalar_one_or_none()
        if dup is not None:
            check.verified = False
            check.http_status = 422
            check.message = "สลิปนี้ถูกใช้ยืนยันไปแล้ว กรุณาใช้สลิปของรายการล่าสุด"
            check.reject_reason = "SLIP_REUSED"
            result_kind = "rejected"

    # Store trans_ref only on the verified row — that is what the unique
    # constraint guards against reuse. Rejected/error rows keep the ref in
    # raw_response for evidence but leave the column null to avoid collisions.
    payment = Payment(
        order_id=order.id,
        attempt_no=attempts + 1,
        trans_ref=check.trans_ref if check.verified else None,
        amount_satang=check.amount_satang,
        sender_name=check.sender_name,
        receiver_name=check.receiver_name,
        trans_timestamp=check.trans_timestamp,
        result=result_kind,
        slipok_code=check.slipok_code,
        reject_reason=check.reject_reason,
        raw_response=check.raw_response or None,
    )
    db.add(payment)

    # retry_after gate for next attempt
    if check.retry_after is not None:
        order.slip_retry_after = check.retry_after

    if check.needs_review:
        order.needs_review = True

    # 10. admin alert flag
    if check.admin_alert:
        await _set_alert_flag(db, check.slipok_code)

    if check.verified:
        order.status = "queued"
        order.paid_at = now
        order.needs_review = False

    try:
        await db.flush()
    except IntegrityError:
        # transRef uniqueness lost the race — treat as reuse.
        await db.rollback()
        raise ApiException(422, "SLIP_REUSED", "สลิปนี้ถูกใช้ยืนยันไปแล้ว")

    await db.refresh(order)
    new_attempts = await _attempt_count(db, order.id)

    body = {
        "verified": check.verified,
        "message": check.message,
        "reject_reason": check.reject_reason,
        "order": _ticket_dict(order, attempts=new_attempts, include_qr=not check.verified),
    }
    if check.http_status >= 400:
        # Return the ticket-bearing body but with the proper error status.
        from fastapi.responses import JSONResponse

        return JSONResponse(status_code=check.http_status, content=_jsonable(body))
    return body


async def _set_alert_flag(db: AsyncSession, code: int | None) -> None:
    setting = await db.get(Setting, "slipok_alert")
    value = {"code": code, "at": datetime.now(timezone.utc).isoformat()}
    if setting is None:
        db.add(Setting(key="slipok_alert", value=value))
    else:
        setting.value = value
    await db.flush()


def _jsonable(obj):
    from fastapi.encoders import jsonable_encoder

    return jsonable_encoder(obj)
