"""Shared dependencies: admin auth, rate limiter, error helper."""
from __future__ import annotations

from fastapi import Depends, HTTPException, Request
from fastapi.responses import JSONResponse
from slowapi import Limiter
from slowapi.util import get_remote_address

from .security import verify_admin_token

ADMIN_COOKIE = "wo_admin"

limiter = Limiter(key_func=get_remote_address)


def api_error(status_code: int, code: str, message: str,
              field: str | None = None) -> JSONResponse:
    """Build the standard error envelope (SPEC 5)."""
    payload: dict = {"error": {"code": code, "message": message}}
    if field is not None:
        payload["error"]["field"] = field
    return JSONResponse(status_code=status_code, content=payload)


class ApiException(HTTPException):
    """HTTPException that renders as the standard error envelope."""

    def __init__(self, status_code: int, code: str, message: str,
                 field: str | None = None):
        super().__init__(status_code=status_code, detail=message)
        self.code = code
        self.message = message
        self.field = field


async def require_admin(request: Request) -> None:
    """Reject requests without a valid admin JWT cookie."""
    token = request.cookies.get(ADMIN_COOKIE)
    if not token or not verify_admin_token(token):
        raise ApiException(401, "UNAUTHORIZED", "กรุณาเข้าสู่ระบบผู้ดูแล")


AdminGuard = Depends(require_admin)
