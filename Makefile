# Ghostdrop — build and dev (repo root)
# Backend choice (local vs remote) is determined by which target you run; env flows from here.
# AWS: set AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, and AWS_REGION only when running
# terraform-apply, publish, or unpublish. local needs no AWS.

# Shared constants (single source of truth; passed to Terraform via TF_VAR_* and to SPA via VITE_*).
MAX_FILE_BYTES       := 104857600
MIN_LOADING_DELAY_MS := 500
EXPIRY_HOURS         := 24

.PHONY: help install terraform-init terraform-apply local publish unpublish check-aws-env check-aws-cli

# Fail if AWS credentials and region are not set (for targets that need them).
check-aws-env:
	@[ -n "$$AWS_ACCESS_KEY_ID" ] && [ -n "$$AWS_SECRET_ACCESS_KEY" ] && [ -n "$$AWS_REGION" ] || \
		( echo "Error: Set AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, and AWS_REGION in the environment."; exit 1 )

# Fail if AWS CLI is not installed (needed for s3 sync and cloudfront invalidation).
check-aws-cli:
	@command -v aws >/dev/null 2>&1 || ( echo "Error: AWS CLI not found. Install it (e.g. pip install awscli or snap install aws-cli --classic) and ensure 'aws' is on your PATH."; exit 1 )

# Default: show help
help:
	@echo ""
	@echo "  ┌─ Prerequisites ──────────────────────────────────────────────┐"
	@echo "  │ make install         Install app dependencies (for local)    │"
	@echo "  │ make terraform-init  Initialize Terraform (for publish only) │"
	@echo "  └──────────────────────────────────────────────────────────────┘"
	@echo ""
	@echo "  ┌─ Local (No backend; use browser storage) ────────────────────┐"
	@echo "  │ make local     Run web app in dev mode (hot reload)          │"
	@echo "  └──────────────────────────────────────────────────────────────┘"
	@echo ""
	@echo "  ┌─ Remote deploy (Backend: API + S3 + CloudFront + WAF*) ──────┐"
	@echo "  │ make publish    Build SPA with API base, deploy              │"
	@echo "  │ make unpublish  Destroy deployed infra                       │"
	@echo "  │                                                              │"
	@echo "  │ *WAF: Nordic whitelist (FI, SE, NO, DK, IS) on CloudFront    │"
	@echo "  └──────────────────────────────────────────────────────────────┘"
	@echo ""

# --- Prerequisites ---

install:
	cd app && npm install

terraform-init:
	terraform -chdir=terraform init

# Create or update AWS resources. Requires AWS credentials. Run once (or when Terraform changes).
terraform-apply: check-aws-env
	TF_VAR_region=$$AWS_REGION \
	TF_VAR_max_file_bytes=$(MAX_FILE_BYTES) \
	TF_VAR_min_loading_delay_ms=$(MIN_LOADING_DELAY_MS) \
	TF_VAR_expiry_hours=$(EXPIRY_HOURS) \
	terraform -chdir=terraform apply -auto-approve

# --- Local (no VITE_API_BASE → local storage adapter) ---

local:
	@cd app && \
		VITE_MAX_FILE_BYTES=$(MAX_FILE_BYTES) \
		VITE_MIN_LOADING_DELAY_MS=$(MIN_LOADING_DELAY_MS) \
		VITE_EXPIRY_HOURS=$(EXPIRY_HOURS) \
		npm run dev

# --- Remote deploy: build SPA with API base, upload to SPA bucket ---

publish: check-aws-env check-aws-cli terraform-apply
	@cd app && \
		VITE_API_BASE=$$(terraform -chdir=../terraform output -raw api_base_url) \
		VITE_MAX_FILE_BYTES=$(MAX_FILE_BYTES) \
		VITE_MIN_LOADING_DELAY_MS=$(MIN_LOADING_DELAY_MS) \
		VITE_EXPIRY_HOURS=$(EXPIRY_HOURS) \
		npm run build
	aws s3 sync app/dist/ s3://$$(terraform -chdir=terraform output -raw spa_bucket_name)/ --delete
	aws cloudfront create-invalidation --distribution-id $$(terraform -chdir=terraform output -raw cloudfront_distribution_id) --paths "/*"
	@echo "Deployed. SPA: $$(terraform -chdir=terraform output -raw cloudfront_spa_url)"

unpublish: check-aws-env
	TF_VAR_region=$$AWS_REGION \
	TF_VAR_max_file_bytes=$(MAX_FILE_BYTES) \
	TF_VAR_min_loading_delay_ms=$(MIN_LOADING_DELAY_MS) \
	TF_VAR_expiry_hours=$(EXPIRY_HOURS) \
	terraform -chdir=terraform destroy -auto-approve
