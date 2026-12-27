import logging
import time

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel

from services import account_service, billing_service
from services.auth_service import rate_limit, require_user
from services.billing_service import BillingError
from services.s3_service import delete_photo_keys, key_from_photo_url

log = logging.getLogger("nutriscan.account")
router = APIRouter()

RECENT_SIGN_IN_SECONDS = 600


@router.delete("/account", dependencies=[Depends(rate_limit("delete-account", 10))])
async def delete_account(request: Request, uid: str = Depends(require_user)):
    """
    Cancels any subscription, then deletes all of the user's data. The app asks
    for the password again first, which makes the sign-in time recent.
    """
    if (request.state.claims.get("auth_time") or 0) < time.time() - RECENT_SIGN_IN_SECONDS:
        raise HTTPException(status_code=403, detail="Please enter your password again to delete your account.")
    token = request.headers["authorization"].split(" ", 1)[1].strip()
    try:
        if billing_service.billing_on():
            await run_in_threadpool(billing_service.cancel_subscription, uid)
        await run_in_threadpool(account_service.delete_user_data, uid, token)
        if billing_service.billing_on():
            await run_in_threadpool(billing_service.delete_records, uid)
    except BillingError as e:
        raise HTTPException(status_code=409, detail=str(e))
    except Exception:
        log.exception("Account deletion failed")
        raise HTTPException(
            status_code=500,
            detail="We couldn't delete everything. Please try again. If it keeps failing, contact support.",
        )
    return {"status": "deleted"}


class PhotoRequest(BaseModel):
    image_url: str


@router.post("/photos/delete", dependencies=[Depends(rate_limit("photo-delete", 120))])
async def delete_photo(request: PhotoRequest, uid: str = Depends(require_user)):
    """Deletes the photo and food label of a meal the user is removing."""
    key = key_from_photo_url(request.image_url, uid)
    if not key:
        raise HTTPException(status_code=404, detail="Photo not found.")
    try:
        await run_in_threadpool(delete_photo_keys, [key])
        await run_in_threadpool(account_service.delete_labels, None, {request.image_url})
    except Exception:
        log.exception("Photo deletion failed")
        raise HTTPException(status_code=500, detail="We couldn't delete the photo. Please try again.")
    return {"status": "deleted"}
