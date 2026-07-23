"""Secret purge (SPEC 4.3).

Clears encrypted secrets from orders that finished more than
``SECRET_RETENTION_DAYS`` ago. Runs on a schedule and lazily on admin login
(throttled), because HF Spaces can sleep.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession

from ..config import settings
from ..models import Order

# In-memory throttle for the lazy path; fine for a single small container.
_last_lazy_run: datetime | None = None
_LAZY_THROTTLE = timedelta(hours=1)


async def purge_expired_secrets(db: AsyncSession) -> int:
    """Clear secrets for done orders past the retention window.

    Returns the number of orders purged.
    """
    cutoff = datetime.now(timezone.utc) - timedelta(days=settings.SECRET_RETENTION_DAYS)
    stmt = (
        update(Order)
        .where(
            Order.status == "done",
            Order.done_at.isnot(None),
            Order.done_at < cutoff,
            Order.secrets != {},
        )
        .values(secrets={}, secrets_purged_at=datetime.now(timezone.utc))
        .returning(Order.id)
    )
    result = await db.execute(stmt)
    purged = result.fetchall()
    return len(purged)


async def maybe_lazy_purge(db: AsyncSession) -> None:
    """Run the purge at most once per hour, triggered by admin login."""
    global _last_lazy_run
    now = datetime.now(timezone.utc)
    if _last_lazy_run is not None and now - _last_lazy_run < _LAZY_THROTTLE:
        return
    _last_lazy_run = now
    await purge_expired_secrets(db)


async def purge_order_secrets(db: AsyncSession, order: Order) -> None:
    """Immediately clear one order's secrets (admin action / retention=0)."""
    order.secrets = {}
    order.secrets_purged_at = datetime.now(timezone.utc)
    await db.flush()
