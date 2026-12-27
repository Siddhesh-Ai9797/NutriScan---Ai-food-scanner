import re
import time

from fastapi import APIRouter, UploadFile, File, HTTPException, Depends, Request
from fastapi.concurrency import run_in_threadpool

from services import metrics_service
from services.auth_service import rate_limit, require_user
from services.billing_service import return_scan, scan_allowance
from services.cache_service import CACHE_ON, photo_cache, photo_key
from services.guardrail_service import NotFoodPhoto, NOT_FOOD_MESSAGE
from services.image_service import normalize_image, ImageError, NOT_AN_IMAGE
from services.s3_service import upload_food_photo
from services.openai_client import VISION_BACKUP_MODEL, VISION_MODEL
from services.vision_service import detect_all_foods

router = APIRouter()

AI_BUSY = "Our food scanner is busy right now. Please try again in a minute."


def _folder_name(name: str) -> str:
    """S3 folder for a food name, e.g. 'Chicken Biryani' -> 'chicken_biryani'."""
    cleaned = re.sub(r"[^a-z0-9]+", "_", name.strip().lower()).strip("_")
    return cleaned or "unknown"


@router.post("/predict", dependencies=[Depends(rate_limit("predict", 60)), Depends(scan_allowance)])
async def predict(request: Request, file: UploadFile = File(...), uid: str = Depends(require_user)):
    """
    Upload a food photo, get back every food on the plate plus total nutrition.

    Flow:
        1. Clean the photo. Same photo seen recently? Reuse that answer (cache).
        2. The OpenAI API names every food and estimates its nutrition. A failed
           call is tried once more with the backup model.
        3. The reply is checked for impossible numbers (output guardrail).
        4. Photo saved to S3; every step is timed and priced (monitoring).
    """
    trace = metrics_service.start_trace("predict")
    status_code = 200
    try:
        result = await _predict(file, trace, uid)
        # A scan that found nothing does not count.
        scan_key = getattr(request.state, "scan_key", None)
        if result["status"] == "unknown" and scan_key:
            await run_in_threadpool(return_scan, scan_key)
        return result
    except HTTPException as e:
        status_code = e.status_code
        raise
    except Exception:
        status_code = 500
        trace.route = "failed"
        raise
    finally:
        metrics_service.finish_trace(trace, status_code)


async def _predict(file: UploadFile, trace, uid: str):
    # ── Validate and normalise the photo ──────────────────────────────────
    # Anything Pillow can open is accepted (JPEG, PNG, WEBP, iPhone HEIC...)
    # and converted to a clean JPEG; other files get a clear 400 message.
    if file.content_type and not (
        file.content_type.startswith("image/") or file.content_type == "application/octet-stream"
    ):
        trace.route = "rejected"
        raise HTTPException(status_code=400, detail=NOT_AN_IMAGE)

    try:
        image_bytes = normalize_image(await file.read())
    except ImageError as e:
        trace.route = "rejected"
        raise HTTPException(status_code=400, detail=str(e))

    key = photo_key(image_bytes)
    analysis = photo_cache.get(key) if CACHE_ON else None
    if analysis is not None:
        trace.route = "cache"
        trace.cache_hit = True
    else:
        analysis = await _analyse(image_bytes, trace)
        if CACHE_ON and (analysis.get("plate") or analysis.get("blocked")):
            photo_cache.set(key, analysis)

    if analysis.get("blocked"):
        trace.route = "blocked"
        raise HTTPException(status_code=422, detail=NOT_FOOD_MESSAGE)

    return await run_in_threadpool(_build_response, analysis, image_bytes, trace, uid)


async def _analyse(image_bytes: bytes, trace) -> dict:
    """Asks the OpenAI API about the photo. The result is safe to cache."""
    plate, flags = None, []
    for attempt, model in (("scan", VISION_MODEL), ("retried", VISION_BACKUP_MODEL)):
        started = time.perf_counter()
        trace.route = attempt
        try:
            plate, flags = await detect_all_foods(image_bytes, model)
        except NotFoodPhoto:
            trace.flag("not_food")
            return {"blocked": True}
        finally:
            trace.stage(attempt, started)
        for rule in flags:
            trace.flag(rule)
        # "no_items" is a real answer: there is food, but it cannot be named.
        if plate is not None or flags == ["no_items"]:
            return {"plate": plate}

    trace.route = "failed"
    if "llm_failed" in flags:
        raise HTTPException(status_code=503, detail=AI_BUSY)
    return {"plate": None}


def _build_response(analysis: dict, image_bytes: bytes, trace, uid: str) -> dict:
    plate = analysis["plate"]
    if plate is None:
        trace.route = "failed"
        return {
            "status" : "unknown",
            "source" : "unknown",
            "route"  : trace.route,
            "message": "Could not identify this food. Please describe it manually.",
        }

    # ── Save the user's photo to S3, filed under the food name ────────────
    name = plate["primary_food"].replace("_", " ")
    started = time.perf_counter()
    try:
        image_url = upload_food_photo(
            image_bytes  = image_bytes,
            food_label   = _folder_name(name),
            uid          = uid,
            content_type = "image/jpeg",
        )
    except Exception:
        image_url = None
        trace.errors.append("s3_upload")
    trace.stage("s3_upload", started)

    items = plate["items"]
    return {
        "status"      : "success",
        "source"      : "openai",
        "route"       : trace.route,
        "food"        : name,
        "items"       : items,
        "calories"    : plate["total_calories"],
        "protein"     : plate["total_protein"],
        "carbs"       : plate["total_carbs"],
        "fat"         : plate["total_fat"],
        "serving"     : f"full meal ({len(items)} item{'s' if len(items) > 1 else ''})",
        "weight_grams": sum(i.get("weight_grams") or 0 for i in items),
        "image_url"   : image_url,
    }
