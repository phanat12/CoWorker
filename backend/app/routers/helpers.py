"""Router helpers shared across public and admin routers."""
from __future__ import annotations

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..models import Job, Order


def normalize_name(name: str) -> str:
    """lower + trim + collapse whitespace (used for search + storage)."""
    return " ".join((name or "").strip().lower().split())


def mask_name(name: str) -> str:
    """'นุกซ์ ตัวอย่าง' -> 'นุกซ์ ต.' (first word full, then initials)."""
    parts = (name or "").split()
    if not parts:
        return ""
    if len(parts) == 1:
        return parts[0]
    initials = " ".join(f"{p[0]}." for p in parts[1:] if p)
    return f"{parts[0]} {initials}".strip()


async def slots_used(db: AsyncSession, job_id) -> int:
    """Count non-cancelled orders for a job."""
    stmt = select(func.count()).select_from(Order).where(
        Order.job_id == job_id, Order.status != "cancelled"
    )
    return int((await db.execute(stmt)).scalar() or 0)


def job_public_dict(job: Job, used: int) -> dict:
    slots_left = None if job.slot_limit is None else max(job.slot_limit - used, 0)
    return {
        "id": job.id,
        "title": job.title,
        "description": job.description,
        "price_satang": job.price_satang,
        "slot_limit": job.slot_limit,
        "slots_used": used,
        "slots_left": slots_left,
        "is_open": job.is_open,
        "fields": job.fields or [],
    }
