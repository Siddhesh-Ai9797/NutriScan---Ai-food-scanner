from botocore.exceptions import BotoCoreError, ClientError
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from typing import Literal

from pydantic import BaseModel, Field

from services import billing_service, play_service
from services.auth_service import rate_limit, require_user
from services.billing_service import BillingError

router = APIRouter(prefix="/billing")
webhook_router = APIRouter(prefix="/billing")

NOT_ON = "Payments are not switched on yet."
DOWN = "Payments are unavailable right now. Please try again."


async def _run(function, *args):
    try:
        return await run_in_threadpool(function, *args)
    except BillingError as e:
        raise HTTPException(status_code=409, detail=str(e))
    except (ClientError, BotoCoreError):
        raise HTTPException(status_code=503, detail=DOWN)


@router.get("/status")
async def status(uid: str = Depends(require_user)):
    """Plan, free scans used today and the price to show."""
    return await _run(billing_service.status, uid)


class CheckoutRequest(BaseModel):
    plan: Literal["month", "year"] = "month"


@router.post("/checkout", dependencies=[Depends(rate_limit("checkout", 10))])
async def checkout(request: Request, choice: CheckoutRequest, uid: str = Depends(require_user)):
    """Starts a card payment on the website. Returns the Stripe page to open."""
    if not billing_service.billing_on() or not billing_service.stripe_ready():
        raise HTTPException(status_code=503, detail=NOT_ON)
    return {"url": await _run(billing_service.create_checkout, uid, request.state.claims.get("email"), choice.plan)}


@router.post("/portal", dependencies=[Depends(rate_limit("checkout", 10))])
async def portal(uid: str = Depends(require_user)):
    """Stripe page where the user can cancel or change their card."""
    if not billing_service.stripe_ready():
        raise HTTPException(status_code=503, detail=NOT_ON)
    return {"url": await _run(billing_service.create_portal, uid)}


class PlayPurchase(BaseModel):
    purchase_token: str = Field(..., min_length=10, max_length=2000)


@router.post("/google", dependencies=[Depends(rate_limit("play", 30))])
async def google_purchase(purchase: PlayPurchase, uid: str = Depends(require_user)):
    """Checks a Google Play purchase with Google and unlocks the account. Also used by Restore purchase."""
    if not billing_service.billing_on() or not play_service.play_ready():
        raise HTTPException(status_code=503, detail=NOT_ON)
    return {"active": await _run(play_service.refresh, uid, purchase.purchase_token)}


@webhook_router.post("/stripe-webhook")
async def stripe_webhook(request: Request):
    """Called by Stripe, not by users. Trusted only when the signature matches."""
    if not billing_service.stripe_ready():
        raise HTTPException(status_code=503, detail=NOT_ON)
    payload = await request.body()
    try:
        await run_in_threadpool(
            billing_service.handle_stripe_webhook, payload, request.headers.get("stripe-signature", ""),
        )
    except ValueError:
        raise HTTPException(status_code=400, detail="Bad signature.")
    # Any other error becomes a 500, and Stripe sends the message again later.
    return {"received": True}
