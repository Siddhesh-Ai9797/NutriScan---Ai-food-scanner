import boto3
import os
import uuid
from dotenv import load_dotenv

load_dotenv(os.path.join(os.path.dirname(__file__), "../../.env"))

S3_BUCKET = os.getenv("S3_BUCKET_NAME", "food-scanner-unknown-foods")
AWS_REGION = os.getenv("AWS_REGION", "us-east-1")

# New photos live under user-uploads/u/<uid>/. Older ones are in
# user-uploads/<food>/ and have no owner in their name.
OWNED_PREFIX = "user-uploads/u/"

s3_client = boto3.client(
    "s3",
    region_name          = AWS_REGION,
    aws_access_key_id    = os.getenv("AWS_ACCESS_KEY_ID"),
    aws_secret_access_key= os.getenv("AWS_SECRET_ACCESS_KEY"),
)


def upload_food_photo(image_bytes: bytes, food_label: str, uid: str, content_type: str = "image/jpeg") -> str:
    """
    Uploads a food photo to S3.
    Returns its URL. The bucket is private, so the URL alone cannot be opened.

    Args:
        image_bytes : raw image bytes
        food_label  : food name e.g. "hamburger" (used for folder organization)
        uid         : owner, so every photo of a user can be found and deleted
        content_type: image MIME type

    Returns:
        S3 URL string
    """
    image_id = str(uuid.uuid4())
    s3_key   = f"{OWNED_PREFIX}{uid}/{food_label}/{image_id}.jpg"

    s3_client.put_object(
        Bucket     = S3_BUCKET,
        Key        = s3_key,
        Body       = image_bytes,
        ContentType= content_type,
    )

    url = f"https://{S3_BUCKET}.s3.{AWS_REGION}.amazonaws.com/{s3_key}"
    return url


def key_from_photo_url(image_url: str, uid: str | None = None) -> str | None:
    """
    Turns a URL made by upload_food_photo back into its S3 key.
    Only accepts our own bucket and the user-uploads/ folder, so a client
    cannot make the server read arbitrary objects or other websites.
    With `uid`, a photo that belongs to someone else is refused too.
    """
    prefix = f"https://{S3_BUCKET}.s3.{AWS_REGION}.amazonaws.com/"
    if not image_url or not image_url.startswith(prefix):
        return None
    key = image_url[len(prefix):].split("?", 1)[0]
    if not key.startswith("user-uploads/") or ".." in key:
        return None
    if uid is not None and key.startswith(OWNED_PREFIX) and not key.startswith(f"{OWNED_PREFIX}{uid}/"):
        return None
    return key


def signed_photo_url(image_url: str, expires_in: int = 900) -> str | None:
    """Temporary read link for one of our photos (bucket is private). None if the URL isn't ours."""
    key = key_from_photo_url(image_url)
    if not key:
        return None
    return s3_client.generate_presigned_url(
        "get_object", Params={"Bucket": S3_BUCKET, "Key": key}, ExpiresIn=expires_in,
    )


def download_food_photo(image_url: str, uid: str | None = None, max_bytes: int = 10 * 1024 * 1024) -> bytes | None:
    """Reads a photo we uploaded earlier. Returns None if the URL is not ours or the read fails."""
    key = key_from_photo_url(image_url, uid)
    if not key:
        return None
    try:
        obj = s3_client.get_object(Bucket=S3_BUCKET, Key=key)
        if obj.get("ContentLength", 0) > max_bytes:
            return None
        return obj["Body"].read()
    except Exception:
        return None


def owned_photo_keys(uid: str) -> list[str]:
    """Every photo stored under this user's folder."""
    keys, token = [], None
    while True:
        kwargs = {"Bucket": S3_BUCKET, "Prefix": f"{OWNED_PREFIX}{uid}/"}
        if token:
            kwargs["ContinuationToken"] = token
        page = s3_client.list_objects_v2(**kwargs)
        keys += [item["Key"] for item in page.get("Contents", [])]
        token = page.get("NextContinuationToken")
        if not token:
            return keys


def delete_photo_keys(keys: list[str]) -> None:
    """
    Deletes photos for good. The bucket keeps old versions of its files, so every
    version is removed too. Raises if S3 refuses any of them.
    """
    targets = []
    for key in keys:
        pages = s3_client.get_paginator("list_object_versions").paginate(Bucket=S3_BUCKET, Prefix=key)
        for page in pages:
            for version in page.get("Versions", []) + page.get("DeleteMarkers", []):
                if version["Key"] == key:
                    targets.append({"Key": key, "VersionId": version["VersionId"]})
    for start in range(0, len(targets), 1000):
        result = s3_client.delete_objects(
            Bucket=S3_BUCKET, Delete={"Objects": targets[start:start + 1000], "Quiet": True},
        )
        if result.get("Errors"):
            raise RuntimeError(f"S3 could not delete {len(result['Errors'])} photos: {result['Errors'][0].get('Code')}")
