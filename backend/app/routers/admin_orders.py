"""Admin order management: list, detail (decrypt), status, purge, export."""
from __future__ import annotations

import csv
import io
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import StreamingResponse
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..config import settings
from ..db import get_db
from ..deps import AdminGuard, ApiException
from ..models import Order, Payment, SecretAccessLog
from ..schemas import OrderAdminUpdate
from ..security import decrypt
from ..services.purge import purge_order_secrets

router = APIRouter(prefix="/api/admin", tags=["admin-orders"], dependencies=[AdminGuard])

# Allowed status transitions (SPEC 5.2).
_TRANSITIONS = {
    "awaiting_payment": {"queued", "cancelled"},
    "queued": {"done", "awaiting_payment", "cancelled"},
    "done": {"queued"},
    "cancelled": set(),
}


def _order_row(o: Order) -> dict:
    return {
        "id": str(o.id),
        "code": o.code,
        "customer_name": o.customer_name,
        "job_title": o.job_title_snapshot,
        "amount_satang": o.amount_satang,
        "status": o.status,
        "needs_review": o.needs_review,
        "created_at": o.created_at,
        "done_at": o.done_at,
    }


@router.get("/orders")
async def list_orders(
    status: str | None = None,
    job_id: uuid.UUID | None = None,
    q: str | None = None,
    page: int = Query(1, ge=1),
    per_page: int = Query(50, ge=1, le=200),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(Order)
    if status:
        stmt = stmt.where(Order.status == status)
    if job_id:
        stmt = stmt.where(Order.job_id == job_id)
    if q:
        like = f"%{q.strip().lower()}%"
        stmt = stmt.where(
            or_(
                func.lower(Order.customer_name).like(like),
                func.lower(Order.code).like(like),
            )
        )

    total = int(
        (await db.execute(select(func.count()).select_from(stmt.subquery()))).scalar() or 0
    )
    stmt = stmt.order_by(Order.created_at.desc()).offset((page - 1) * per_page).limit(per_page)
    orders = (await db.execute(stmt)).scalars().all()
    return {
        "rows": [_order_row(o) for o in orders],
        "total": total,
        "page": page,
        "per_page": per_page,
    }


@router.get("/orders/{order_id}")
async def get_order_detail(
    order_id: uuid.UUID, request: Request, db: AsyncSession = Depends(get_db)
):
    order = await db.get(Order, order_id)
    if order is None:
        raise ApiException(404, "ORDER_NOT_FOUND", "ไม่พบออร์เดอร์นี้")

    # Decrypt secrets — the only place in the system that does this.
    decrypted: dict[str, str] = {}
    if order.secrets:
        for key, stored in order.secrets.items():
            try:
                decrypted[key] = decrypt(stored, key)
            except Exception:
                decrypted[key] = "«ถอดรหัสไม่สำเร็จ»"

    # MUST log every decryption access.
    if order.secrets:
        db.add(
            SecretAccessLog(
                order_id=order.id,
                ip=request.client.host if request.client else None,
                user_agent=request.headers.get("user-agent"),
            )
        )
        await db.flush()

    payments = (
        await db.execute(
            select(Payment).where(Payment.order_id == order.id).order_by(Payment.created_at)
        )
    ).scalars().all()

    return {
        "id": str(order.id),
        "code": order.code,
        "job_title": order.job_title_snapshot,
        "customer_name": order.customer_name,
        "contact": order.contact,
        "customer_note": order.customer_note,
        "admin_note": order.admin_note,
        "amount_satang": order.amount_satang,
        "status": order.status,
        "needs_review": order.needs_review,
        "answers": order.answers or {},
        "secrets": decrypted,
        "secrets_purged_at": order.secrets_purged_at,
        "paid_at": order.paid_at,
        "done_at": order.done_at,
        "created_at": order.created_at,
        "payments": [
            {
                "attempt_no": p.attempt_no,
                "result": p.result,
                "slipok_code": p.slipok_code,
                "reject_reason": p.reject_reason,
                "amount_satang": p.amount_satang,
                "sender_name": p.sender_name,
                "trans_ref": p.trans_ref,
                "trans_timestamp": p.trans_timestamp,
                "created_at": p.created_at,
            }
            for p in payments
        ],
    }


@router.patch("/orders/{order_id}")
async def update_order(
    order_id: uuid.UUID, body: OrderAdminUpdate, db: AsyncSession = Depends(get_db)
):
    order = await db.get(Order, order_id)
    if order is None:
        raise ApiException(404, "ORDER_NOT_FOUND", "ไม่พบออร์เดอร์นี้")

    warning: str | None = None

    if body.status is not None and body.status != order.status:
        allowed = _TRANSITIONS.get(order.status, set())
        if body.status not in allowed:
            raise ApiException(
                409, "INVALID_TRANSITION",
                f"เปลี่ยนสถานะจาก '{order.status}' เป็น '{body.status}' ไม่ได้",
            )
        now = datetime.now(timezone.utc)
        # done → queued warning if secrets already purged
        if order.status == "done" and body.status == "queued" and not order.secrets:
            warning = "ข้อมูลลับถูกลบไปแล้ว กู้คืนไม่ได้"
        if body.status == "queued" and order.paid_at is None:
            order.paid_at = now
        if body.status == "done":
            order.done_at = now
            order.needs_review = False
            # retention=0 → purge immediately on done
            if settings.SECRET_RETENTION_DAYS == 0:
                await purge_order_secrets(db, order)
        order.status = body.status

    if body.admin_note is not None:
        order.admin_note = body.admin_note

    order.updated_at = datetime.now(timezone.utc)
    await db.flush()
    await db.refresh(order)
    return {"ok": True, "order": _order_row(order), "warning": warning}


@router.post("/orders/{order_id}/mark-paid")
async def mark_paid(order_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    order = await db.get(Order, order_id)
    if order is None:
        raise ApiException(404, "ORDER_NOT_FOUND", "ไม่พบออร์เดอร์นี้")
    if order.status not in ("awaiting_payment",):
        raise ApiException(409, "ALREADY_PAID", "รายการนี้ยืนยันการชำระเงินแล้ว")
    now = datetime.now(timezone.utc)
    order.status = "queued"
    order.paid_at = now
    order.needs_review = False
    order.updated_at = now
    await db.flush()
    await db.refresh(order)
    return {"ok": True, "order": _order_row(order)}


@router.post("/orders/{order_id}/purge-secrets")
async def purge_secrets_now(order_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    order = await db.get(Order, order_id)
    if order is None:
        raise ApiException(404, "ORDER_NOT_FOUND", "ไม่พบออร์เดอร์นี้")
    await purge_order_secrets(db, order)
    return {"ok": True, "secrets_purged_at": order.secrets_purged_at}


@router.delete("/orders/{order_id}")
async def delete_order(order_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    order = await db.get(Order, order_id)
    if order is None:
        raise ApiException(404, "ORDER_NOT_FOUND", "ไม่พบออร์เดอร์นี้")
    await db.delete(order)
    await db.flush()
    return {"ok": True}


@router.get("/export.csv")
async def export_csv(db: AsyncSession = Depends(get_db)):
    orders = (
        await db.execute(select(Order).order_by(Order.created_at.desc()))
    ).scalars().all()

    buf = io.StringIO()
    writer = csv.writer(buf)
    # NOTE: never a secrets column (SPEC 5.2).
    writer.writerow(
        [
            "code", "job_title", "customer_name", "contact", "amount_baht",
            "status", "needs_review", "created_at", "paid_at", "done_at",
        ]
    )
    for o in orders:
        writer.writerow(
            [
                o.code,
                o.job_title_snapshot,
                o.customer_name,
                o.contact or "",
                f"{o.amount_satang / 100:.2f}",
                o.status,
                "yes" if o.needs_review else "no",
                o.created_at.isoformat() if o.created_at else "",
                o.paid_at.isoformat() if o.paid_at else "",
                o.done_at.isoformat() if o.done_at else "",
            ]
        )
    buf.seek(0)
    # BOM so Excel opens Thai correctly.
    content = "﻿" + buf.getvalue()
    return StreamingResponse(
        iter([content]),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": "attachment; filename=orders.csv"},
    )
