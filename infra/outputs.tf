output "api_url" {
  description = "Base URL of the API Gateway HTTP API (no trailing slash). Set as VITE_API_URL in Amplify and in the frontend .env."
  value       = aws_apigatewayv2_api.main.api_endpoint
}

output "user_pool_id" {
  description = "Cognito User Pool id. Set as VITE_COGNITO_USER_POOL_ID."
  value       = aws_cognito_user_pool.main.id
}

output "user_pool_client_id" {
  description = "Cognito User Pool Client id. Set as VITE_COGNITO_CLIENT_ID."
  value       = aws_cognito_user_pool_client.web.id
}

output "cognito_domain" {
  description = "Cognito hosted-UI domain (bare host, no scheme — the frontend prepends https://). Set as VITE_COGNITO_DOMAIN."
  value       = "${aws_cognito_user_pool_domain.main.domain}.auth.${var.aws_region}.amazoncognito.com"
}

output "leaderboard_table_name" {
  description = "DynamoDB leaderboard table name."
  value       = aws_dynamodb_table.leaderboard.name
}

output "cards_bucket_name" {
  description = "S3 bucket for shared report-card PNG uploads."
  value       = aws_s3_bucket.cards.id
}
