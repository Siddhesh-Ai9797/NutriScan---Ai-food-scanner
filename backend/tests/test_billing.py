"""
Plans, free scan limits, Stripe and Google Play. DynamoDB is an in-memory fake;
Stripe and Google are stubbed, except the real Stripe signature check.
"""
import hashlib
import hmac
import io
import json
import time

import boto3
import pytest
from moto import mock_aws
from PIL import Image

from routers import predict as predict_router
from services import billing_service as billing
from services import play_service

UID = "user-1"
PLATE = {
    "items": [{"food": "biryani", "calories": 600, "protein": 30, "carbs": 70, "fat": 20}],
    "primary_food": "biryani", "hint_correct": True,
    "total_calories": 600, "total_protein": 30, "total_carbs": 70, "total_fat": 20,
}


@pytest.fixture
def table(monkeypatch):
    with mock_aws():
        monkeypatch.setattr(billing, "_table_handle", None)
        t = boto3.resource("dynamodb", region_name="us-east-1").create_table(
            TableName="nutriscan-users",
            KeySchema=[{"AttributeName": "pk", "KeyType": "HASH"}],
            AttributeDefinitions=[{"AttributeName": "pk", "AttributeType": "S"}],
            BillingMode="PAY_PER_REQUEST",
        )
        yield t
    billing._table_handle = None


@pytest.fixture
def billing_enabled(monkeypatch, table):
    monkeypatch.setenv("BILLING", "on")
    monkeypatch.setenv("FREE_SCANS_PER_DAY", "2")
    return table


@pytest.fixture
def scanner(monkeypatch):
    result = {"plate": PLATE}
    predict_router.classifier.predict.return_value = ("biryani", 0.99, False)
    predict_router.classifier.top5_predictions.return_value = []

    async def detect(*args, **kwargs):
        return (dict(result["plate"]) if result["plate"] else None), []
    monkeypatch.setattr(predict_router, "detect_all_foods", detect)
    monkeypatch.setattr(predict_router, "upload_food_photo", lambda **kw: "https://example.com/p.jpg")
    return result


def scan(client, headers, content=None):
    if content is None:
        buffer = io.BytesIO()
        Image.new("RGB", (32, 32), "orange").save(buffer, format="JPEG")
        content = buffer.getvalue()
    return client.post("/predict", files={"file": ("p.jpg", content, "image/jpeg")}, headers=headers)


def make_pro(**extra):
    billing.save_record(UID, expires_at=int(time.time()) + 9 * 86400, status="active", **{"provider": "stripe", **extra})


# ── Switched off ──────────────────────────────────────────────────────────
def test_billing_off_leaves_everything_open(client, user_headers, scanner):
    assert client.get("/billing/status", headers=user_headers).json() == {"enabled": False, "plan": "pro"}
    for _ in range(8):
        assert scan(client, user_headers).status_code == 200


def test_checkout_refused_while_off(client, user_headers):
    assert client.post("/billing/checkout", json={}, headers=user_headers).status_code == 503


# ── Free plan ─────────────────────────────────────────────────────────────
def test_free_scans_run_out(client, user_headers, billing_enabled, scanner):
    assert [scan(client, user_headers).status_code for _ in range(3)] == [200, 200, 402]
    body = client.get("/billing/status", headers=user_headers).json()
    assert (body["plan"], body["scans_used"], body["scans_limit"]) == ("free", 2, 2)


def test_failed_scans_are_given_back(client, user_headers, billing_enabled, scanner):
    assert scan(client, user_headers, b"not a photo").status_code == 400
    assert billing.scans_used(UID) == 0
    scanner["plate"] = None
    assert scan(client, user_headers).json()["status"] == "unknown"
    assert billing.scans_used(UID) == 0


def test_coach_and_menu_need_pro(client, user_headers, billing_enabled):
    chat = {"message": "hi", "meals": []}
    assert client.post("/chat", json=chat, headers=user_headers).status_code == 402
    assert client.post("/scan-menu", files={"file": ("m.jpg", b"x", "image/jpeg")}, headers=user_headers).status_code == 402


def test_pro_gets_the_higher_daily_limit(client, user_headers, billing_enabled, scanner, monkeypatch):
    monkeypatch.setenv("PRO_SCANS_PER_DAY", "5")
    make_pro()
    assert [scan(client, user_headers).status_code for _ in range(6)] == [200] * 5 + [429]


def test_admin_is_never_blocked(client, admin_headers, billing_enabled, scanner):
    assert all(scan(client, admin_headers).status_code == 200 for _ in range(4))


def test_users_are_not_locked_out_when_the_table_is_down(client, user_headers, monkeypatch, scanner):
    monkeypatch.setenv("BILLING", "on")
    with mock_aws():   # no table exists
        monkeypatch.setattr(billing, "_table_handle", None)
        assert scan(client, user_headers).status_code == 200
        assert client.get("/billing/status", headers=user_headers).status_code == 503
    billing._table_handle = None


# ── Stripe ────────────────────────────────────────────────────────────────
@pytest.fixture
def stripe_on(monkeypatch, billing_enabled):
    import stripe
    for key, value in {"STRIPE_SECRET_KEY": "sk_x", "STRIPE_WEBHOOK_SECRET": "whsec_x", "STRIPE_PRICE_ID": "price_x"}.items():
        monkeypatch.setenv(key, value)
    subs = {}
    monkeypatch.setattr(stripe.Subscription, "retrieve", lambda sid: subs[sid])
    return subs


def subscription(sid="sub_1", status="active", **extra):
    return {"id": sid, "status": status, "customer": "cus_1", "metadata": {"uid": UID},
            "items": {"data": [{"current_period_end": int(time.time()) + 30 * 86400}]}, **extra}


def send_webhook(client, kind, obj, secret="whsec_x"):
    body = json.dumps({"id": "evt_1", "object": "event", "type": kind, "data": {"object": obj}}).encode()
    now = str(int(time.time()))
    signature = hmac.new(secret.encode(), f"{now}.".encode() + body, hashlib.sha256).hexdigest()
    return client.post("/billing/stripe-webhook", content=body, headers={"stripe-signature": f"t={now},v1={signature}"})


def test_payment_unlocks_and_cancel_locks(client, user_headers, stripe_on, monkeypatch):
    monkeypatch.setattr(billing, "web_prices", dict)
    stripe_on["sub_1"] = subscription()
    assert send_webhook(client, "checkout.session.completed", {"object": "checkout.session", "subscription": "sub_1"}).status_code == 200
    body = client.get("/billing/status", headers=user_headers).json()
    assert body["plan"] == "pro" and body["renews"] is True and body["provider"] == "stripe"

    stripe_on["sub_1"] = subscription(status="canceled")
    send_webhook(client, "customer.subscription.deleted", {"object": "subscription", "id": "sub_1"})
    assert client.get("/billing/status", headers=user_headers).json()["plan"] == "free"


def test_fake_webhook_is_refused(client, stripe_on):
    stripe_on["sub_1"] = subscription()
    response = send_webhook(client, "checkout.session.completed", {"object": "checkout.session", "subscription": "sub_1"}, secret="wrong")
    assert response.status_code == 400
    assert billing.get_record(UID) == {}


def test_old_subscription_ending_keeps_the_new_one(client, stripe_on):
    make_pro(stripe_subscription="sub_new")
    stripe_on["sub_old"] = subscription("sub_old", status="canceled")
    send_webhook(client, "customer.subscription.deleted", {"object": "subscription", "id": "sub_old"})
    assert billing.is_pro(billing.get_record(UID))


def test_late_webhook_does_not_bring_back_a_deleted_account(client, stripe_on):
    stripe_on["sub_1"] = subscription(status="canceled")
    send_webhook(client, "customer.subscription.deleted", {"object": "subscription", "id": "sub_1"})
    assert billing.get_record(UID) == {}


def test_no_second_checkout_for_pro_users(client, user_headers, stripe_on):
    make_pro()
    assert client.post("/billing/checkout", json={}, headers=user_headers).status_code == 409


def test_checkout_uses_the_chosen_plan(client, user_headers, stripe_on, monkeypatch):
    import stripe
    used = []

    def create(**params):
        used.append(params["line_items"][0]["price"])
        return {"url": "https://stripe.example"}
    monkeypatch.setattr(stripe.checkout.Session, "create", create)
    assert client.post("/billing/checkout", json={"plan": "year"}, headers=user_headers).status_code == 409
    monkeypatch.setenv("STRIPE_YEARLY_PRICE_ID", "price_y")
    for plan in ("month", "year"):
        assert client.post("/billing/checkout", json={"plan": plan}, headers=user_headers).status_code == 200
    assert used == ["price_x", "price_y"]


# ── Google Play ───────────────────────────────────────────────────────────
TOKEN = "play-token-123456"


@pytest.fixture
def play_on(monkeypatch, billing_enabled):
    monkeypatch.setenv("GOOGLE_PLAY_SERVICE_ACCOUNT", "{}")
    monkeypatch.setenv("GOOGLE_PLAY_PACKAGE", "com.example.app")
    monkeypatch.setenv("GOOGLE_PLAY_PRODUCT_ID", "nutriscan_pro")
    google = {"calls": [], "purchase": {
        "subscriptionState": "SUBSCRIPTION_STATE_ACTIVE",
        "acknowledgementState": "ACKNOWLEDGEMENT_STATE_PENDING",
        "lineItems": [{"productId": "nutriscan_pro", "expiryTime": "2099-01-01T00:00:00.123Z"}],
        "externalAccountIdentifiers": {"obfuscatedExternalAccountId": billing.play_account_id(UID)},
    }}

    def call(method, path, **kwargs):
        google["calls"].append((method, path))
        return google["purchase"] if method == "GET" else {}
    monkeypatch.setattr(play_service, "_call", call)
    return google


def buy(client, headers):
    return client.post("/billing/google", json={"purchase_token": TOKEN}, headers=headers)


def test_play_purchase_unlocks_and_is_acknowledged(client, user_headers, play_on):
    assert buy(client, user_headers).json() == {"active": True}
    assert billing.is_pro(billing.get_record(UID))
    assert play_on["calls"][-1][1].endswith(":acknowledge")


def test_play_purchase_cannot_be_shared(client, user_headers, admin_headers, play_on):
    buy(client, user_headers)
    assert buy(client, admin_headers).status_code == 409
    del play_on["purchase"]["externalAccountIdentifiers"]
    assert buy(client, admin_headers).status_code == 409


def test_yearly_play_plan_is_acknowledged_as_yearly(client, user_headers, play_on, monkeypatch):
    monkeypatch.setenv("GOOGLE_PLAY_YEARLY_PRODUCT_ID", "nutriscan_pro_yearly")
    play_on["purchase"]["lineItems"][0]["productId"] = "nutriscan_pro_yearly"
    assert buy(client, user_headers).json() == {"active": True}
    assert "subscriptions/nutriscan_pro_yearly/" in play_on["calls"][-1][1]


def test_wrong_product_does_not_unlock(client, user_headers, play_on):
    play_on["purchase"]["lineItems"][0]["productId"] = "something_else"
    assert buy(client, user_headers).json() == {"active": False}


def test_refunded_play_purchase_locks_within_a_day(client, user_headers, play_on):
    buy(client, user_headers)
    play_on["purchase"]["subscriptionState"] = "SUBSCRIPTION_STATE_EXPIRED"
    assert billing.is_pro(billing.current_record(UID))
    billing.save_record(UID, checked_at=int(time.time()) - 2 * 86400)
    assert not billing.is_pro(billing.current_record(UID))


# ── Email check ───────────────────────────────────────────────────────────
def test_unverified_email_can_be_blocked(client, user_headers, monkeypatch):
    monkeypatch.setenv("REQUIRE_VERIFIED_EMAIL", "on")
    assert client.get("/nutrition", params={"food": "banana"}, headers=user_headers).status_code == 403
    assert client.get("/billing/status", headers=user_headers).status_code == 200
