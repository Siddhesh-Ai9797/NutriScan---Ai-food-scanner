"""
Scan pipeline: the OpenAI call, retry, caching, guardrails and monitoring on
/predict. The OpenAI call is stubbed; no network calls are made.
"""
import io

import pytest
from PIL import Image

from routers import predict as predict_router
from services import metrics_service
from services.guardrail_service import NotFoodPhoto

PLATE = {
    "items": [{"food": "chicken biryani", "weight_grams": 350, "calories": 600,
               "protein": 30, "carbs": 70, "fat": 20}],
    "primary_food": "chicken biryani",
    "total_calories": 600,
    "total_protein": 30,
    "total_carbs": 70,
    "total_fat": 20,
}


def _jpeg_bytes(colour="orange") -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (32, 32), colour).save(buffer, format="JPEG")
    return buffer.getvalue()


@pytest.fixture
def ai(monkeypatch):
    """Stubs the OpenAI call. `answers` are used in order, then "ok" for every later call."""
    state = {"answers": [], "calls": 0, "models": []}

    async def fake_detect(image_bytes, model):
        state["calls"] += 1
        state["models"].append(model)
        answer = state["answers"].pop(0) if state["answers"] else "ok"
        if answer == "not_food":
            raise NotFoodPhoto()
        if answer != "ok":
            return None, [answer]
        return dict(PLATE), []

    monkeypatch.setattr(predict_router, "detect_all_foods", fake_detect)
    monkeypatch.setattr(predict_router, "upload_food_photo", lambda **kw: "https://example.com/photo.jpg")
    return state


def _post_photo(client, headers, colour="orange"):
    files = {"file": ("plate.jpg", _jpeg_bytes(colour), "image/jpeg")}
    return client.post("/predict", files=files, headers=headers)


# ── OpenAI call ───────────────────────────────────────────────────────────
def test_scan_uses_the_api_answer(client, user_headers, ai):
    body = _post_photo(client, user_headers).json()
    assert (body["status"], body["route"], body["source"]) == ("success", "scan", "openai")
    assert body["food"] == "chicken biryani"
    assert body["calories"] == 600
    assert ai["calls"] == 1


def test_no_local_model_is_loaded():
    import sys
    assert not {"torch", "torchvision", "transformers"} & set(sys.modules)


@pytest.mark.parametrize("problem", ["llm_failed", "bad_json"])
def test_a_failed_call_is_tried_once_more(client, user_headers, ai, problem):
    ai["answers"] = [problem]
    body = _post_photo(client, user_headers).json()
    assert body["route"] == "retried"
    assert body["calories"] == 600
    assert ai["models"] == ["gpt-6.1-terra", "gpt-6-luna"]


def test_outage_gives_a_clear_message(client, user_headers, ai):
    ai["answers"] = ["llm_failed", "llm_failed"]
    response = _post_photo(client, user_headers)
    assert response.status_code == 503
    assert "busy" in response.json()["detail"]
    assert ai["calls"] == 2


def test_food_that_cannot_be_named_is_not_retried(client, user_headers, ai):
    ai["answers"] = ["no_items"]
    assert _post_photo(client, user_headers).json()["status"] == "unknown"
    assert ai["calls"] == 1


def test_not_food_is_turned_away(client, user_headers, ai):
    ai["answers"] = ["not_food"]
    response = _post_photo(client, user_headers)
    assert response.status_code == 422
    assert "doesn't look like food" in response.json()["detail"]


# ── Caching ───────────────────────────────────────────────────────────────
def test_same_photo_twice_is_served_from_cache(client, user_headers, ai):
    first = _post_photo(client, user_headers).json()
    second = _post_photo(client, user_headers).json()
    assert (first["route"], second["route"]) == ("scan", "cache")
    assert second["calories"] == first["calories"]
    assert ai["calls"] == 1


def test_different_photo_is_not_a_cache_hit(client, user_headers, ai):
    _post_photo(client, user_headers, "orange")
    assert _post_photo(client, user_headers, "green").json()["route"] == "scan"
    assert ai["calls"] == 2


def test_failed_scans_are_not_cached(client, user_headers, ai):
    ai["answers"] = ["no_items"]
    assert _post_photo(client, user_headers).json()["status"] == "unknown"
    assert _post_photo(client, user_headers).json()["status"] == "success"


def test_not_food_answer_is_cached_too(client, user_headers, ai):
    ai["answers"] = ["not_food"]
    assert _post_photo(client, user_headers).status_code == 422
    assert _post_photo(client, user_headers).status_code == 422
    assert ai["calls"] == 1


# ── Monitoring ────────────────────────────────────────────────────────────
def test_every_scan_is_recorded(client, user_headers, ai):
    _post_photo(client, user_headers)
    _post_photo(client, user_headers)
    ai["answers"] = ["not_food"]
    _post_photo(client, user_headers, "blue")

    summary = metrics_service.summary(None)
    assert summary["scans"] == 3
    assert summary["routes"] == {"scan": 1, "cache": 1, "blocked": 1}
    assert summary["cache_hit_pct"] == 33.3
    assert summary["guardrails"]["not_food"] == 1
    assert summary["latency_ms"]["p50"] is not None


def test_admin_metrics_needs_admin(client, user_headers, admin_headers):
    assert client.get("/admin/metrics", headers=user_headers).status_code == 403
    body = client.get("/admin/metrics", headers=admin_headers).json()
    assert {"window", "all_time", "caches"} <= body.keys()
