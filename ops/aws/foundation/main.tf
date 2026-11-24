provider "aws" {
  region = "sa-east-1"
  profile = "jalapao-aws"
}

resource "aws_s3_bucket" "jalapao_clpi_worm" {
  bucket = "jalapao-clpi-worm-sa-east-1-${var.aws_account_id}"
  acl    = "private"
  versioning {
    enabled = true
  }
  server_side_encryption_configuration {
    rule {
      apply_server_side_encryption_by_default {
        sse_algorithm = "aws:kms"
        kms_master_key_id = "alias/jalapao-clpi-community-vault"
      }
    }
  }
  object_lock_configuration {
    object_lock_enabled = true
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

resource "aws_eventbridge_rule" "weekly_schedule" {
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
  source_arn    = aws_eventbridge_rule.weekly_schedule.arn
}

resource "aws_budgets_budget" "budget_50" {
  name        = "budget-50"
  budget_type = "COST"
  cost_filter {
    TagValue = ["project=jalapao-monitor"]
  }
  cost_types {
    include_credit = false
    include_discount = false
    include_other_subscription = false
    include_recurring = false
    include_refund = false
    include_subscription = false
    include_support = false
    include_tax = false
    include_upfront = false
    use_blended = false
  }
  budget_limit {
    amount   = 16
    unit     = "USD"
  }
  notification {
    notification_type = "ACTUAL"
    comparison_operator = "GREATER_THAN"
    threshold          = 50
    threshold_type     = "PERCENTAGE"
    notification {
      notification_type = "ACTUAL"
      comparison_operator = "GREATER_THAN"
      threshold          = 50
      threshold_type     = "PERCENTAGE"
      topic_arns = [aws_sns_topic.alerts.arn]
    }
  }
}

resource "aws_budgets_budget" "budget_80" {
  name        = "budget-80"
  budget_type = "COST"
  cost_filter {
    TagValue = ["project=jalapao-monitor"]
  }
  cost_types {
    include_credit = false
    include_discount = false
    include_other_subscription = false
    include_recurring = false
    include_refund = false
    include_subscription = false
    include_support = false
    include_tax = false
    include_upfront = false
    use_blended = false
  }
  budget_limit {
    amount   = 26
    unit     = "USD"
  }
  notification {
    notification_type = "ACTUAL"
    comparison_operator = "GREATER_THAN"
    threshold          = 80
    threshold_type     = "PERCENTAGE"
    topic_arns = [aws_sns_topic.alerts.arn]
  }
}

resource "aws_budgets_budget" "budget_100" {
  name        = "budget-100"
  budget_type = "COST"
  cost_filter {
    TagValue = ["project=jalapao-monitor"]
  }
  cost_types {
    include_credit = false
    include_discount = false
    include_other_subscription = false
    include_recurring = false
    include_refund = false
    include_subscription = false
    include_support = false
    include_tax = false
    include_upfront = false
    use_blended = false
  }
  budget_limit {
    amount   = 32
    unit     = "USD"
  }
  notification {
    notification_type = "ACTUAL"
    comparison_operator = "GREATER_THAN"
    threshold          = 100
    threshold_type     = "PERCENTAGE"
    topic_arns = [aws_sns_topic.alerts.arn]
  }
}