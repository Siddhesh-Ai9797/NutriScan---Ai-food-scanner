"""
Deletes everything NutriScan stores about one user: photos, food labels,
meals, water log, profile and plan. The Firebase sign-in itself is removed by
the app straight after this succeeds.

Firestore is called with the user's own ID token, so the security rules apply
and one user can never delete another user's data.
"""
import logging
import os
from datetime import date, datetime, timedelta, timezone

import boto3
import httpx

from services.auth_service import FIREBASE_PROJECT_ID
from services.s3_service import delete_photo_keys, key_from_photo_url, owned_photo_keys

log = logging.getLogger("nutriscan.account")

DB_NAME = f"projects/{FIREBASE_PROJECT_ID}/databases/(default)"
FIRESTORE = f"https://firestore.googleapis.com/v1/{DB_NAME}/documents"
FIRST_DAY = date(2026, 6, 1)   # NutriScan did not exist before this


def _labels_table():
    region = os.getenv("AWS_REGION", "us-east-1")
    return boto3.resource("dynamodb", region_name=region).Table(os.getenv("DYNAMODB_TABLE_NAME", "food-labels"))


def _meals(client: httpx.Client, uid: str) -> list[dict]:
    """Up to 300 of the user's meals as {name, image_url}."""
    response = client.post(f"{FIRESTORE}:runQuery", json={"structuredQuery": {
        "from": [{"collectionId": "meals"}],
        "where": {"fieldFilter": {
            "field": {"fieldPath": "userId"}, "op": "EQUAL", "value": {"stringValue": uid},
        }},
        "limit": 300,
    }})
    response.raise_for_status()
    meals = []
    for row in response.json():
        document = row.get("document")
        if document:
            url = document.get("fields", {}).get("imageUrl", {}).get("stringValue")
            meals.append({"name": document["name"], "image_url": url})
    return meals


def _delete_documents(client: httpx.Client, names: list[str]) -> None:
    for start in range(0, len(names), 400):
        response = client.post(f"{FIRESTORE}:commit", json={
            "writes": [{"delete": name} for name in names[start:start + 400]],
        })
        response.raise_for_status()


def _water_names(uid: str) -> list[str]:
    last = datetime.now(timezone.utc).date() + timedelta(days=1)
    days = (last - FIRST_DAY).days + 1
    return [f"{DB_NAME}/documents/water/{uid}_{FIRST_DAY + timedelta(days=i)}" for i in range(days)]


def delete_labels(uid: str | None, image_urls: set[str]) -> int:
    """Removes the user's food labels, including old ones that only point at the photo."""
    table = _labels_table()
    deleted, start = 0, None
    while True:
        kwargs = {"ProjectionExpression": "image_id, user_id, image_url"}
        if start:
            kwargs["ExclusiveStartKey"] = start
        page = table.scan(**kwargs)
        for item in page.get("Items", []):
            if (uid and item.get("user_id") == uid) or item.get("image_url") in image_urls:
                table.delete_item(Key={"image_id": item["image_id"]})
                deleted += 1
        start = page.get("LastEvaluatedKey")
        if not start:
            return deleted


def delete_user_data(uid: str, id_token: str) -> None:
    """Raises on any failure, so the app never says "deleted" when something is left."""
    with httpx.Client(timeout=20.0, headers={"Authorization": f"Bearer {id_token}"}) as client:
        while True:
            meals = _meals(client, uid)
            if not meals:
                break
            urls = {m["image_url"] for m in meals if m["image_url"]}
            keys = [k for k in (key_from_photo_url(u, uid) for u in urls) if k]
            delete_photo_keys(keys)
            if urls:
                delete_labels(None, urls)
            _delete_documents(client, [m["name"] for m in meals])
        delete_photo_keys(owned_photo_keys(uid))
        delete_labels(uid, set())
        _delete_documents(client, _water_names(uid) + [f"{DB_NAME}/documents/users/{uid}"])
