# ------------------------------------------------------------------------------
# S3 (Simple Storage Service): object storage in AWS. We use two buckets.
#
# 1. Uploads bucket: stores the encrypted file blobs. The browser never has
#    direct access; it uploads/downloads only via "presigned" URLs that our
#    Lambdas generate. Presigned = temporary URL with embedded permission so
#    S3 accepts the request without the client needing AWS credentials.
#    Lifecycle rules delete objects after expiry (e.g. 24h) and abort stuck
#    multipart uploads. No public access.
#
# 2. SPA bucket: holds the static web app (HTML, JS, CSS). Not publicly
#    readable; only CloudFront (our CDN) can read it, via Origin Access
#    Control (OAC). So users hit CloudFront, which fetches from this bucket.
# ------------------------------------------------------------------------------

locals {
  account_id = data.aws_caller_identity.current.account_id
  # Globally unique bucket names (account ID ensures uniqueness within project)
  uploads_bucket_name = "${var.project_name}-uploads-${local.account_id}"
  spa_bucket_name     = "${var.project_name}-spa-${local.account_id}"
  # Lifecycle expiration in days (from expiry_hours; minimum 1 day)
  expiry_days = max(1, ceil(var.expiry_hours / 24))
}

# --- Uploads bucket: client ciphertext, lifecycle from var.expiry_hours ---
# Objects are "doubly encrypted": (1) SPA encrypts in the browser (AES-GCM; key in URL fragment),
# so only ciphertext is uploaded; (2) S3 SSE below encrypts that ciphertext at rest. Client layer
# protects content from the server; SSE satisfies encryption-at-rest and compliance.

resource "aws_s3_bucket" "uploads" {
  bucket        = local.uploads_bucket_name
  force_destroy = true

  tags = {
    Project = var.project_name
    Purpose = "Encrypted blobs - signed URL access only"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "uploads" {
  bucket = aws_s3_bucket.uploads.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_public_access_block" "uploads" {
  bucket = aws_s3_bucket.uploads.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls     = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_lifecycle_configuration" "uploads" {
  bucket = aws_s3_bucket.uploads.id

  rule {
    id     = "expire-objects"
    status = "Enabled"

    filter {} # apply to all objects

    expiration {
      days = local.expiry_days
    }

    abort_incomplete_multipart_upload {
      days_after_initiation = local.expiry_days
    }
  }
}

# CORS so the SPA (browser) can POST presigned form (upload) and GET presigned URL (download).
resource "aws_s3_bucket_cors_configuration" "uploads" {
  bucket = aws_s3_bucket.uploads.id

  cors_rule {
    allowed_headers = ["*"]
    allowed_methods = ["GET", "POST"]
    allowed_origins = ["https://${aws_cloudfront_distribution.spa.domain_name}"]
    expose_headers  = []
  }
}

# --- SPA bucket: static site; fronted by CloudFront (OAC, bucket policy in cloudfront.tf) ---

resource "aws_s3_bucket" "spa" {
  bucket        = local.spa_bucket_name
  force_destroy = true

  tags = {
    Project = var.project_name
    Purpose = "Static SPA - CloudFront only when deployed"
  }
}

resource "aws_s3_bucket_public_access_block" "spa" {
  bucket = aws_s3_bucket.spa.id

  block_public_acls       = true
  block_public_policy    = true
  ignore_public_acls     = true
  restrict_public_buckets = true
}
