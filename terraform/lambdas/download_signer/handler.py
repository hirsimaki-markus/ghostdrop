"""
Download-signer Lambda: called by the SPA when the user opens a download link (remote mode).
The link fragment contains objectId (and in the browser, key/nonce). The SPA sends only
objectId to POST /download-url; API Gateway invokes this function with that body.

We validate objectId (UUID v4), then generate a presigned GET URL for the object at
uploads/<objectId>. The browser fetches the ciphertext from S3 using that URL, then
decrypts in the client. We never see the key, nonce, or file contents.

Input:  { "objectId": "uuid" }
Output: { "downloadUrl": "https://...", "expiresIn": number }

Do not log the request body; encryption key/nonce stay in the browser and never reach this Lambda.
"""
import json
import os
import re

import boto3

# Reject oversized bodies to limit parsing cost and abuse (valid payload is small: objectId only).
MAX_BODY_BYTES = 1024

UUID_V4_REGEX = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$",
    re.IGNORECASE,
)


def lambda_handler(event, context):
    """Entry point when API Gateway invokes this Lambda (POST /download-url)."""
    body = _parse_body(event)
    if body is None:
        return _response(400, {"error": "Invalid request body"})

    object_id = body.get("objectId")
    if object_id is None:
        return _response(400, {"error": "objectId required"})

    # objectId is the S3 key suffix; restrict to UUID v4 to avoid path traversal / abuse.
    if not UUID_V4_REGEX.fullmatch(str(object_id).strip()):
        return _response(400, {"error": "Invalid objectId"})

    bucket = os.environ["BUCKET_NAME"]
    expiry = int(os.environ["URL_EXPIRY_SECONDS"])
    key = f"uploads/{object_id}"
    region = os.environ.get("AWS_REGION", "eu-north-1")

    # Use regional endpoint so the presigned URL does not hit the global endpoint (307 redirect omits CORS headers).
    endpoint = f"https://s3.{region}.amazonaws.com"
    s3 = boto3.client("s3", region_name=region, endpoint_url=endpoint)
    url = s3.generate_presigned_url(
        "get_object",
        Params={"Bucket": bucket, "Key": key},
        ExpiresIn=expiry,
    )

    return _response(200, {"downloadUrl": url, "expiresIn": expiry})


def _parse_body(event):
    """Extract and parse JSON body from API Gateway event (body may be string or already parsed).
    Rejects non-string/non-dict body, oversized raw body (> MAX_BODY_BYTES), and invalid JSON.
    """
    try:
        raw = event.get("body")
        if raw is None:
            return None
        if isinstance(raw, str):
            if len(raw.encode("utf-8")) > MAX_BODY_BYTES:
                return None
            return json.loads(raw)
        if isinstance(raw, dict):
            return raw
        return None
    except (json.JSONDecodeError, TypeError):
        return None


def _response(status_code, body):
    """Return an API Gateway HTTP response with JSON body."""
    return {
        "statusCode": status_code,
        "headers": {"Content-Type": "application/json"},
        "body": json.dumps(body),
    }
