# ------------------------------------------------------------------------------
# Terraform outputs: values we need after "terraform apply" to build the SPA
# and run "make publish". The Makefile reads these (e.g. api_base_url for
# VITE_API_BASE, spa_bucket_name for aws s3 sync, cloudfront_distribution_id
# for cache invalidation). See README and Makefile.
# ------------------------------------------------------------------------------

output "max_file_bytes" {
  description = "Max file size in bytes for VITE_MAX_FILE_BYTES."
  value       = var.max_file_bytes
}

output "min_loading_delay_ms" {
  description = "Min loading delay in ms for VITE_MIN_LOADING_DELAY_MS."
  value       = var.min_loading_delay_ms
}

output "expiry_hours" {
  description = "Expiry in hours for VITE_EXPIRY_HOURS."
  value       = var.expiry_hours
}

# S3 buckets (for Lambdas and make publish)

output "uploads_bucket_name" {
  description = "S3 bucket name for encrypted uploads (objects under uploads/<uuid>)."
  value       = aws_s3_bucket.uploads.id
}

output "spa_bucket_name" {
  description = "S3 bucket name for the static SPA (make publish uploads app/dist here)."
  value       = aws_s3_bucket.spa.id
}

# API base URL for SPA (VITE_API_BASE). POST /upload-url and POST /download-url.
output "api_base_url" {
  description = "API Gateway invoke URL (no trailing slash). Use as VITE_API_BASE when building the SPA for deploy."
  value       = "https://${aws_apigatewayv2_api.main.id}.execute-api.${var.region}.amazonaws.com"
}

# CloudFront: SPA URL and distribution ID (for cache invalidation after publish).
output "cloudfront_spa_url" {
  description = "CloudFront URL for the SPA (HTTPS). Use this as the app URL after deploy."
  value       = "https://${aws_cloudfront_distribution.spa.domain_name}"
}

output "cloudfront_distribution_id" {
  description = "CloudFront distribution ID. Used by make publish to invalidate cache after sync."
  value       = aws_cloudfront_distribution.spa.id
}
