# Lambda — two Node.js 20 functions, packaged from infra/lambda/* with the
# archive provider. The AWS SDK v3 is bundled in the Lambda Node.js 20
# runtime, so the zips contain only the handler source (see the package.json
# files in each lambda dir — `npm install` there is only for local testing).

data "archive_file" "analyze" {
  type        = "zip"
  source_dir  = "${path.module}/lambda/analyze"
  output_path = "${path.module}/.build/analyze.zip"
}

data "archive_file" "leaderboard" {
  type        = "zip"
  source_dir  = "${path.module}/lambda/leaderboard"
  output_path = "${path.module}/.build/leaderboard.zip"
}

resource "aws_cloudwatch_log_group" "analyze" {
  name              = "/aws/lambda/soulscore-analyze"
  retention_in_days = 14
}

resource "aws_cloudwatch_log_group" "leaderboard" {
  name              = "/aws/lambda/soulscore-leaderboard"
  retention_in_days = 14
}

resource "aws_lambda_function" "analyze" {
  function_name    = "soulscore-analyze"
  description      = "SoulScore analysis: Bedrock verdict/roast with deterministic template fallback"
  role             = aws_iam_role.analyze.arn
  runtime          = "nodejs20.x"
  handler          = "index.handler"
  filename         = data.archive_file.analyze.output_path
  source_code_hash = data.archive_file.analyze.output_base64sha256
  timeout          = 30
  memory_size      = 256

  environment {
    variables = {
      BEDROCK_MODEL_ID = var.bedrock_model_id
    }
  }
}

resource "aws_lambda_function" "leaderboard" {
  function_name    = "soulscore-leaderboard"
  description      = "SoulScore leaderboard: submit entry (JWT) and public top-50 by category"
  role             = aws_iam_role.leaderboard.arn
  runtime          = "nodejs20.x"
  handler          = "index.handler"
  filename         = data.archive_file.leaderboard.output_path
  source_code_hash = data.archive_file.leaderboard.output_base64sha256
  timeout          = 10
  memory_size      = 256

  environment {
    variables = {
      TABLE_NAME   = aws_dynamodb_table.leaderboard.name
      USER_SUB_GSI = "userSub-index"
    }
  }
}
