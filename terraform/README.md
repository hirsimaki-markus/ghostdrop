# Terraform — shared constants (step 0)

Single source of truth for constants used by the SPA (and later by Lambdas). No AWS resources in this step.

## Build and dev (from repo root)

Use the Makefile so constants always come from Terraform:

```bash
make terraform-init   # once
make build           # builds SPA with Terraform constants (runs terraform apply if needed)
make dev             # runs SPA dev server with same constants
```

`make build` and `make dev` both inject `VITE_*` from `terraform output`; the SPA reads them in `src/constants.ts`.

## Later: Lambdas

When adding Lambda functions, pass the same variables via Terraform, e.g.:

```hcl
environment {
  variables = {
    MAX_FILE_BYTES = tostring(var.max_file_bytes)
    # ...
  }
}
```
