"""FastAPI application: API, static SPA serving, security, scheduler."""
from __future__ import annotations

import asyncio
import contextlib
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, PlainTextResponse, Response
from fastapi.staticfiles import StaticFiles
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from sqlalchemy import text

from .config import settings
from .db import SessionLocal, engine
from .deps import ApiException, api_error, limiter
from .routers import (
    admin_auth,
    admin_jobs,
    admin_orders,
    admin_settings,
    orders,
    public,
)
from .services.purge import purge_expired_secrets

STATIC_DIR = Path(__file__).parent / "static"
_PURGE_INTERVAL_SECONDS = 6 * 3600


@contextlib.asynccontextmanager
async def lifespan(app: FastAPI):
    settings.validate_on_startup()
    # Verify DB connectivity at startup (fail fast).
    async with engine.begin() as conn:
        await conn.execute(text("select 1"))

    task = asyncio.create_task(_purge_loop())
    try:
        yield
    finally:
        task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await task


async def _purge_loop() -> None:
    """Background purge on startup, then every 6 hours (SPEC 4.3)."""
    while True:
        try:
            async with SessionLocal() as db:
                await purge_expired_secrets(db)
                await db.commit()
        except Exception:
            pass
        await asyncio.sleep(_PURGE_INTERVAL_SECONDS)


app = FastAPI(title="Work Order Web", docs_url=None, redoc_url=None, lifespan=lifespan)

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

if not settings.is_production:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["http://localhost:5173"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )


# ── error handlers ──────────────────────────────────────────
@app.exception_handler(ApiException)
async def _api_exc_handler(request: Request, exc: ApiException):
    return api_error(exc.status_code, exc.code, exc.message, exc.field)


@app.exception_handler(500)
async def _internal_error(request: Request, exc: Exception):
    return api_error(500, "INTERNAL", "ระบบขัดข้องชั่วคราว กรุณาลองใหม่")


# ── security headers ────────────────────────────────────────
@app.middleware("http")
async def security_headers(request: Request, call_next):
    response: Response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "same-origin"
    response.headers.setdefault(
        "Content-Security-Policy",
        "default-src 'self'; img-src 'self' data:; "
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
        "font-src 'self' https://fonts.gstatic.com; "
        "connect-src 'self'; frame-ancestors 'none'",
    )
    # Never index the secret admin path.
    if request.url.path.rstrip("/").endswith(settings.admin_slug):
        response.headers["X-Robots-Tag"] = "noindex, nofollow"
    return response


# ── routers ─────────────────────────────────────────────────
app.include_router(public.router)
app.include_router(orders.router)
app.include_router(admin_auth.router)
app.include_router(admin_jobs.router)
app.include_router(admin_orders.router)
app.include_router(admin_settings.router)


@app.get("/api/health")
async def health():
    try:
        async with engine.connect() as conn:
            await conn.execute(text("select 1"))
        db_ok = True
    except Exception:
        db_ok = False
    return {"ok": True, "db": db_ok, "slipok": settings.slipok_active}


@app.get("/robots.txt", include_in_schema=False)
async def robots():
    return PlainTextResponse("User-agent: *\nDisallow: /\n")


# ── SPA static serving + fallback ───────────────────────────
if (STATIC_DIR / "assets").exists():
    app.mount("/assets", StaticFiles(directory=STATIC_DIR / "assets"), name="assets")


@app.get("/{full_path:path}", include_in_schema=False)
async def spa_fallback(full_path: str):
    # API routes are handled above; anything else serves the SPA shell.
    if full_path.startswith("api/"):
        return JSONResponse(status_code=404, content={"error": {"code": "NOT_FOUND", "message": "ไม่พบเส้นทางนี้"}})

    candidate = STATIC_DIR / full_path
    if full_path and candidate.is_file():
        return FileResponse(candidate)

    index = STATIC_DIR / "index.html"
    if index.is_file():
        return FileResponse(index)
    return PlainTextResponse("frontend build not found", status_code=404)
