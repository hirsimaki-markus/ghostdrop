# ------------------------------------------------------------------------------
# Input variables. The Makefile is the single source of truth for SPA-related
# constants (max_file_bytes, min_loading_delay_ms, expiry_hours); it passes
# them as TF_VAR_* when running terraform apply/destroy. Region and project
# name have defaults; signed_url_expiry_seconds is Lambda-only (how long
# presigned URLs stay valid).
# ------------------------------------------------------------------------------

variable "region" {
  description = "AWS region (e.g. eu-north-1). Set via TF_VAR_region or use default."
  type        = string
  default     = "eu-north-1"
}

variable "project_name" {
  description = "Project name used for resource naming (bucket names include account ID for uniqueness)."
  type        = string
  default     = "ghostdrop"
}

variable "max_file_bytes" {
  description = "Max upload size in bytes. Set from Makefile (TF_VAR_max_file_bytes)."
  type        = number
}

variable "min_loading_delay_ms" {
  description = "Minimum time (ms) each loading spinner/state is shown in the SPA. Set from Makefile (TF_VAR_min_loading_delay_ms)."
  type        = number
}

variable "expiry_hours" {
  description = "File expiry in hours. Set from Makefile (TF_VAR_expiry_hours)."
  type        = number
}

variable "signed_url_expiry_seconds" {
  description = "Expiration time in seconds for presigned upload/download URLs."
  type        = number
  default     = 300
}
