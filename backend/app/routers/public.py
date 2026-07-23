"""Public read endpoints: settings, jobs, board, search.

Note: no ``from __future__ import annotations`` — ``search_orders`` is wrapped
by ``slowapi``'s ``@limiter.limit``, whose wrapper has a different module's
``__globals__``; stringified annotations would fail to resolve there. See
``admin_auth.py`` for the full explanation.
"""
import uuid

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..db import get_db
from ..deps import ApiException, limiter
from ..models import Job, Order, Setting
from .helpers import job_public_dict, mask_name, normalize_name, slots_used

router = APIRouter(prefix="/api", tags=["public"])


@router.get("/settings/public")
async def public_settings(db: AsyncSession = Depends(get_db)):
    rows = (await db.execute(select(Setting))).scalars().all()
    data = {r.key: r.value for r in rows}
    return {
        "site_name": data.get("site_name", "รับทำงาน"),
        "announcement": data.get("announcement", ""),
        "contact_line": data.get("contact_line", ""),
        "payee_name": data.get("payee_name", ""),
    }


@router.get("/jobs")
async def list_jobs(db: AsyncSession = Depends(get_db)):
    stmt = select(Job).where(Job.is_open.is_(True)).order_by(Job.sort_order, Job.created_at)
    jobs = (await db.execute(stmt)).scalars().all()
    out = []
    for job in jobs:
        used = await slots_used(db, job.id)
        out.append(job_public_dict(job, used))
    return {"jobs": out}


@router.get("/jobs/{job_id}")
async def get_job(job_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    job = await db.get(Job, job_id)
    if job is None or not job.is_open:
        raise ApiException(404, "JOB_NOT_FOUND", "ไม่พบงานนี้")
    used = await slots_used(db, job.id)
    return job_public_dict(job, used)


@router.get("/board")
async def board(db: AsyncSession = Depends(get_db)):
    stmt = select(Order).order_by(Order.created_at.desc()).limit(200)
    orders = (await db.execute(stmt)).scalars().all()
    rows = [
        {
            "code": o.code,
            "customer_name_masked": mask_name(o.customer_name),
            "job_title": o.job_title_snapshot,
            "status": o.status,
            "created_at": o.created_at,
            "done_at": o.done_at,
        }
        for o in orders
    ]
    return {"rows": rows}


@router.get("/orders")
@limiter.limit("30/minute")
async def search_orders(
    request: Request,
    name: str = Query(..., min_length=1),
    db: AsyncSession = Depends(get_db),
):
    norm = normalize_name(name)
    if len(norm) < 2:
        raise ApiException(422, "NAME_TOO_SHORT", "กรุณาพิมพ์ชื่ออย่างน้อย 2 ตัวอักษร")
    # Exact match only — never LIKE %...%.
    stmt = (
        select(Order)
        .where(Order.customer_name_norm == norm)
        .order_by(Order.created_at.desc())
        .limit(200)
    )
    orders = (await db.execute(stmt)).scalars().all()
    rows = [
        {
            "code": o.code,
            "customer_name": o.customer_name,
            "job_title": o.job_title_snapshot,
            "status": o.status,
            "amount_satang": o.amount_satang,
            "created_at": o.created_at,
            "done_at": o.done_at,
        }
        for o in orders
    ]
    return {"rows": rows}
