# DynamoDB — leaderboard entries.
#
#   PK  category    (S)  one of the 9 leaderboard categories
#   SK  handle      (S)  display handle, unique per category
#   score (N), scores (M of N), userSub (S), verified (BOOL), submittedAt (S)
#
# One entry per user per category set: on resubmit the Lambda deletes the
# user's previous entries (found via the userSub GSI, so it works even if
# the user changed their handle) and writes 9 fresh items.
#
# GET /leaderboard sorts in the Lambda (query the category partition, sort
# by score desc, take top 50). Fine for MVP scale; if a category grows past
# a few thousand entries, add a score-ordered GSI instead.

resource "aws_dynamodb_table" "leaderboard" {
  name         = "soulscore-leaderboard"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "category"
  range_key    = "handle"

  attribute {
    name = "category"
    type = "S"
  }

  attribute {
    name = "handle"
    type = "S"
  }

  attribute {
    name = "userSub"
    type = "S"
  }

  global_secondary_index {
    name            = "userSub-index"
    hash_key        = "userSub"
    projection_type = "ALL"
  }
}
