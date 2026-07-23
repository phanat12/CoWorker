"""Pydantic request/response models (Pydantic v2)."""
from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


# ── fields ──────────────────────────────────────────────────
class FieldSpec(BaseModel):
    key: str
    label: str
    type: str
    required: bool = False
    secret: bool = False
    placeholder: str = ""
    help: str = ""
    options: list[str] = Field(default_factory=list)
    max_length: int | None = None


# ── jobs ────────────────────────────────────────────────────
class JobBase(BaseModel):
    title: str
    description: str = ""
    price_satang: int = Field(ge=0)
    is_open: bool = True
    slot_limit: int | None = None
    sort_order: int = 0
    fields: list[dict] = Field(default_factory=list)


class JobCreate(JobBase):
    pass


class JobUpdate(BaseModel):
    title: str | None = None
    description: str | None = None
    price_satang: int | None = Field(default=None, ge=0)
    is_open: bool | None = None
    slot_limit: int | None = None
    sort_order: int | None = None
    fields: list[dict] | None = None


class JobPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    description: str
    price_satang: int
    slot_limit: int | None
    slots_used: int
    slots_left: int | None
    is_open: bool
    fields: list[dict]


class JobAdmin(JobPublic):
    sort_order: int
    created_at: datetime
    updated_at: datetime


# ── orders ──────────────────────────────────────────────────
class OrderCreate(BaseModel):
    job_id: uuid.UUID
    customer_name: str
    contact: str | None = None
    customer_note: str | None = None
    answers: dict = Field(default_factory=dict)
    consent: bool = False


class PromptPayOut(BaseModel):
    payload: str
    qr_png_base64: str
    payee_name: str


class OrderTicket(BaseModel):
    """Customer-facing order view. Never includes answers/secrets/contact."""

    code: str
    job_title: str
    customer_name: str
    amount_satang: int
    status: str
    needs_review: bool = False
    payment_attempts: int = 0
    slip_retry_after: datetime | None = None
    admin_note: str | None = None
    promptpay: PromptPayOut | None = None
    created_at: datetime


# ── board / search ──────────────────────────────────────────
class BoardRow(BaseModel):
    code: str
    customer_name_masked: str
    job_title: str
    status: str
    created_at: datetime
    done_at: datetime | None = None


class SearchRow(BaseModel):
    code: str
    customer_name: str
    job_title: str
    status: str
    amount_satang: int
    created_at: datetime
    done_at: datetime | None = None


# ── admin ───────────────────────────────────────────────────
class LoginIn(BaseModel):
    password: str


class OrderAdminUpdate(BaseModel):
    status: str | None = None
    admin_note: str | None = None


class SettingsIn(BaseModel):
    site_name: str | None = None
    announcement: str | None = None
    payee_name: str | None = None
    contact_line: str | None = None
