"""
Test setup for the NutriScan API.

The EfficientNet model loads a checkpoint at import time, so it is replaced
with a stub. Firebase token checks are replaced with a fake verifier, so tests
never call Google, OpenAI, S3 or DynamoDB.
"""
import os
import sys
import time
import types
from unittest.mock import MagicMock

import pytest

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BACKEND_DIR)

os.environ.setdefault("AWS_REGION", "us-east-1")
os.environ.setdefault("AWS_ACCESS_KEY_ID", "test")
os.environ.setdefault("AWS_SECRET_ACCESS_KEY", "test")
os.environ["ADMIN_EMAIL"] = "admin@example.com"
os.environ["FOOD_GATE"] = "off"
os.environ.pop("METRICS_TABLE", None)
for name in ("BILLING", "REQUIRE_VERIFIED_EMAIL", "SENTRY_DSN"):
    os.environ.pop(name, None)

fake_model_service = types.ModuleType("services.model_service")
fake_model_service.classifier = MagicMock()
sys.modules["services.model_service"] = fake_model_service

from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402
from services import auth_service, metrics_service  # noqa: E402
from services.cache_service import photo_cache, name_cache  # noqa: E402

USER_TOKEN = "user-token"
ADMIN_TOKEN = "admin-token"


sign_in_age = {"seconds": 5}


async def _fake_verify_token(token: str) -> dict:
    if token == USER_TOKEN:
        return {"sub": "user-1", "email": "user@example.com", "auth_time": time.time() - sign_in_age["seconds"]}
    if token == ADMIN_TOKEN:
        return {"sub": "admin-1", "email": "admin@example.com"}
    raise ValueError("bad token")


@pytest.fixture(autouse=True)
def _patch_auth(monkeypatch):
    monkeypatch.setattr(auth_service, "verify_token", _fake_verify_token)
    sign_in_age["seconds"] = 5
    auth_service._calls.clear()
    photo_cache.clear()
    name_cache.clear()
    metrics_service.reset()
    yield
    auth_service._calls.clear()


@pytest.fixture
def client():
    return TestClient(main.app)


@pytest.fixture
def user_headers():
    return {"Authorization": f"Bearer {USER_TOKEN}"}


@pytest.fixture
def admin_headers():
    return {"Authorization": f"Bearer {ADMIN_TOKEN}"}
