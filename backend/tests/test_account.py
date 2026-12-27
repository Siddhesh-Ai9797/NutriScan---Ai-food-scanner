"""Account and photo deletion, and the 3 user training rule."""
import importlib.util
import json
import os
import re

import boto3
import httpx
import pytest
from moto import mock_aws

from services import account_service, billing_service, s3_service
from tests.conftest import sign_in_age

UID = "user-1"
BUCKET = s3_service.S3_BUCKET
URL = f"https://{BUCKET}.s3.us-east-1.amazonaws.com/"


class FakeFirestore:
    def __init__(self, meals):
        self.docs = {f"{account_service.DB_NAME}/documents/meals/{i}": m for i, m in enumerate(meals)}
        self.docs[f"{account_service.DB_NAME}/documents/users/{UID}"] = {"userId": UID}
        self.docs[f"{account_service.DB_NAME}/documents/water/{UID}_2026-07-04"] = {"userId": UID}
        self.docs[f"{account_service.DB_NAME}/documents/users/someone-else"] = {"userId": "someone-else"}
        self.fail = False

    def handle(self, request):
        assert request.headers["authorization"] == "Bearer user-token"
        if self.fail:
            return httpx.Response(503)
        body = json.loads(request.content)
        if request.url.path.endswith(":commit"):
            assert len(body["writes"]) <= 500
            for write in body["writes"]:
                assert UID in write["delete"] or "/meals/" in write["delete"]
                self.docs.pop(write["delete"], None)
            return httpx.Response(200, json={})
        wanted = body["structuredQuery"]["where"]["fieldFilter"]["value"]["stringValue"]
        rows = [{"document": {"name": n, "fields": {"imageUrl": {"stringValue": m["imageUrl"]} if m["imageUrl"] else {"nullValue": None}}}}
                for n, m in self.docs.items() if "/meals/" in n and m["userId"] == wanted]
        return httpx.Response(200, json=rows[:300] or [{"readTime": "now"}])


@pytest.fixture
def world(monkeypatch):
    with mock_aws():
        s3 = boto3.client("s3", region_name="us-east-1")
        s3.create_bucket(Bucket=BUCKET)
        s3.put_bucket_versioning(Bucket=BUCKET, VersioningConfiguration={"Status": "Enabled"})
        monkeypatch.setattr(s3_service, "s3_client", s3)
        labels = boto3.resource("dynamodb", region_name="us-east-1").create_table(
            TableName="food-labels", BillingMode="PAY_PER_REQUEST",
            KeySchema=[{"AttributeName": "image_id", "KeyType": "HASH"}],
            AttributeDefinitions=[{"AttributeName": "image_id", "AttributeType": "S"}],
        )
        keys = {"old": "user-uploads/biryani/old.jpg", "new": f"user-uploads/u/{UID}/biryani/new.jpg",
                "unlogged": f"user-uploads/u/{UID}/biryani/unlogged.jpg", "other": "user-uploads/u/user-2/biryani/x.jpg"}
        for key in keys.values():
            s3.put_object(Bucket=BUCKET, Key=key, Body=b"x")
        labels.put_item(Item={"image_id": "a", "image_url": URL + keys["old"]})
        labels.put_item(Item={"image_id": "b", "image_url": URL + keys["new"], "user_id": UID})
        labels.put_item(Item={"image_id": "c", "image_url": URL + keys["other"], "user_id": "user-2"})
        meals = [{"userId": UID, "imageUrl": URL + keys["old"]}, {"userId": UID, "imageUrl": URL + keys["new"]},
                 {"userId": "user-2", "imageUrl": URL + keys["other"]}] + [{"userId": UID, "imageUrl": None}] * 450
        firestore = FakeFirestore(meals)
        real = httpx.Client
        monkeypatch.setattr(account_service.httpx, "Client",
                            lambda **kw: real(transport=httpx.MockTransport(firestore.handle), **kw))

        class World:
            store = firestore
            photos = staticmethod(lambda: {v["Key"] for v in s3.list_object_versions(Bucket=BUCKET).get("Versions", [])})
            label_ids = staticmethod(lambda: {i["image_id"] for i in labels.scan()["Items"]})
        World.keys = keys
        yield World


def test_delete_account_removes_everything_of_this_user_only(client, user_headers, world):
    assert client.delete("/account", headers=user_headers).status_code == 200
    assert world.photos() == {world.keys["other"]}
    assert world.label_ids() == {"c"}
    assert {re.sub(r".*/documents/", "", n) for n in world.store.docs} == {"meals/2", "users/someone-else"}


def test_delete_account_needs_a_recent_sign_in(client, user_headers, world):
    sign_in_age["seconds"] = 3600
    assert client.delete("/account", headers=user_headers).status_code == 403
    assert len(world.photos()) == 4


def test_delete_account_reports_failure(client, user_headers, world):
    world.store.fail = True
    assert client.delete("/account", headers=user_headers).status_code == 500


def test_nothing_is_deleted_if_the_subscription_cannot_be_cancelled(client, user_headers, world, monkeypatch):
    monkeypatch.setenv("BILLING", "on")

    def refuse(uid):
        raise billing_service.BillingError("We couldn't cancel your subscription, so nothing was deleted.")
    monkeypatch.setattr(billing_service, "cancel_subscription", refuse)
    assert client.delete("/account", headers=user_headers).status_code == 409
    assert len(world.photos()) == 4


def test_delete_one_photo(client, user_headers, world):
    url = URL + world.keys["new"]
    assert client.post("/photos/delete", json={"image_url": url}, headers=user_headers).status_code == 200
    assert world.keys["new"] not in world.photos()
    assert world.label_ids() == {"a", "c"}


def test_cannot_delete_or_read_another_users_photo(client, user_headers, world):
    url = URL + world.keys["other"]
    assert client.post("/photos/delete", json={"image_url": url}, headers=user_headers).status_code == 404
    assert world.keys["other"] in world.photos()
    assert s3_service.download_food_photo(url, UID) is None


# ── Training rule ─────────────────────────────────────────────────────────
def _rules():
    path = os.path.join(os.path.dirname(__file__), "../../pipeline/label_rules.py")
    spec = importlib.util.spec_from_file_location("label_rules", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _label(food, user=None, **extra):
    return {"image_id": "x", "food_name": food, "confirmed": True, "image_url": "u", **({"user_id": user} if user else {}), **extra}


def test_training_needs_three_different_users():
    training_labels = _rules().training_labels
    same_user = [_label("poha", "a")] * 5
    assert training_labels(same_user) == []
    assert training_labels([_label("poha", "a"), _label("poha", "b")]) == []
    three = [_label("poha", "a"), _label("Poha ", "b"), _label("poha", "c")]
    assert len(training_labels(three + [_label("dosa", "a")])) == 3


def test_used_labels_still_count_as_agreement_but_are_not_reused():
    items = [_label("poha", u, used_for_training=True) for u in "abc"] + [_label("poha", "d"), _label("poha")]
    assert len(_rules().training_labels(items)) == 2


def test_label_counts_are_for_the_admin_only(client, user_headers):
    assert client.get("/training-data/count", headers=user_headers).status_code == 403
