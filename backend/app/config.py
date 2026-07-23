"""Application configuration read from environment variables.

All settings come from env only; nothing sensitive is committed. See
``.env.example`` for the full list. ``validate_on_startup`` performs the
fail-fast checks required by SPEC section 10.
"""
from __future__ import annotations

import base64
from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=True,
    )

    # ── Database ────────────────────────────────
    DATABASE_URL: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/postgres"

    # ── Admin ───────────────────────────────────
    ADMIN_PASSWORD_HASH: str = ""
    ADMIN_PATH_SLUG: str = "c/dev-admin"
    JWT_SECRET: str = "dev-only-secret-change-me-please-32chars-min"

    # ── Encryption ──────────────────────────────
    SECRET_ENC_KEY: str = base64.b64encode(b"\x00" * 32).decode()
    SECRET_RETENTION_DAYS: int = 7

    # ── PromptPay ───────────────────────────────
    PROMPTPAY_ID: str = "0000000000"
    PROMPTPAY_PAYEE_NAME: str = ""
    PROMPTPAY_RECEIVER_ACCOUNT: str = ""
    PROMPTPAY_RECEIVER_NAME: str = ""

    # ── SlipOK ──────────────────────────────────
    SLIPOK_API_KEY: str = ""
    SLIPOK_BRANCH_ID: str = ""
    SLIPOK_ENABLED: bool = True

    # ── App ─────────────────────────────────────
    ENV: str = "development"
    PORT: int = 7860
    JWT_TTL_HOURS: int = 12

    @property
    def is_production(self) -> bool:
        return self.ENV.lower() == "production"

    @property
    def admin_slug(self) -> str:
        """Normalised secret admin path without a leading slash."""
        return self.ADMIN_PATH_SLUG.strip("/")

    @property
    def enc_key_bytes(self) -> bytes:
        return base64.b64decode(self.SECRET_ENC_KEY)

    @property
    def slipok_active(self) -> bool:
        return self.SLIPOK_ENABLED and bool(self.SLIPOK_API_KEY and self.SLIPOK_BRANCH_ID)

    def validate_on_startup(self) -> None:
        """Fail fast on misconfiguration (SPEC 10)."""
        errors: list[str] = []

        # SECRET_ENC_KEY must decode to exactly 32 bytes.
        try:
            if len(self.enc_key_bytes) != 32:
                errors.append("SECRET_ENC_KEY must be base64 of exactly 32 bytes")
        except Exception:
            errors.append("SECRET_ENC_KEY is not valid base64")

        if not self.ADMIN_PASSWORD_HASH:
            errors.append("ADMIN_PASSWORD_HASH must be set (use scripts/hash_password.py)")

        if self.is_production:
            if len(self.JWT_SECRET) < 32:
                errors.append("JWT_SECRET must be at least 32 characters in production")

        if errors:
            raise RuntimeError(
                "Invalid configuration:\n  - " + "\n  - ".join(errors)
            )


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
