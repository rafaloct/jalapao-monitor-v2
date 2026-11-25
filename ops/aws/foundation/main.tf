provider "aws" {
  region = "sa-east-1"
  profile = "jalapao-aws"
}

resource "aws_s3_bucket" "jalapao_clpi_worm" {
  bucket = "jalapao-clpi-worm-sa-east-1-${var.aws_account_id}"
  acl    = "private"
  server_side_encryption_configuration {
    rule {
      apply_server_side_encryption_by_default {
        sse_algorithm = "aws:kms"
        kms_master_key_id = "alias/jalapao-clpi-community-vault"
      }
    }
  }
  object_lock_configuration {
    object_lock_enabled = "Enabled"
  }
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_s3_bucket" "jalapao_normative_watch" {
  bucket = "jalapao-normative-watch-sa-east-1-${var.aws_account_id}"
  acl    = "private"
  versioning {
    enabled = true
  }
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_lambda_function" "monitor_delta" {
  function_name = "monitor_delta"
  handler      = "monitor_delta.handler"
  runtime      = "python3.12"
  role         = "arn:aws:iam::${var.aws_account_id}:role/jalapao-lambda-exec"
  source_code_hash = filebase64sha256("../lambda/monitor_delta.py")
  filename     = "../lambda/monitor_delta.zip"
}

resource "aws_cloudwatch_event_rule" "weekly_schedule" {
  name         = "weekly-schedule"
  schedule_expression = "cron(0 9 * *? *)"
  description  = "Runs monitor_delta Lambda weekly"
}

resource "aws_sns_topic" "alerts" {
  name = "jalapao-normative-alerts"
}

resource "aws_lambda_permission" "allow_eventbridge" {
  statement_id  = "AllowExecutionFromEventBridge"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.monitor_delta.function_name
  principal     = "events.amazonaws.com"
  source_arn    = aws_cloudwatch_event_rule.weekly_schedule.arn
}

resource "aws_budgets_budget" "budget_50" {
  budget_type = "COST"
  time_unit = "MONTHLY"
}

resource "aws_budgets_budget" "budget_80" {
  budget_type = "COST"
  time_unit = "MONTHLY"
}

resource "aws_budgets_budget" "budget_100" {
  budget_type = "COST"
  time_unit = "MONTHLY"
}

resource "aws_kms_key" "jalapao_clpi_community_vault" {
  description = "KMS key for jalapao-clpi-community-vault"
  key_usage = "ENCRYPT_DECRYPT"
  customer_master_key_spec = "SYMMETRIC_DEFAULT"
  deletion_window_in_days = 30
  enable_key_rotation = true
}