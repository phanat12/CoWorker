"""Admin authentication: login (with lockout), logout, me, stats.

Note: no ``from __future__ import annotations`` here — ``slowapi``'s
``@limiter.limit`` decorator wraps each endpoint in a function whose
``__globals__`` is ``slowapi.extension``'s module namespace, not this
module's. With stringified annotations, FastAPI resolves them via
``typing.get_type_hints(wrapper)`` against that wrong namespace and can't
find imported names like ``LoginIn`` — it silently falls back to treating
the body model as a query parameter. Real (non-string) annotations avoid
the lookup entirely.
"""
from collections import defaultdict
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..config import settings
from ..db import get_db
from ..deps import ADMIN_COOKIE, AdminGuard, ApiException, limiter
from ..models import Job, Order, Setting
from ..schemas import LoginIn
from ..security import create_admin_token, verify_password
from ..services import slipok as slipok_service
from ..services.purge import maybe_lazy_purge
from .helpers import slots_used

router = APIRouter(prefix="/api/admin", tags=["admin"])

# In-memory brute-force lock: 10 failures → 15 min lock per IP (SPEC 4.5).
_fail_counts: dict[str, list[datetime]] = defaultdict(list)
_locked_until: dict[str, datetime] = {}
_FAIL_WINDOW = timedelta(minutes=15)
_FAIL_LIMIT = 10
_LOCK_DURATION = timedelta(minutes=15)


def _client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


@router.post("/login")
@limiter.limit("5/minute")
async def login(
    request: Request,
    response: Response,
    body: LoginIn,
    db: AsyncSession = Depends(get_db),
):
    ip = _client_ip(request)
    now = datetime.now(timezone.utc)

    locked = _locked_until.get(ip)
    if locked and locked > now:
        raise ApiException(429, "LOCKED", "พยายามเข้าสู่ระบบมากเกินไป กรุณารอสักครู่")

    if not verify_password(body.password, settings.ADMIN_PASSWORD_HASH):
        recent = [t for t in _fail_counts[ip] if now - t < _FAIL_WINDOW]
        recent.append(now)
        _fail_counts[ip] = recent
        if len(recent) >= _FAIL_LIMIT:
            _locked_until[ip] = now + _LOCK_DURATION
            _fail_counts[ip] = []
        raise ApiException(401, "BAD_PASSWORD", "รหัสผ่านไม่ถูกต้อง")

    # Success — clear counters, set cookie, lazy purge.
    _fail_counts.pop(ip, None)
    _locked_until.pop(ip, None)

    token = create_admin_token()
    response.set_cookie(
        ADMIN_COOKIE,
        token,
        httponly=True,
        secure=settings.is_production,
        samesite="lax",
        max_age=settings.JWT_TTL_HOURS * 3600,
        path="/",
    )
    try:
        await maybe_lazy_purge(db)
    except Exception:
        pass
    return {"ok": True}


@router.post("/logout")
async def logout(response: Response):
    response.delete_cookie(ADMIN_COOKIE, path="/")
    return {"ok": True}


@router.get("/me", dependencies=[AdminGuard])
async def me():
    return {"ok": True}


@router.get("/stats", dependencies=[AdminGuard])
async def stats(db: AsyncSession = Depends(get_db)):
    # status counts
    rows = (
        await db.execute(select(Order.status, func.count()).group_by(Order.status))
    ).all()
    counts = {"awaiting_payment": 0, "queued": 0, "done": 0, "cancelled": 0}
    for status_val, n in rows:
        counts[status_val] = n
    needs_review = int(
        (
            await db.execute(
                select(func.count()).select_from(Order).where(Order.needs_review.is_(True))
            )
        ).scalar()
        or 0
    )
    counts["needs_review"] = needs_review

    # revenue: received = queued+done, pending = awaiting_payment
    received = int(
        (
            await db.execute(
                select(func.coalesce(func.sum(Order.amount_satang), 0)).where(
                    Order.status.in_(["queued", "done"])
                )
            )
        ).scalar()
        or 0
    )
    pending = int(
        (
            await db.execute(
                select(func.coalesce(func.sum(Order.amount_satang), 0)).where(
                    Order.status == "awaiting_payment"
                )
            )
        ).scalar()
        or 0
    )

    # per job
    jobs = (await db.execute(select(Job).order_by(Job.sort_order))).scalars().all()
    per_job = []
    for job in jobs:
        total = int(
            (
                await db.execute(
                    select(func.count()).select_from(Order).where(
                        Order.job_id == job.id, Order.status != "cancelled"
                    )
                )
            ).scalar()
            or 0
        )
        done = int(
            (
                await db.execute(
                    select(func.count()).select_from(Order).where(
                        Order.job_id == job.id, Order.status == "done"
                    )
                )
            ).scalar()
            or 0
        )
        used = await slots_used(db, job.id)
        slots_left = None if job.slot_limit is None else max(job.slot_limit - used, 0)
        per_job.append(
            {
                "job_id": str(job.id),
                "title": job.title,
                "orders": total,
                "done": done,
                "slots_left": slots_left,
            }
        )

    recent = (
        await db.execute(select(Order).order_by(Order.created_at.desc()).limit(10))
    ).scalars().all()
    recent_out = [
        {
            "code": o.code,
            "customer_name": o.customer_name,
            "job_title": o.job_title_snapshot,
            "status": o.status,
            "amount_satang": o.amount_satang,
            "needs_review": o.needs_review,
            "created_at": o.created_at,
        }
        for o in recent
    ]

    # alert flag
    alert = await db.get(Setting, "slipok_alert")

    # quota card (cached at the service level would be ideal; simple fetch here)
    quota = await slipok_service.fetch_quota()

    return {
        "counts": counts,
        "revenue_satang": {"received": received, "pending": pending},
        "per_job": per_job,
        "recent": recent_out,
        "slipok_alert": alert.value if alert else None,
        "quota": quota,
    }
