"""
Upload-signer Lambda: called by the SPA when the user chooses "Save" (remote mode).
API Gateway receives POST /upload-url with JSON { size, objectId }; it invokes this
function with that body. We never see the file, key, or nonce — only metadata.

We validate size and objectId (UUID v4), then generate a presigned POST URL for S3.
A presigned URL is a time-limited URL that allows the client to upload directly to
S3 without our backend ever touching the bytes. The S3 policy includes
content-length-range so the bucket enforces the same size limit.

Input:  { "size": number, "objectId": "uuid" }
Output: { "postUrl": "https://...", "formFields": { ... }, "expiresIn": number }
The client then POSTs multipart/form-data to postUrl with formFields + file (field "file").

Do not log the request body; encryption key/nonce stay in the browser and never reach this Lambda.
"""
import json
import os
import re

import boto3

# Reject oversized bodies to limit parsing cost and abuse (valid payload is small: size + objectId).
MAX_BODY_BYTES = 1024

UUID_V4_REGEX = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$",
    re.IGNORECASE,
)


def lambda_handler(event, context):
    """Entry point when API Gateway invokes this Lambda (POST /upload-url)."""
    body = _parse_body(event)
    if body is None:
        return _response(400, {"error": "Invalid request body"})

    size = body.get("size")
    object_id = body.get("objectId")

    if size is None or object_id is None:
        return _response(400, {"error": "size and objectId required"})

    try:
        size = int(size)
    except (TypeError, ValueError):
        return _response(400, {"error": "size must be a number"})

    max_bytes = int(os.environ["MAX_FILE_BYTES"])
    if size < 0 or size > max_bytes:
        return _response(400, {"error": "Invalid size"})

    # objectId becomes the S3 key prefix; restrict to UUID v4 to avoid path traversal / abuse.
    if not UUID_V4_REGEX.fullmatch(str(object_id).strip()):
        return _response(400, {"error": "Invalid objectId"})

    bucket = os.environ["BUCKET_NAME"]
    expiry = int(os.environ["URL_EXPIRY_SECONDS"])
    key = f"uploads/{object_id}"
    region = os.environ.get("AWS_REGION", "eu-north-1")

    # Use regional endpoint so the presigned URL does not hit the global endpoint (which returns 307 redirect;
    # redirect responses omit CORS headers and the browser blocks).
    endpoint = f"https://s3.{region}.amazonaws.com"
    s3 = boto3.client("s3", region_name=region, endpoint_url=endpoint)
    # success_action_status=201 so S3 returns 201 + body instead of 302 redirect; redirects often omit CORS headers.
    # Conditions enforce the same size limit at S3 so a tampered client cannot upload more than max_bytes.
    presigned = s3.generate_presigned_post(
        Bucket=bucket,
        Key=key,
        Fields={"success_action_status": "201"},
        Conditions=[
            ["eq", "$success_action_status", "201"],
            ["content-length-range", 0, max_bytes],
        ],
        ExpiresIn=expiry,
    )

    return _response(
        200,
        {
            "postUrl": presigned["url"],
            "formFields": presigned["fields"],
            "expiresIn": expiry,
        },
    )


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
