# SoulScore — serverless backend (API Gateway HTTP API + Lambda + Cognito +
# DynamoDB + S3). See README.md at the repo root for deploy instructions.

terraform {
  required_version = ">= 1.5"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
    archive = {
      source  = "hashicorp/archive"
      version = "~> 2.0"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.0"
    }
  }
}

provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      app = "soulscore"
    }
  }
}

# CORS origins for the API and the S3 cards bucket: the Amplify frontend
# origin (once known) plus local dev. Empty amplify_origin = localhost only.
locals {
  cors_origins = compact([
    var.amplify_origin,
    "http://localhost:5173",
  ])
}
