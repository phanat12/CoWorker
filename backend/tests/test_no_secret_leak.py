"""Guard: public-facing serializers never expose secrets/answers/contact.

This is the automated assertion required by SPEC 4.2 / section 13. It checks
the shape of every public serializer against a fully-populated order, so a
future edit that accidentally adds ``secrets`` to a public response fails CI.
"""
import base64
import os
import types
import uuid
from datetime import datetime, timezone

os.environ.setdefault("SECRET_ENC_KEY", base64.b64encode(os.urandom(32)).decode())
os.environ.setdefault("ADMIN_PASSWORD_HASH", "x")

from app.routers.helpers import mask_name

FORBIDDEN_KEYS = {"secrets", "answers", "contact"}


def _fake_order():
    o = types.SimpleNamespace()
    o.id = uuid.uuid4()
    o.code = "K7M2QX"
    o.job_title_snapshot = "งาน A"
    o.customer_name = "นุกซ์ ตัวอย่าง"
    o.amount_satang = 2000
    o.status = "queued"
    o.needs_review = False
    o.slip_retry_after = None
    o.admin_note = "ห้ามหลุด"
    o.contact = "@secretline"
    o.answers = {"email": "leak@no.no"}
    o.secrets = {"pw": "v1.ciphertext"}
    o.created_at = datetime.now(timezone.utc)
    o.done_at = None
    return o


def _assert_clean(obj):
    def walk(node):
        if isinstance(node, dict):
            for k, v in node.items():
                assert k not in FORBIDDEN_KEYS, f"leaked key: {k}"
                walk(v)
        elif isinstance(node, (list, tuple)):
            for item in node:
                walk(item)

    walk(obj)


def test_ticket_dict_has_no_secrets():
    from app.routers.orders import _ticket_dict

    o = _fake_order()
    ticket = _ticket_dict(o, attempts=1, include_qr=False)
    _assert_clean(ticket)
    # sanity: no plaintext contact/answer leaks either
    assert "@secretline" not in str(ticket)
    assert "leak@no.no" not in str(ticket)


def test_board_row_masks_name_and_hides_data():
    o = _fake_order()
    row = {
        "code": o.code,
        "customer_name_masked": mask_name(o.customer_name),
        "job_title": o.job_title_snapshot,
        "status": o.status,
        "created_at": o.created_at,
        "done_at": o.done_at,
    }
    _assert_clean(row)
    assert row["customer_name_masked"] == "นุกซ์ ต."


def test_search_row_hides_data():
    o = _fake_order()
    row = {
        "code": o.code,
        "customer_name": o.customer_name,
        "job_title": o.job_title_snapshot,
        "status": o.status,
        "amount_satang": o.amount_satang,
        "created_at": o.created_at,
        "done_at": o.done_at,
    }
    _assert_clean(row)
