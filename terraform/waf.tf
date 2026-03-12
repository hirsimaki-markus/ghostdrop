# ------------------------------------------------------------------------------
# WAF (Web Application Firewall): optional geo restriction. This Web ACL
# allows requests only from Nordic countries (FI, SE, NO, DK, IS); others
# get 403. It is attached to the CloudFront distribution, so it applies to
# users loading the SPA. The API and S3 are not behind this WAF. WAF for
# CloudFront must be created in us-east-1 (global scope).
# ------------------------------------------------------------------------------

resource "aws_wafv2_web_acl" "nordic_whitelist" {
  provider    = aws.us_east_1
  name        = "${var.project_name}-nordic-whitelist"
  description = "Allow Nordic countries only: FI, SE, NO, DK, IS"
  scope       = "CLOUDFRONT"

  default_action {
    block {}
  }

  rule {
    name     = "allow-nordics"
    priority = 1

    action {
      allow {}
    }

    statement {
      geo_match_statement {
        country_codes = ["FI", "SE", "NO", "DK", "IS"]
      }
    }

    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "${var.project_name}-allow-nordics"
      sampled_requests_enabled   = true
    }
  }

  visibility_config {
    cloudwatch_metrics_enabled = true
    metric_name                = "${var.project_name}-nordic-whitelist"
    sampled_requests_enabled   = true
  }
}
