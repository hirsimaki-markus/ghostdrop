# ------------------------------------------------------------------------------
# AWS and Terraform setup. Run from repo root via "make publish" or "make unpublish";
# the Makefile passes TF_VAR_region and TF_VAR_* for constants.
#
# Credentials: use AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_REGION in the
# environment (never commit them). Terraform uses these to create and manage
# resources in your AWS account.
# ------------------------------------------------------------------------------

terraform {
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
    archive = {
      source  = "hashicorp/archive"
      version = "~> 2.0"
    }
  }
}

provider "aws" {
  region = var.region
}

# WAF for CloudFront must be created in us-east-1.
provider "aws" {
  alias  = "us_east_1"
  region = "us-east-1"
}

data "aws_caller_identity" "current" {}
