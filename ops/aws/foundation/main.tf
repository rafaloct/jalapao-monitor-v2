resource "aws_kms_key" "jalapao_clpi_community_vault" {
  description = "KMS key for Jalapao CLPI Community Vault"
  policy = jsonencode({
    Version = "2012-10-17",
    Statement = [{
      Effect = "Allow",
      Principal = "*",
      Action = "kms:*",
      Resource = "*",
    }],
    tags = {
      project = "jalapao-monitor",
      managed_by = "iac"
    }
  })
}

resource "aws_s3_bucket" "jalapao_clpi_worm_sa_east_1" {
  bucket = "jalapao-clpi-worm-sa-east-1-${var.aws_account_id}"
  region = "sa-east-1"
  acl = "private"
  versioning {
    enabled = true
  }
  server_side_encryption_configuration {
    rule {
      apply_server_side_encryption_by_default {
        sse_algorithm = "aws:kms"
        kms_master_key_id = aws_kms_key.jalapao_clpi_community_vault.arn
      }
    }
  }
  object_lock_enabled = true
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_s3_bucket" "jalapao_normative_watch_sa_east_1" {
  bucket = "jalapao-normative-watch-sa-east-1-${var.aws_account_id}"
  region = "sa-east-1"
  acl = "private"
  versioning {
    enabled = true
  }
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_iam_role" "jalapao_lambda_exec" {
  name = "jalapao_lambda_exec"
  assume_role_policy = jsonencode({
    Version = "2012-10-17",
    Statement = [{
      Effect = "Allow",
      Principal = {
        Service = "lambda.amazonaws.com"
      },
      Action = "sts:AssumeRole"
    }]
  })
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_lambda_function" "monitor_delta" {
  function_name = "monitor_delta"
  role = aws_iam_role.jalapao_lambda_exec.arn
  handler = "monitor_delta.handler"
  runtime = "python3.12"
  source_code_hash = filebase64sha256("${path.module}/../lambda/monitor_delta.py")
  environment {
    variables = {
      BUCKET_NAME = aws_s3_bucket.jalapao_normative_watch_sa_east_1.bucket
    }
  }
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_sns_topic" "monitor_delta_alerts" {
  name = "monitor_delta_alerts"
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_cloudwatch_event_rule" "monitor_delta_schedule" {
  name = "monitor_delta_schedule"
  schedule_expression = "cron(0 0? * * *)"
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_cloudwatch_event_target" "monitor_delta_target" {
  rule = aws_cloudwatch_event_rule.monitor_delta_schedule.name
  arn = aws_lambda_function.monitor_delta.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_lambda_permission" "monitor_delta_permission" {
  statement_id = "allow_cloudwatch_events"
  action = "lambda:InvokeFunction"
  function_name = aws_lambda_function.monitor_delta.function_name
  principal = "events.amazonaws.com"
  source_arn = aws_cloudwatch_event_rule.monitor_delta_schedule.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_budgets_budget" "jalapao_monitor_budget" {
  name = "jalapao_monitor_budget"
  budget_type = "COST"
  time_unit = "MONTHLY"
  cost_types {
    include_credit = true
    include_discount = true
    include_other_subscription = true
    include_refund = true
    include_subscription = true
    include_support = true
    include_tax = true
    include_upfront = true
  }
  limit_amount = "100"
  limit_unit = "USD"
  notification {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 50
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notification {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 80
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notification {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 100
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

output "aws_account_id" {
  value = var.aws_account_id
}

output "jalapao_clpi_community_vault_arn" {
  value = aws_kms_key.jalapao_clpi_community_vault.arn
}

output "jalapao_clpi_worm_sa_east_1_bucket" {
  value = aws_s3_bucket.jalapao_clpi_worm_sa_east_1.bucket
}

output "jalapao_normative_watch_sa_east_1_bucket" {
  value = aws_s3_bucket.jalapao_normative_watch_sa_east_1.bucket
}

output "monitor_delta_function_arn" {
  value = aws_lambda_function.monitor_delta.arn
}

output "monitor_delta_alerts_topic_arn" {
  value = aws_sns_topic.monitor_delta_alerts.arn
}

output "monitor_delta_schedule_arn" {
  value = aws_cloudwatch_event_rule.monitor_delta_schedule.arn
}

output "monitor_delta_permission_id" {
  value = aws_lambda_permission.monitor_delta_permission.id
}

output "jalapao_monitor_budget_id" {
  value = aws_budgets_budget.jalapao_monitor_budget.id
}