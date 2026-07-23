"""Ensure the backend root is importable and env is set before tests import app."""
import base64
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))

os.environ.setdefault("SECRET_ENC_KEY", base64.b64encode(os.urandom(32)).decode())
os.environ.setdefault("ADMIN_PASSWORD_HASH", "x")
os.environ.setdefault("ENV", "development")
