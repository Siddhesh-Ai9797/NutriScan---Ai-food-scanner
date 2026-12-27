"""
Free and paid plans.

One DynamoDB table (USERS_TABLE, string partition key "pk") holds:
    user#<uid>                 plan, provider and expiry for one user
    usage#<uid>#<yyyy-mm-dd>   free scans used that UTC day (removed by TTL)
    play#<sha256(token)>       which user a Google Play purchase belongs to

Everything here is off until BILLING=on. While it is off, every signed-in user
has full access, exactly as before.
"""
import hashlib
import logging
import os
import time
from datetime import datetime, timezone

import boto3
from botocore.exceptions import BotoCoreError, ClientError
from fastapi import Depends, HTTPException, Request
from fastapi.concurrency import run_in_threadpool

from services.auth_service import APP_NAME, require_user

log = logging.getLogger("nutriscan.billing")

AWS_REGION = os.getenv("AWS_REGION", "us-east-1")
GRACE_SECONDS = 24 * 3600          # covers slow renewals and late webhooks
PLAY_RECHECK_SECONDS = 24 * 3600   # Google Play refunds are noticed within a day

SCAN_LIMIT_MESSAGE = "You have used all {limit} free scans for today. Upgrade to {app} Pro for more, or come back tomorrow."
PRO_LIMIT_MESSAGE = "You have used all {limit} scans for today. Please come back tomorrow."
PRO_ONLY_MESSAGE = "This is a {app} Pro feature. Upgrade to use it."


class BillingError(Exception):
    """A payment provider refused or could not be reached. The message is safe to show."""


def billing_on() -> bool:
    return os.getenv("BILLING", "off").strip().lower() == "on"


def scans_per_day(pro: bool) -> int:
    """A Pro limit exists so one account cannot cost more in AI calls than it pays."""
    return int(os.getenv("PRO_SCANS_PER_DAY", "30") if pro else os.getenv("FREE_SCANS_PER_DAY", "3"))


def users_table_name() -> str:
    return os.getenv("USERS_TABLE", "nutriscan-users")


_table_handle = None


def _table():
    global _table_handle
    if _table_handle is None:
        _table_handle = boto3.resource("dynamodb", region_name=AWS_REGION).Table(users_table_name())
    return _table_handle


def _today() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


# ── Plan records ──────────────────────────────────────────────────────────
def get_record(uid: str) -> dict:
    return _table().get_item(Key={"pk": f"user#{uid}"}, ConsistentRead=True).get("Item") or {}


def save_record(uid: str, **fields) -> None:
    fields = {k: v for k, v in fields.items() if v is not None}
    fields["updated_at"] = int(time.time())
    names = {f"#{i}": k for i, k in enumerate(fields)}
    values = {f":{i}": v for i, v in enumerate(fields.values())}
    _table().update_item(
        Key={"pk": f"user#{uid}"},
        UpdateExpression="SET " + ", ".join(f"#{i} = :{i}" for i in range(len(fields))),
        ExpressionAttributeNames=names,
        ExpressionAttributeValues=values,
    )


def delete_records(uid: str) -> None:
    record = get_record(uid)
    if record.get("play_token"):
        _table().delete_item(Key={"pk": _play_key(record["play_token"])})
    _table().delete_item(Key={"pk": f"user#{uid}"})
    _table().delete_item(Key={"pk": f"usage#{uid}#{_today()}"})


def is_pro(record: dict) -> bool:
    return int(record.get("expires_at") or 0) > time.time()


def current_record(uid: str) -> dict:
    """The user's record, refreshed from Google Play when it is stale."""
    record = get_record(uid)
    if record.get("provider") == "google" and record.get("play_token"):
        stale = int(record.get("checked_at") or 0) < time.time() - PLAY_RECHECK_SECONDS
        if stale or not is_pro(record):
            # An ended plan is rechecked at most every 10 minutes.
            if int(record.get("checked_at") or 0) < time.time() - 600:
                try:
                    from services import play_service
                    play_service.refresh(uid, record["play_token"])
                    record = get_record(uid)
                except BillingError:
                    log.warning("Google Play recheck failed; keeping the stored plan")
    return record


# ── Daily scan counter ─────────────────────────────────────────────────────
def scans_used(uid: str) -> int:
    item = _table().get_item(Key={"pk": f"usage#{uid}#{_today()}"}).get("Item") or {}
    return int(item.get("scans") or 0)


def take_scan(uid: str, limit: int) -> str | None:
    """Counts one scan. Returns the counter key, or None when today's scans are used up."""
    key = f"usage#{uid}#{_today()}"
    try:
        _table().update_item(
            Key={"pk": key},
            UpdateExpression="SET #ttl = :ttl ADD scans :one",
            ConditionExpression="attribute_not_exists(scans) OR scans < :limit",
            ExpressionAttributeNames={"#ttl": "ttl"},
            ExpressionAttributeValues={":one": 1, ":limit": limit, ":ttl": int(time.time()) + 3 * 86400},
        )
        return key
    except ClientError as e:
        if e.response["Error"]["Code"] == "ConditionalCheckFailedException":
            return None
        raise


def return_scan(key: str) -> None:
    try:
        _table().update_item(
            Key={"pk": key},
            UpdateExpression="ADD scans :minus",
            ConditionExpression="scans > :zero",
            ExpressionAttributeValues={":minus": -1, ":zero": 0},
        )
    except (ClientError, BotoCoreError):
        log.warning("Could not give a failed scan back")


# ── Route guards ──────────────────────────────────────────────────────────
def _is_admin(request: Request) -> bool:
    admin = os.getenv("ADMIN_EMAIL", "").strip().lower()
    return bool(admin) and str(request.state.claims.get("email", "")).strip().lower() == admin


async def require_verified(request: Request, uid: str = Depends(require_user)) -> str:
    """Optional: with REQUIRE_VERIFIED_EMAIL=on, AI features need a confirmed email address."""
    if os.getenv("REQUIRE_VERIFIED_EMAIL", "off").strip().lower() == "on" and not request.state.claims.get("email_verified"):
        raise HTTPException(status_code=403, detail="Please confirm your email address first. Check your inbox for our link.")
    return uid


async def require_pro(request: Request, uid: str = Depends(require_verified)) -> str:
    """Pro-only features. If our own table is down, users are let in rather than locked out."""
    if not billing_on() or _is_admin(request):
        return uid
    try:
        record = await run_in_threadpool(current_record, uid)
    except (ClientError, BotoCoreError):
        log.exception("Plan lookup failed")
        return uid
    if not is_pro(record):
        raise HTTPException(status_code=402, detail=PRO_ONLY_MESSAGE.format(app=APP_NAME))
    return uid


async def scan_allowance(request: Request, uid: str = Depends(require_verified)):
    """Counts the scan, and gives it back if it does not succeed."""
    if not billing_on() or _is_admin(request):
        yield
        return
    key = request.state.scan_key = None
    try:
        record = await run_in_threadpool(current_record, uid)
        pro = is_pro(record)
        limit = scans_per_day(pro)
        key = await run_in_threadpool(take_scan, uid, limit)
        if key is None and pro:
            raise HTTPException(status_code=429, detail=PRO_LIMIT_MESSAGE.format(limit=limit))
        if key is None:
            raise HTTPException(status_code=402, detail=SCAN_LIMIT_MESSAGE.format(limit=limit, app=APP_NAME))
        request.state.scan_key = key
    except (ClientError, BotoCoreError):
        log.exception("Scan counter failed")
    try:
        yield
    except Exception:
        if key:
            await run_in_threadpool(return_scan, key)
        raise


# ── Stripe ────────────────────────────────────────────────────────────────
def stripe_ready() -> bool:
    return all(os.getenv(k) for k in ("STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRICE_ID"))


def _stripe():
    import stripe
    stripe.api_key = os.getenv("STRIPE_SECRET_KEY")
    return stripe


def app_url() -> str:
    return os.getenv("APP_URL", "https://nutri-scan-ai-food-scanner.vercel.app").rstrip("/")


_price_cache: dict = {}


def stripe_price_ids() -> dict:
    """Monthly is required; yearly is optional."""
    ids = {"month": os.getenv("STRIPE_PRICE_ID"), "year": os.getenv("STRIPE_YEARLY_PRICE_ID")}
    return {plan: price_id for plan, price_id in ids.items() if price_id}


def web_prices() -> dict:
    """Prices shown in the app, read from Stripe so the two can never differ."""
    if not stripe_ready():
        return {}
    prices = {plan: _stripe_price(price_id) for plan, price_id in stripe_price_ids().items()}
    return {plan: price for plan, price in prices.items() if price}


def _stripe_price(price_id: str) -> dict | None:
    cached = _price_cache.get(price_id)
    if cached and cached["until"] > time.time():
        return cached["price"]
    try:
        p = _stripe().Price.retrieve(price_id)
        price = {
            "amount": p["unit_amount"],
            "currency": p["currency"],
        }
    except Exception:
        log.exception("Could not read the Stripe price")
        return None
    _price_cache[price_id] = {"price": price, "until": time.time() + 3600}
    return price


def create_checkout(uid: str, email: str | None, plan: str = "month") -> str:
    price_id = stripe_price_ids().get(plan)
    if not price_id:
        raise BillingError("This plan is not available.")
    record = current_record(uid)
    if is_pro(record):
        raise BillingError(f"You already have {APP_NAME} Pro.")
    stripe = _stripe()
    params = {
        "mode": "subscription",
        "line_items": [{"price": price_id, "quantity": 1}],
        "client_reference_id": uid,
        "subscription_data": {"metadata": {"uid": uid}},
        "success_url": f"{app_url()}/?upgraded=1",
        "cancel_url": f"{app_url()}/",
    }
    if record.get("stripe_customer"):
        params["customer"] = record["stripe_customer"]
    elif email:
        params["customer_email"] = email
    try:
        return stripe.checkout.Session.create(**params)["url"]
    except stripe.StripeError:
        log.exception("Stripe checkout failed")
        raise BillingError("Checkout is unavailable right now. Please try again.")


def create_portal(uid: str) -> str:
    customer = get_record(uid).get("stripe_customer")
    if not customer:
        raise BillingError("There is no card subscription on this account.")
    stripe = _stripe()
    try:
        return stripe.billing_portal.Session.create(customer=customer, return_url=f"{app_url()}/")["url"]
    except stripe.StripeError:
        log.exception("Stripe portal failed")
        raise BillingError("Subscription settings are unavailable right now. Please try again.")


def _period_end(sub) -> int:
    """Newer Stripe API versions keep the period end on the item, older ones on the subscription."""
    end = sub.get("current_period_end")
    if not end:
        items = (sub.get("items") or {}).get("data") or []
        end = max((i.get("current_period_end") or 0 for i in items), default=0)
    return int(end or 0)


def apply_stripe_subscription(subscription_id: str) -> None:
    """
    Reads the subscription fresh from Stripe and stores the result, so webhooks
    that arrive twice or out of order still end in the right state.
    """
    sub = _stripe().Subscription.retrieve(subscription_id)
    uid = (sub.get("metadata") or {}).get("uid")
    if not uid:
        log.warning("Stripe subscription without a NutriScan user")
        return
    active = sub["status"] in ("active", "trialing", "past_due")
    record = get_record(uid)
    if not active:
        # Nothing to end: the account was deleted, or never had a plan.
        if not record:
            return
        # An old, ended subscription must not switch off a newer one.
        if is_pro(record) and record.get("stripe_subscription") != sub["id"]:
            return
    save_record(
        uid,
        provider="stripe",
        status=sub["status"],
        expires_at=_period_end(sub) + GRACE_SECONDS if active else 0,
        renews=bool(active and not sub.get("cancel_at_period_end") and not sub.get("cancel_at")),
        stripe_customer=sub["customer"],
        stripe_subscription=sub["id"],
    )


def handle_stripe_webhook(payload: bytes, signature: str) -> None:
    """Raises ValueError when the message is not really from Stripe."""
    stripe = _stripe()
    try:
        event = stripe.Webhook.construct_event(payload, signature, os.getenv("STRIPE_WEBHOOK_SECRET"))
    except (ValueError, stripe.SignatureVerificationError) as e:
        raise ValueError("bad signature") from e
    obj = event["data"]["object"]
    kind = event["type"]
    if kind == "checkout.session.completed" and obj.get("subscription"):
        apply_stripe_subscription(obj["subscription"])
    elif kind in ("customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted"):
        apply_stripe_subscription(obj["id"])


def cancel_subscription(uid: str) -> None:
    """Stops future charges before an account is deleted. Raises BillingError if that fails."""
    record = get_record(uid)
    if record.get("provider") == "stripe" and record.get("stripe_subscription") and record.get("status") != "canceled":
        stripe = _stripe()
        try:
            stripe.Subscription.cancel(record["stripe_subscription"])
        except stripe.InvalidRequestError as e:
            if getattr(e, "code", None) != "resource_missing":
                raise BillingError("We couldn't cancel your subscription, so nothing was deleted. Please try again.")
        except stripe.StripeError:
            raise BillingError("We couldn't cancel your subscription, so nothing was deleted. Please try again.")
    elif record.get("provider") == "google" and record.get("play_token") and is_pro(record):
        from services import play_service
        play_service.cancel(record["play_token"], record.get("play_product"))


def _play_key(token: str) -> str:
    return "play#" + hashlib.sha256(token.encode()).hexdigest()


def claim_play_token(uid: str, token: str) -> None:
    """A Google Play purchase can unlock one NutriScan account only."""
    try:
        _table().put_item(
            Item={"pk": _play_key(token), "uid": uid},
            ConditionExpression="attribute_not_exists(pk) OR uid = :uid",
            ExpressionAttributeValues={":uid": uid},
        )
    except ClientError as e:
        if e.response["Error"]["Code"] == "ConditionalCheckFailedException":
            raise BillingError(f"This purchase is already used by another {APP_NAME} account.")
        raise


# ── What the app shows ────────────────────────────────────────────────────
def status(uid: str) -> dict:
    if not billing_on():
        return {"enabled": False, "plan": "pro"}
    record = current_record(uid)
    pro = is_pro(record)
    return {
        "enabled": True,
        "plan": "pro" if pro else "free",
        "provider": record.get("provider") if pro else None,
        "renews": bool(record.get("renews")) if pro else False,
        "expires_at": int(record["expires_at"]) - GRACE_SECONDS if pro else None,
        "scans_used": scans_used(uid),
        "scans_limit": scans_per_day(pro),
        "free_scans": scans_per_day(False),
        "pro_scans": scans_per_day(True),
        "web_prices": web_prices(),
        "play_products": play_product_ids(),
        "play_account": play_account_id(uid),
    }


def play_product_ids() -> dict:
    ids = {"month": os.getenv("GOOGLE_PLAY_PRODUCT_ID"), "year": os.getenv("GOOGLE_PLAY_YEARLY_PRODUCT_ID")}
    return {plan: product for plan, product in ids.items() if product}


def play_account_id(uid: str) -> str:
    """Google asks for an id that does not reveal the user."""
    return hashlib.sha256(f"nutriscan:{uid}".encode()).hexdigest()
