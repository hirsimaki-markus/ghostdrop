# ------------------------------------------------------------------------------
# API Gateway: the HTTP API that the SPA calls for /upload-url and /download-url.
# It does not handle the file itself; it forwards the request to a Lambda, which
# returns a presigned S3 URL. The browser then talks to S3 directly. So the API
# is a thin "signing" layer. CORS is restricted to our CloudFront origin so only
# our SPA (when loaded from CloudFront) can call it. Rate limits throttle abuse.
# ------------------------------------------------------------------------------

resource "aws_apigatewayv2_api" "main" {
  name          = var.project_name
  protocol_type = "HTTP"

  cors_configuration {
    allow_origins = ["https://${aws_cloudfront_distribution.spa.domain_name}"]
    allow_methods = ["POST", "OPTIONS"]
    allow_headers = ["content-type"]
  }
}

resource "aws_apigatewayv2_stage" "default" {
  api_id      = aws_apigatewayv2_api.main.id
  name        = "$default"
  auto_deploy = true

  # Throttle so the demo isn’t abused. Counts: 1 request = one call to POST /upload-url or POST /download-url.
  default_route_settings {
    throttling_rate_limit  = 5   # sustained requests per second
    throttling_burst_limit = 10  # short burst allowed
  }
}

# --- Upload URL ---

resource "aws_apigatewayv2_integration" "upload_signer" {
  api_id           = aws_apigatewayv2_api.main.id
  integration_type = "AWS_PROXY"
  integration_uri  = aws_lambda_function.upload_signer.invoke_arn
  integration_method = "POST"
  payload_format_version = "2.0"
}

resource "aws_apigatewayv2_route" "upload_url" {
  api_id    = aws_apigatewayv2_api.main.id
  route_key = "POST /upload-url"
  target    = "integrations/${aws_apigatewayv2_integration.upload_signer.id}"
}

resource "aws_lambda_permission" "upload_signer" {
  statement_id  = "AllowAPIGatewayInvoke"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.upload_signer.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.main.execution_arn}/*/*"
}

# --- Download URL ---

resource "aws_apigatewayv2_integration" "download_signer" {
  api_id           = aws_apigatewayv2_api.main.id
  integration_type = "AWS_PROXY"
  integration_uri  = aws_lambda_function.download_signer.invoke_arn
  integration_method = "POST"
  payload_format_version = "2.0"
}

resource "aws_apigatewayv2_route" "download_url" {
  api_id    = aws_apigatewayv2_api.main.id
  route_key = "POST /download-url"
  target    = "integrations/${aws_apigatewayv2_integration.download_signer.id}"
}

resource "aws_lambda_permission" "download_signer" {
  statement_id  = "AllowAPIGatewayInvoke"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.download_signer.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.main.execution_arn}/*/*"
}
