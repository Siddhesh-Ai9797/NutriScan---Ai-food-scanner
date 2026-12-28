"""
Output guardrail, OpenAI wrapper costs, and the typed-name cache.
"""
import asyncio
import io
from datetime import datetime

import pytest
from PIL import Image

from services import metrics_service, nutrition_service, openai_client, vision_service
from services.guardrail_service import NotFoodPhoto, check_per_100g, check_plate


def _item(**overrides):
    item = {"food": "dal", "weight_grams": 200, "calories": 230, "protein": 12, "carbs": 30, "fat": 6}
    item.update(overrides)
    return item


# ── check_plate ───────────────────────────────────────────────────────────
def test_clean_plate_passes_untouched():
    plate, flags = check_plate({"items": [_item()], "total_calories": 230, "primary_food": "dal"})
    assert flags == []
    assert plate["total_calories"] == 230
    assert plate["primary_food"] == "dal"


def test_totals_are_rebuilt_from_items():
    data = {"items": [_item(), _item(food="rice", calories=260, protein=5, carbs=57, fat=0.5)],
            "total_calories": 900}
    plate, flags = check_plate(data)
    assert plate["total_calories"] == 490
    assert "totals_recomputed" in flags


def test_not_food_answer_raises():
    with pytest.raises(NotFoodPhoto):
        check_plate({"is_food": False, "items": []})


def test_negative_numbers_are_clamped():
    plate, flags = check_plate({"items": [_item(fat=-5)]})
    assert plate["items"][0]["fat"] == 0
    assert "negative_value" in flags


def test_impossible_density_item_is_dropped():
    data = {"items": [_item(), _item(food="salad", weight_grams=50, calories=2000, protein=1, carbs=2, fat=1)]}
    plate, flags = check_plate(data)
    assert [i["food"] for i in plate["items"]] == ["dal"]
    assert "impossible_density" in flags


def test_calories_below_macros_are_raised_to_match():
    plate, flags = check_plate({"items": [_item(calories=50, protein=20, carbs=40, fat=10)]})
    assert plate["items"][0]["calories"] == 330
    assert "calories_below_macros" in flags


def test_huge_plate_is_rejected():
    data = {"items": [_item(weight_grams=2000, calories=5000, protein=100, carbs=600, fat=200),
                      _item(weight_grams=2000, calories=5000, protein=100, carbs=600, fat=200)]}
    plate, flags = check_plate(data)
    assert plate is None
    assert "plate_too_large" in flags


def test_strings_and_html_are_cleaned():
    plate, _ = check_plate({"items": [_item(food="<b>paneer</b> tikka", calories="300")]})
    assert plate["items"][0]["food"] == "paneer tikka"
    assert plate["items"][0]["calories"] == 300


def test_garbage_returns_none():
    assert check_plate(None)[0] is None
    assert check_plate({"items": "lots"})[0] is None
    assert check_plate({"items": [{"food": "x"}]})[0] is None


def test_per_100g_checks():
    assert check_per_100g(89, 1.1, 22.8, 0.3) == []
    assert "impossible_density" in check_per_100g(1200, 0, 0, 100)
    assert "macros_over_100g" in check_per_100g(500, 60, 60, 10)


# ── OpenAI wrapper records cost ───────────────────────────────────────────
class _FakeResponse:
    def __init__(self, status, body):
        self.status_code = status
        self._body = body

    def json(self):
        return self._body


def _fake_openai(monkeypatch, status=200, content='{"ok": true}', usage=None):
    calls = []

    class FakeClient:
        def __init__(self, *a, **kw):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *a):
            return False

        async def post(self, url, headers=None, json=None):
            calls.append(json)
            body = {"choices": [{"message": {"content": content}}],
                    "usage": usage or {"prompt_tokens": 1000, "completion_tokens": 200}}
            return _FakeResponse(status, body)

    monkeypatch.setattr(openai_client.httpx, "AsyncClient", FakeClient)
    return calls


def test_wrapper_prices_each_call(monkeypatch):
    _fake_openai(monkeypatch)
    asyncio.run(openai_client.chat_completion({"model": "gpt-6.1-terra"}, feature="scan"))
    asyncio.run(openai_client.chat_completion({"model": "gpt-6-luna"}, feature="scan"))
    summary = metrics_service.summary(None)
    assert summary["by_model"]["gpt-6.1-terra"]["cost_usd"] == pytest.approx(0.0020, abs=1e-4)
    assert summary["by_model"]["gpt-6-luna"]["cost_usd"] == pytest.approx(0.0002, abs=1e-4)


def test_wrapper_returns_none_on_api_error(monkeypatch):
    _fake_openai(monkeypatch, status=500)
    assert asyncio.run(openai_client.chat_completion({"model": "gpt-4o"}, feature="scan")) is None
    assert metrics_service.summary(None)["by_model"]["gpt-4o"]["errors"] == 1


def test_detect_all_foods_runs_output_guardrail(monkeypatch):
    content = '```json\n{"is_food": true, "primary_food": "dal", ' \
              '"items": [{"food": "dal", "weight_grams": 200, "calories": 230, "protein": 12, "carbs": 30, "fat": 6}], ' \
              '"total_calories": 999}\n```'
    calls = _fake_openai(monkeypatch, content=content)
    plate, flags = asyncio.run(vision_service.detect_all_foods(b"img"))
    assert plate["total_calories"] == 230
    assert "totals_recomputed" in flags
    assert calls[0]["model"] == "gpt-6.1-terra"
    assert calls[0]["reasoning_effort"] == "none"


def test_no_call_uses_settings_the_new_models_refuse(client, user_headers, monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "test")
    calls = _fake_openai(monkeypatch, content='{"is_food": true, "calories": 89, "protein": 1, "carbs": 23, "fat": 0}')
    asyncio.run(vision_service.detect_all_foods(b"img"))
    asyncio.run(vision_service.estimate_named_food(b"img", "dal"))
    asyncio.run(nutrition_service.get_nutrition("dal"))
    client.post("/chat", json={"message": "hi", "meals": []}, headers=user_headers)
    photo = io.BytesIO()
    Image.new("RGB", (64, 64), "white").save(photo, format="JPEG")
    client.post("/scan-menu", files={"file": ("m.jpg", photo.getvalue(), "image/jpeg")}, headers=user_headers)
    assert len(calls) == 5
    for call in calls:
        assert not {"max_tokens", "temperature", "top_p", "stop"} & call.keys()
        assert call["model"].startswith("gpt-6")
        assert call["reasoning_effort"] == "none" and call["max_completion_tokens"] > 0


@pytest.mark.parametrize("offset, expected", [
    (-360, "It is Sunday, December 27, 2026, 11:31 PM where the user is."),    # Chicago
    (330, "It is Monday, December 28, 2026, 11:01 AM where the user is."),     # Mumbai
    (0, "It is Monday, December 28, 2026, 5:31 AM where the user is."),        # London
    (None, "You do not know the user's local time."),
])
def test_coach_knows_the_local_date_and_time(client, user_headers, monkeypatch, offset, expected):
    class Clock(datetime):
        @classmethod
        def now(cls, tz=None):
            return cls(2026, 12, 28, 5, 31, tzinfo=tz)
    monkeypatch.setattr("routers.chat.datetime", Clock)
    monkeypatch.setenv("OPENAI_API_KEY", "test")
    calls = _fake_openai(monkeypatch, content="ok")
    body = {"message": "hi", "meals": [], "utc_offset_minutes": offset}
    assert client.post("/chat", json=body, headers=user_headers).status_code == 200
    assert expected in calls[0]["messages"][0]["content"]


def test_coach_is_told_what_the_user_ate(client, user_headers, monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "test")
    calls = _fake_openai(monkeypatch, content="ok")
    eggs = {"name": "eggs", "calories": 420, "protein": 25, "carbs": 30, "fat": 20,
            "meal": "breakfast", "time": "Today, 08:20 AM"}
    prompts = []
    for body in ({"meals": [eggs]}, {"meals": []}, {"meals": [], "meals_loaded": False}):
        client.post("/chat", json={"message": "hi", **body}, headers=user_headers)
        prompts.append(calls[-1]["messages"][0]["content"])
    assert "Today, 08:20 AM (breakfast): eggs | 420 kcal" in prompts[0]
    assert "has not logged any meals today" in prompts[1]
    assert "could not load today's meal log" in prompts[2]
    assert "has not logged any meals today" not in prompts[2]


def test_coach_refuses_an_impossible_time_zone(client, user_headers, monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "test")
    body = {"message": "hi", "meals": [], "utc_offset_minutes": 5000}
    assert client.post("/chat", json=body, headers=user_headers).status_code == 422


def test_older_models_are_not_sent_the_new_setting(monkeypatch):
    calls = _fake_openai(monkeypatch)
    asyncio.run(openai_client.chat_completion({"model": "gpt-4o"}, feature="scan"))
    assert "reasoning_effort" not in calls[0]


# ── Typed-name cache ──────────────────────────────────────────────────────
def test_name_lookup_is_cached(monkeypatch):
    calls = _fake_openai(monkeypatch, content='{"is_food": true, "food_name": "banana", '
                                              '"calories": 89, "protein": 1.1, "carbs": 22.8, "fat": 0.3}')
    first = asyncio.run(nutrition_service.get_nutrition("Banana"))
    second = asyncio.run(nutrition_service.get_nutrition("  banana "))
    assert first == second
    assert len(calls) == 1
    assert metrics_service.summary(None)["name_cache_hits"] == 1


def test_not_food_names_are_cached(monkeypatch):
    calls = _fake_openai(monkeypatch, content='{"is_food": false}')
    for _ in range(2):
        with pytest.raises(nutrition_service.NotAFoodError):
            asyncio.run(nutrition_service.get_nutrition("asdfgh"))
    assert len(calls) == 1


def test_impossible_lookup_is_not_cached(monkeypatch):
    calls = _fake_openai(monkeypatch, content='{"is_food": true, "calories": 2000, "protein": 0, "carbs": 0, "fat": 0}')
    assert asyncio.run(nutrition_service.get_nutrition("butter")) is None
    assert asyncio.run(nutrition_service.get_nutrition("butter")) is None
    assert len(calls) == 2
