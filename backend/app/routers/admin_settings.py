"""Admin site settings get/put."""
from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..db import get_db
from ..deps import AdminGuard
from ..models import Setting
from ..schemas import SettingsIn

router = APIRouter(prefix="/api/admin", tags=["admin-settings"], dependencies=[AdminGuard])

_KEYS = ("site_name", "announcement", "payee_name", "contact_line")


@router.get("/settings")
async def get_settings_admin(db: AsyncSession = Depends(get_db)):
    rows = (await db.execute(select(Setting))).scalars().all()
    data = {r.key: r.value for r in rows}
    return {k: data.get(k, "") for k in _KEYS}


@router.put("/settings")
async def put_settings(body: SettingsIn, db: AsyncSession = Depends(get_db)):
    incoming = body.model_dump(exclude_none=True)
    for key, value in incoming.items():
        if key not in _KEYS:
            continue
        setting = await db.get(Setting, key)
        if setting is None:
            db.add(Setting(key=key, value=value))
        else:
            setting.value = value
            setting.updated_at = datetime.now(timezone.utc)
    await db.flush()
    rows = (await db.execute(select(Setting))).scalars().all()
    data = {r.key: r.value for r in rows}
    return {k: data.get(k, "") for k in _KEYS}
