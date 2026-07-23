"""Async SQLAlchemy engine and session dependency.

Uses Supabase's transaction pooler (port 6543). PgBouncer in transaction mode
swaps which physical Postgres backend a connection maps to between
transactions, so asyncpg's default sequential prepared-statement names
("__asyncpg_stmt_1__", ...) collide with stale statements left on whatever
backend gets swapped in, raising ``DuplicatePreparedStatementError``. Disabling
the statement caches alone does not fix this — SQLAlchemy's own asyncpg dialect
docs prescribe ``NullPool`` (so the app does not hold long-lived connections
out of sync with PgBouncer's backend mapping) plus a randomized name function.
"""
from collections.abc import AsyncGenerator
from uuid import uuid4

from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase
from sqlalchemy.pool import NullPool

from .config import settings


class Base(DeclarativeBase):
    pass


engine = create_async_engine(
    settings.DATABASE_URL,
    poolclass=NullPool,
    connect_args={
        "statement_cache_size": 0,
        "prepared_statement_cache_size": 0,
        "prepared_statement_name_func": lambda: f"__asyncpg_{uuid4()}__",
    },
)

SessionLocal = async_sessionmaker(
    engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """FastAPI dependency yielding a session with commit/rollback handling."""
    async with SessionLocal() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise
