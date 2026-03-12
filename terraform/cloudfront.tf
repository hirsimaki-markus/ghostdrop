# ------------------------------------------------------------------------------
# CloudFront: AWS's CDN (content delivery network). Users hit a CloudFront URL
# (e.g. https://xxx.cloudfront.net); CloudFront fetches the SPA from the S3
# bucket and caches it at edge locations. We use Origin Access Control (OAC)
# so only CloudFront can read the S3 bucket — the bucket is not public. We also
# send 403/404 to index.html so fragment-based routing works, and attach
# security headers (CSP, X-Frame-Options, etc.). WAF (see waf.tf) can restrict
# by country. After "make publish", we invalidate the cache so the new build
# is visible.
# ------------------------------------------------------------------------------

resource "aws_cloudfront_origin_access_control" "spa" {
  name                              = "${var.project_name}-spa-oac"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

# Security headers per design_docs (CSP, X-Frame-Options, X-Content-Type-Options).
# CSP allows the SPA origin, API Gateway, and S3 (presigned POST). If something breaks (e.g. devtools), relax or report.
resource "aws_cloudfront_response_headers_policy" "security" {
  name = "${var.project_name}-spa-security-headers"

  security_headers_config {
    content_type_options {
      override = true
    }
    frame_options {
      frame_option = "DENY"
      override     = true
    }
    content_security_policy {
      # Region-specific hosts so CSP has one wildcard per host. Include path-style S3 endpoint (s3.region.amazonaws.com) for presigned POST.
      content_security_policy = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' https://*.execute-api.${var.region}.amazonaws.com https://s3.${var.region}.amazonaws.com https://*.s3.${var.region}.amazonaws.com https://*.s3.amazonaws.com; frame-ancestors 'none'; base-uri 'self'"
      override               = true
    }
  }
}

resource "aws_cloudfront_distribution" "spa" {
  enabled             = true
  is_ipv6_enabled     = true
  default_root_object = "index.html"
  comment             = "${var.project_name} SPA"
  price_class         = "PriceClass_100"
  web_acl_id          = aws_wafv2_web_acl.nordic_whitelist.arn

  origin {
    domain_name              = aws_s3_bucket.spa.bucket_regional_domain_name
    origin_id                = "s3-spa"
    origin_access_control_id = aws_cloudfront_origin_access_control.spa.id
  }

  default_cache_behavior {
    allowed_methods        = ["GET", "HEAD", "OPTIONS"]
    cached_methods         = ["GET", "HEAD"]
    target_origin_id        = "s3-spa"
    compress               = true
    viewer_protocol_policy = "redirect-to-https"
    response_headers_policy_id = aws_cloudfront_response_headers_policy.security.id

    forwarded_values {
      query_string = false
      cookies {
        forward = "none"
      }
    }
  }

  # SPA routing: 403/404 → 200 with index.html so fragment routes work.
  custom_error_response {
    error_code            = 403
    response_code         = 200
    response_page_path    = "/index.html"
    error_caching_min_ttl = 0
  }
  custom_error_response {
    error_code            = 404
    response_code         = 200
    response_page_path    = "/index.html"
    error_caching_min_ttl = 0
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  viewer_certificate {
    cloudfront_default_certificate = true
  }

  tags = {
    Project = var.project_name
  }
}

# Allow CloudFront (OAC) to read SPA bucket objects. No public access; only this distribution.
resource "aws_s3_bucket_policy" "spa" {
  bucket = aws_s3_bucket.spa.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid       = "AllowCloudFrontServicePrincipalReadOnly"
        Effect    = "Allow"
        Principal = { Service = "cloudfront.amazonaws.com" }
        Action    = "s3:GetObject"
        Resource  = "${aws_s3_bucket.spa.arn}/*"
        Condition = {
          StringEquals = {
            "AWS:SourceArn" = aws_cloudfront_distribution.spa.arn
          }
        }
      }
    ]
  })
}
