# S3 — bucket for shared report-card PNG uploads.
#
# v1: provisioned only. The frontend does NOT upload to it yet — the
# presigned-URL Lambda that hands out PUT URLs is a v2 step (see README).
# Until then the bucket is private, nothing can be written to it except
# from the AWS account, and objects expire after 90 days.

resource "random_id" "cards_suffix" {
  byte_length = 4
}

resource "aws_s3_bucket" "cards" {
  bucket = "${var.cards_bucket_name_prefix}-${random_id.cards_suffix.hex}"
}

resource "aws_s3_bucket_public_access_block" "cards" {
  bucket = aws_s3_bucket.cards.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_versioning" "cards" {
  bucket = aws_s3_bucket.cards.id

  versioning_configuration {
    status = "Suspended"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "cards" {
  bucket = aws_s3_bucket.cards.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "cards" {
  bucket = aws_s3_bucket.cards.id

  rule {
    id     = "expire-report-cards"
    status = "Enabled"

    # Empty filter = rule applies to the whole bucket.
    filter {}

    expiration {
      days = 90
    }

    abort_incomplete_multipart_upload {
      days_after_initiation = 7
    }
  }
}

resource "aws_s3_bucket_cors_configuration" "cards" {
  bucket = aws_s3_bucket.cards.id

  cors_rule {
    allowed_headers = ["*"]
    allowed_methods = ["PUT"]
    allowed_origins = local.cors_origins
    max_age_seconds = 3000
  }
}
