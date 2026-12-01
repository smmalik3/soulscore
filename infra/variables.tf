variable "aws_region" {
  description = "AWS region for all SoulScore resources."
  type        = string
  default     = "us-east-1"
}

variable "cognito_domain_prefix" {
  description = "Prefix for the Cognito hosted-UI domain (<prefix>.auth.<region>.amazoncognito.com). Must be globally unique — if terraform apply fails here, pick another."
  type        = string
  default     = "soulscore-app"
}

variable "callback_urls" {
  description = "OAuth callback URLs for the Cognito User Pool Client. Add the real Amplify URL after the first Amplify deploy, then re-apply."
  type        = list(string)
  default = [
    "http://localhost:5173/",
    "https://main.REPLACE_WITH_AMPLIFY_ID.amplifyapp.com/",
  ]
}

variable "logout_urls" {
  description = "OAuth logout (sign-out redirect) URLs for the Cognito User Pool Client."
  type        = list(string)
  default = [
    "http://localhost:5173/",
    "https://main.REPLACE_WITH_AMPLIFY_ID.amplifyapp.com/",
  ]
}

variable "amplify_origin" {
  description = "Origin of the deployed Amplify frontend (e.g. https://main.d1234567890.amplifyapp.com). Used for API Gateway CORS and the S3 cards bucket CORS. Leave empty until the Amplify app exists, then set it and re-apply."
  type        = string
  default     = ""
}

variable "bedrock_model_id" {
  description = "Bedrock foundation model id used by the /analyze Lambda (Converse API)."
  type        = string
  default     = "anthropic.claude-3-haiku-20240307-v1:0"
}

variable "cards_bucket_name_prefix" {
  description = "Prefix for the S3 report-card bucket name; a random suffix is appended so the name is globally unique."
  type        = string
  default     = "soulscore-cards"
}
