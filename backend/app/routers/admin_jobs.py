"""Admin job management + Field Builder validation."""
from __future__ import annotations

import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..db import get_db
from ..deps import AdminGuard, ApiException
from ..models import Job, Order
from ..schemas import JobCreate, JobUpdate
from ..services.fields import FieldError, validate_schema
from .helpers import job_public_dict, slots_used

router = APIRouter(prefix="/api/admin", tags=["admin-jobs"], dependencies=[AdminGuard])


async def _job_admin_dict(db: AsyncSession, job: Job) -> dict:
    used = await slots_used(db, job.id)
    d = job_public_dict(job, used)
    d.update(
        {
            "sort_order": job.sort_order,
            "created_at": job.created_at,
            "updated_at": job.updated_at,
        }
    )
    return d


@router.get("/jobs")
async def list_all_jobs(db: AsyncSession = Depends(get_db)):
    jobs = (
        await db.execute(select(Job).order_by(Job.sort_order, Job.created_at))
    ).scalars().all()
    return {"jobs": [await _job_admin_dict(db, j) for j in jobs]}


@router.post("/jobs", status_code=201)
async def create_job(body: JobCreate, db: AsyncSession = Depends(get_db)):
    try:
        fields = validate_schema(body.fields)
    except FieldError as e:
        raise ApiException(e.http_status, e.code, e.message, e.field)

    job = Job(
        title=body.title.strip(),
        description=body.description or "",
        price_satang=body.price_satang,
        is_open=body.is_open,
        slot_limit=body.slot_limit,
        sort_order=body.sort_order,
        fields=fields,
    )
    db.add(job)
    await db.flush()
    await db.refresh(job)
    return await _job_admin_dict(db, job)


@router.patch("/jobs/{job_id}")
async def update_job(
    job_id: uuid.UUID, body: JobUpdate, db: AsyncSession = Depends(get_db)
):
    job = await db.get(Job, job_id)
    if job is None:
        raise ApiException(404, "JOB_NOT_FOUND", "ไม่พบงานนี้")

    if body.fields is not None:
        try:
            job.fields = validate_schema(body.fields)
        except FieldError as e:
            raise ApiException(e.http_status, e.code, e.message, e.field)

    if body.title is not None:
        job.title = body.title.strip()
    if body.description is not None:
        job.description = body.description
    if body.price_satang is not None:
        job.price_satang = body.price_satang
    if body.is_open is not None:
        job.is_open = body.is_open
    if body.slot_limit is not None:
        job.slot_limit = body.slot_limit
    if body.sort_order is not None:
        job.sort_order = body.sort_order

    job.updated_at = datetime.now(timezone.utc)
    await db.flush()
    await db.refresh(job)
    return await _job_admin_dict(db, job)


@router.delete("/jobs/{job_id}")
async def delete_job(job_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    job = await db.get(Job, job_id)
    if job is None:
        raise ApiException(404, "JOB_NOT_FOUND", "ไม่พบงานนี้")

    order_count = int(
        (
            await db.execute(
                select(func.count()).select_from(Order).where(Order.job_id == job_id)
            )
        ).scalar()
        or 0
    )
    if order_count > 0:
        raise ApiException(
            409, "JOB_HAS_ORDERS", "งานนี้มีออร์เดอร์อยู่แล้ว ปิดรับงานแทนการลบ"
        )

    await db.delete(job)
    await db.flush()
    return {"ok": True}
