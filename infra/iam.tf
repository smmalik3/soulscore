# IAM — one least-privilege role per Lambda, plus CloudWatch Logs.

# --- /analyze: Bedrock InvokeModel on the configured model only -----------
resource "aws_iam_role" "analyze" {
  name = "soulscore-analyze-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "lambda.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })
}

resource "aws_iam_role_policy_attachment" "analyze_logs" {
  role       = aws_iam_role.analyze.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

resource "aws_iam_policy" "analyze_bedrock" {
  name = "soulscore-analyze-bedrock"

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = "bedrock:InvokeModel"
      Resource = "arn:aws:bedrock:${var.aws_region}::foundation-model/${var.bedrock_model_id}"
    }]
  })
}

resource "aws_iam_role_policy_attachment" "analyze_bedrock" {
  role       = aws_iam_role.analyze.name
  policy_arn = aws_iam_policy.analyze_bedrock.arn
}

# --- /leaderboard: DynamoDB on the leaderboard table (+ its GSI) ----------
resource "aws_iam_role" "leaderboard" {
  name = "soulscore-leaderboard-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "lambda.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })
}

resource "aws_iam_role_policy_attachment" "leaderboard_logs" {
  role       = aws_iam_role.leaderboard.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

resource "aws_iam_policy" "leaderboard_dynamodb" {
  name = "soulscore-leaderboard-dynamodb"

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect = "Allow"
      Action = [
        "dynamodb:GetItem",
        "dynamodb:PutItem",
        "dynamodb:DeleteItem",
        "dynamodb:Query",
        "dynamodb:BatchWriteItem",
      ]
      Resource = [
        aws_dynamodb_table.leaderboard.arn,
        "${aws_dynamodb_table.leaderboard.arn}/index/*",
      ]
    }]
  })
}

resource "aws_iam_role_policy_attachment" "leaderboard_dynamodb" {
  role       = aws_iam_role.leaderboard.name
  policy_arn = aws_iam_policy.leaderboard_dynamodb.arn
}
