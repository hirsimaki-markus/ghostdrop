# ------------------------------------------------------------------------------
# Lambda: serverless functions that run only when invoked (e.g. when the SPA
# calls our API). No servers to manage. Each function gets an IAM role with
# minimal permissions (only what it needs: e.g. upload-signer can create
# presigned POSTs for the uploads bucket; download-signer can create presigned
# GETs). We zip the Python code and deploy it; Terraform creates the function
# and the log group so "make unpublish" removes logs too.
# ------------------------------------------------------------------------------

data "archive_file" "upload_signer" {
  type        = "zip"
  source_dir  = "${path.module}/lambdas/upload_signer"
  output_path = "${path.module}/build/upload_signer.zip"
}

data "archive_file" "download_signer" {
  type        = "zip"
  source_dir  = "${path.module}/lambdas/download_signer"
  output_path = "${path.module}/build/download_signer.zip"
}

# --- IAM: execution role and policies ---

resource "aws_iam_role" "upload_signer" {
  name = "${var.project_name}-upload-signer"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRole"
      Effect = "Allow"
      Principal = {
        Service = "lambda.amazonaws.com"
      }
    }]
  })
}

resource "aws_iam_role_policy" "upload_signer" {
  name = "s3-sign"
  role = aws_iam_role.upload_signer.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = ["logs:CreateLogGroup", "logs:CreateLogStream", "logs:PutLogEvents"]
        Resource = "arn:aws:logs:${var.region}:${data.aws_caller_identity.current.account_id}:*"
      },
      {
        Effect   = "Allow"
        Action   = "s3:PutObject"
        Resource = "${aws_s3_bucket.uploads.arn}/uploads/*"
      }
    ]
  })
}

resource "aws_iam_role" "download_signer" {
  name = "${var.project_name}-download-signer"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRole"
      Effect = "Allow"
      Principal = {
        Service = "lambda.amazonaws.com"
      }
    }]
  })
}

resource "aws_iam_role_policy" "download_signer" {
  name = "s3-sign"
  role = aws_iam_role.download_signer.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = ["logs:CreateLogGroup", "logs:CreateLogStream", "logs:PutLogEvents"]
        Resource = "arn:aws:logs:${var.region}:${data.aws_caller_identity.current.account_id}:*"
      },
      {
        Effect   = "Allow"
        Action   = "s3:GetObject"
        Resource = "${aws_s3_bucket.uploads.arn}/uploads/*"
      }
    ]
  })
}

# --- CloudWatch log groups (so unpublish removes them; Lambda uses these if they exist) ---

resource "aws_cloudwatch_log_group" "upload_signer" {
  name              = "/aws/lambda/${var.project_name}-upload-signer"
  retention_in_days  = 1
}

resource "aws_cloudwatch_log_group" "download_signer" {
  name              = "/aws/lambda/${var.project_name}-download-signer"
  retention_in_days  = 1
}

# --- Lambda functions ---

resource "aws_lambda_function" "upload_signer" {
  function_name = "${var.project_name}-upload-signer"
  role          = aws_iam_role.upload_signer.arn
  handler       = "handler.lambda_handler"
  runtime       = "python3.12"
  filename      = data.archive_file.upload_signer.output_path
  source_code_hash = data.archive_file.upload_signer.output_base64sha256

  environment {
    variables = {
      BUCKET_NAME        = aws_s3_bucket.uploads.id
      MAX_FILE_BYTES    = tostring(var.max_file_bytes)
      URL_EXPIRY_SECONDS = tostring(var.signed_url_expiry_seconds)
    }
  }

  depends_on = [aws_cloudwatch_log_group.upload_signer]
}

resource "aws_lambda_function" "download_signer" {
  function_name = "${var.project_name}-download-signer"
  role          = aws_iam_role.download_signer.arn
  handler       = "handler.lambda_handler"
  runtime       = "python3.12"
  filename      = data.archive_file.download_signer.output_path
  source_code_hash = data.archive_file.download_signer.output_base64sha256

  environment {
    variables = {
      BUCKET_NAME         = aws_s3_bucket.uploads.id
      URL_EXPIRY_SECONDS  = tostring(var.signed_url_expiry_seconds)
    }
  }

  depends_on = [aws_cloudwatch_log_group.download_signer]
}
