"""
Checks Google Play subscriptions with Google, using a service account.

GOOGLE_PLAY_SERVICE_ACCOUNT holds the service account JSON,
GOOGLE_PLAY_PACKAGE the Android app id, GOOGLE_PLAY_PRODUCT_ID the monthly
subscription id and GOOGLE_PLAY_YEARLY_PRODUCT_ID the optional yearly one.
"""
import json
import logging
import os
import time
from datetime import datetime

import httpx
from google.auth.transport.requests import Request as GoogleRequest
from google.oauth2 import service_account

from services import billing_service
from services.auth_service import APP_NAME
from services.billing_service import BillingError, GRACE_SECONDS

log = logging.getLogger("nutriscan.play")

SCOPE = "https://www.googleapis.com/auth/androidpublisher"
BASE = "https://androidpublisher.googleapis.com/androidpublisher/v3/applications"
UNAVAILABLE = "Google Play could not confirm the purchase. Please try again in a moment."
# Users keep access until expiryTime in all of these states.
PAID_STATES = {
    "SUBSCRIPTION_STATE_ACTIVE",
    "SUBSCRIPTION_STATE_IN_GRACE_PERIOD",
    "SUBSCRIPTION_STATE_CANCELED",
}

_credentials = None


def play_ready() -> bool:
    return all(os.getenv(k) for k in ("GOOGLE_PLAY_SERVICE_ACCOUNT", "GOOGLE_PLAY_PACKAGE", "GOOGLE_PLAY_PRODUCT_ID"))


def _access_token() -> str:
    global _credentials
    if _credentials is None:
        info = json.loads(os.environ["GOOGLE_PLAY_SERVICE_ACCOUNT"])
        _credentials = service_account.Credentials.from_service_account_info(info, scopes=[SCOPE])
    if not _credentials.valid:
        _credentials.refresh(GoogleRequest())
    return _credentials.token


def _call(method: str, path: str, **kwargs) -> dict:
    if not play_ready():
        raise BillingError(UNAVAILABLE)
    try:
        response = httpx.request(
            method,
            f"{BASE}/{os.environ['GOOGLE_PLAY_PACKAGE']}/purchases/{path}",
            headers={"Authorization": f"Bearer {_access_token()}"},
            timeout=15.0,
            **kwargs,
        )
    except Exception as e:
        log.exception("Google Play request failed")
        raise BillingError(UNAVAILABLE) from e
    if response.status_code in (400, 404, 410):
        raise BillingError("Google Play does not recognise this purchase.")
    if response.status_code >= 300:
        log.error("Google Play answered %s", response.status_code)
        raise BillingError(UNAVAILABLE)
    return response.json() if response.content else {}


def _paid_line(purchase: dict) -> tuple[str | None, int]:
    """(product id, expiry) for one of our own subscriptions, or (None, 0)."""
    ours = set(billing_service.play_product_ids().values())
    for line in purchase.get("lineItems") or []:
        if line.get("productId") in ours and line.get("expiryTime"):
            expiry = datetime.fromisoformat(line["expiryTime"].replace("Z", "+00:00"))
            return line["productId"], int(expiry.timestamp())
    return None, 0


def _path_token(token: str) -> str:
    from urllib.parse import quote
    return quote(token, safe="")


def refresh(uid: str, token: str) -> bool:
    """Reads the purchase from Google and stores the plan. Returns True when it is paid up."""
    purchase = _call("GET", f"subscriptionsv2/tokens/{_path_token(token)}")

    owner = (purchase.get("externalAccountIdentifiers") or {}).get("obfuscatedExternalAccountId")
    if owner and owner != billing_service.play_account_id(uid):
        raise BillingError(f"This purchase belongs to another {APP_NAME} account.")

    product, expires = _paid_line(purchase)
    state = purchase.get("subscriptionState")
    paid = state in PAID_STATES and expires > time.time()
    if not paid:
        # Never let an ended Google purchase switch off a plan paid by card.
        record = billing_service.get_record(uid)
        if record.get("provider") == "google" and record.get("play_token") == token:
            billing_service.save_record(uid, status=state, expires_at=0, renews=False, checked_at=int(time.time()))
        return False

    billing_service.claim_play_token(uid, token)
    if purchase.get("acknowledgementState") == "ACKNOWLEDGEMENT_STATE_PENDING":
        # Google refunds purchases that are not acknowledged within 3 days.
        _call("POST", f"subscriptions/{product}/tokens/{_path_token(token)}:acknowledge", json={})
    billing_service.save_record(
        uid,
        provider="google",
        status=state,
        expires_at=expires + GRACE_SECONDS,
        renews=state != "SUBSCRIPTION_STATE_CANCELED",
        play_token=token,
        play_product=product,
        checked_at=int(time.time()),
    )
    return True


def cancel(token: str, product: str | None) -> None:
    try:
        _call("POST", f"subscriptions/{product}/tokens/{_path_token(token)}:cancel", json={})
    except BillingError:
        raise BillingError(
            "We couldn't cancel your Google Play subscription, so nothing was deleted. "
            "Cancel it in the Google Play app first, then try again."
        )
