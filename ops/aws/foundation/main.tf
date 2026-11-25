// 




















  





                                                                                        




  





                                                                                        




  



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
    Version = "2012-10-17"
    Statement = [{
      Effect = "Allow"
      Principal = "*"
      Action = "kms:*"
      Resource = "*",
    }]
  }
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
  object_lock_configuration {
    rule {
      default_retention {
        mode = "GOVERNANCE"
        days = 365
      }
    }
  }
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

resource "aws_lambda_function" "monitor_delta" {
  function_name = "monitor_delta"
  role = aws_iam_role.jalapao_lambda_exec.arn
  handler = "monitor_delta.handler"
  runtime = "python3.12"
  source_code_hash = filebase64sha256("${path.module}/monitor_delta.py")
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

resource "aws_cloudwatch_events_rule" "monitor_delta_schedule" {
  name = "monitor_delta_schedule"
  schedule_expression = "cron(0 0? * * *)"
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_cloudwatch_events_target" "monitor_delta_target" {
  rule = aws_cloudwatch_events_rule.monitor_delta_schedule.name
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
  source_arn = aws_cloudwatch_events_rule.monitor_delta_schedule.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_budgets_budget" "jalapao_monitor_budget" {
  name = "jalapao_monitor_budget"
  budget_type = "COST"
  cost_filters = {}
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
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 50
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 80
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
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
  value = aws_cloudwatch_events_rule.monitor_delta_schedule.arn
}

output "monitor_delta_permission_id" {
  value = aws_lambda_permission.monitor_delta_permission.id
}

output "jalapao_monitor_budget_id" {
  value = aws_budgets_budget.jalapao_monitor_budget.id
}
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
  object_lock_configuration {
    rule {
      default_retention {
        mode = "GOVERNANCE"
        days = 365
      }
    }
  }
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

resource "aws_lambda_function" "monitor_delta" {
  function_name = "monitor_delta"
  role = aws_iam_role.jalapao_lambda_exec.arn
  handler = "monitor_delta.handler"
  runtime = "python3.12"
  source_code_hash = filebase64sha256("${path.module}/monitor_delta.py")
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

resource "aws_cloudwatch_events_rule" "monitor_delta_schedule" {
  name = "monitor_delta_schedule"
  schedule_expression = "cron(0 0? * * *)"
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_cloudwatch_events_target" "monitor_delta_target" {
  rule = aws_cloudwatch_events_rule.monitor_delta_schedule.name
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
  source_arn = aws_cloudwatch_events_rule.monitor_delta_schedule.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_budgets_budget" "jalapao_monitor_budget" {
  name = "jalapao_monitor_budget"
  budget_type = "COST"
  cost_filters = {}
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
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 50
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 80
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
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
  value = aws_cloudwatch_events_rule.monitor_delta_schedule.arn
}

output "monitor_delta_permission_id" {
  value = aws_lambda_permission.monitor_delta_permission.id
}

output "jalapao_monitor_budget_id" {
  value = aws_budgets_budget.jalapao_monitor_budget.id
}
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
  object_lock_configuration {
    rule {
      default_retention {
        mode = "GOVERNANCE"
        days = 365
      }
    }
  }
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

resource "aws_lambda_function" "monitor_delta" {
  function_name = "monitor_delta"
  role = aws_iam_role.jalapao_lambda_exec.arn
  handler = "monitor_delta.handler"
  runtime = "python3.12"
  source_code_hash = filebase64sha256("${path.module}/monitor_delta.py")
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

resource "aws_cloudwatch_events_rule" "monitor_delta_schedule" {
  name = "monitor_delta_schedule"
  schedule_expression = "cron(0 0? * * *)"
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_cloudwatch_events_target" "monitor_delta_target" {
  rule = aws_cloudwatch_events_rule.monitor_delta_schedule.name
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
  source_arn = aws_cloudwatch_events_rule.monitor_delta_schedule.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_budgets_budget" "jalapao_monitor_budget" {
  name = "jalapao_monitor_budget"
  budget_type = "COST"
  cost_filters = {}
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
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 50
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 80
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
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
  value = aws_cloudwatch_events_rule.monitor_delta_schedule.arn
}

output "monitor_delta_permission_id" {
  value = aws_lambda_permission.monitor_delta_permission.id
}

output "jalapao_monitor_budget_id" {
  value = aws_budgets_budget.jalapao_monitor_budget.id
}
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
  object_lock_configuration {
    rule {
      default_retention {
        mode = "GOVERNANCE"
        days = 365
      }
    }
  }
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

resource "aws_lambda_function" "monitor_delta" {
  function_name = "monitor_delta"
  role = aws_iam_role.jalapao_lambda_exec.arn
  handler = "monitor_delta.handler"
  runtime = "python3.12"
  source_code_hash = filebase64sha256("${path.module}/monitor_delta.py")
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

resource "aws_cloudwatch_events_rule" "monitor_delta_schedule" {
  name = "monitor_delta_schedule"
  schedule_expression = "cron(0 0? * * *)"
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_cloudwatch_events_target" "monitor_delta_target" {
  rule = aws_cloudwatch_events_rule.monitor_delta_schedule.name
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
  source_arn = aws_cloudwatch_events_rule.monitor_delta_schedule.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_budgets_budget" "jalapao_monitor_budget" {
  name = "jalapao_monitor_budget"
  budget_type = "COST"
  cost_filters = {}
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
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 50
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 80
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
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
  value = aws_cloudwatch_events_rule.monitor_delta_schedule.arn
}

output "monitor_delta_permission_id" {
  value = aws_lambda_permission.monitor_delta_permission.id
}

output "jalapao_monitor_budget_id" {
  value = aws_budgets_budget.jalapao_monitor_budget.id
}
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
  object_lock_configuration {
    rule {
      default_retention {
        mode = "GOVERNANCE"
        days = 365
      }
    }
  }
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

resource "aws_lambda_function" "monitor_delta" {
  function_name = "monitor_delta"
  role = aws_iam_role.jalapao_lambda_exec.arn
  handler = "monitor_delta.handler"
  runtime = "python3.12"
  source_code_hash = filebase64sha256("${path.module}/monitor_delta.py")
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

resource "aws_cloudwatch_events_rule" "monitor_delta_schedule" {
  name = "monitor_delta_schedule"
  schedule_expression = "cron(0 0? * * *)"
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_cloudwatch_events_target" "monitor_delta_target" {
  rule = aws_cloudwatch_events_rule.monitor_delta_schedule.name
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
  source_arn = aws_cloudwatch_events_rule.monitor_delta_schedule.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_budgets_budget" "jalapao_monitor_budget" {
  name = "jalapao_monitor_budget"
  budget_type = "COST"
  cost_filters = {}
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
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 50
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 80
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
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
  value = aws_cloudwatch_events_rule.monitor_delta_schedule.arn
}

output "monitor_delta_permission_id" {
  value = aws_lambda_permission.monitor_delta_permission.id
}

output "jalapao_monitor_budget_id" {
  value = aws_budgets_budget.jalapao_monitor_budget.id
}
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
  object_lock_configuration {
    rule {
      default_retention {
        mode = "GOVERNANCE"
        days = 365
      }
    }
  }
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

resource "aws_lambda_function" "monitor_delta" {
  function_name = "monitor_delta"
  role = aws_iam_role.jalapao_lambda_exec.arn
  handler = "monitor_delta.handler"
  runtime = "python3.12"
  source_code_hash = filebase64sha256("${path.module}/monitor_delta.py")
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
  target_id = "monitor_delta"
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
  cost_filters = {}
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
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 50
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 80
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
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
  object_lock_configuration {
    object_lock_enabled = "Enabled"
  }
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

resource "aws_lambda_function" "monitor_delta" {
  function_name = "monitor_delta"
  role = aws_iam_role.jalapao_lambda_exec.arn
  handler = "monitor_delta.handler"
  runtime = "python3.12"
  source_code_hash = filebase64sha256("${path.module}/monitor_delta.py")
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
  target_id = "monitor_delta"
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
  cost_filters = {}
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
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 50
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 80
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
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
  object_lock_configuration {
    object_lock_enabled = "Enabled"
  }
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

resource "aws_lambda_function" "monitor_delta" {
  function_name = "monitor_delta"
  role = aws_iam_role.jalapao_lambda_exec.arn
  handler = "monitor_delta.handler"
  runtime = "python3.12"
  source_code_hash = filebase64sha256("${path.module}/monitor_delta.py")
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
  target_id = "monitor_delta"
  arn = aws_lambda_function.monitor_delta.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_lambda_permission" "monitor_delta_permission" {
  statement_id = "allow_cloudwatch_events_invoke_monitor_delta"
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
  cost_filters = {}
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
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 50
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 80
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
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
  object_lock_configuration {
    object_lock_enabled = "Enabled"
  }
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

resource "aws_lambda_function" "monitor_delta" {
  function_name = "monitor_delta"
  role = aws_iam_role.jalapao_lambda_exec.arn
  handler = "monitor_delta.handler"
  runtime = "python3.12"
  source_code_hash = filebase64sha256("${path.module}/monitor_delta.py")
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
  target_id = "monitor_delta"
  arn = aws_lambda_function.monitor_delta.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_lambda_permission" "monitor_delta_permission" {
  statement_id = "allow_cloudwatch_events_invoke_monitor_delta"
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
  cost_filters = {}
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
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 50
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 80
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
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
  object_lock_configuration {
    object_lock_enabled = "Enabled"
  }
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

resource "aws_lambda_function" "monitor_delta" {
  function_name = "monitor_delta"
  role = aws_iam_role.jalapao_lambda_exec.arn
  handler = "monitor_delta.handler"
  runtime = "python3.12"
  source_code_hash = filebase64sha256("${path.module}/monitor_delta.py")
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
  target_id = "monitor_delta"
  arn = aws_lambda_function.monitor_delta.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_lambda_permission" "monitor_delta_permission" {
  statement_id = "allow_cloudwatch_events_invoke_monitor_delta"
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
  cost_filters = {}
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
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 50
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 80
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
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
  object_lock_configuration {
    object_lock_enabled = "Enabled"
  }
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

resource "aws_lambda_function" "monitor_delta" {
  function_name = "monitor_delta"
  role = aws_iam_role.jalapao_lambda_exec.arn
  handler = "monitor_delta.handler"
  runtime = "python3.12"
  source_code_hash = filebase64sha256("${path.module}/monitor_delta.py")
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
  target_id = "monitor_delta"
  arn = aws_lambda_function.monitor_delta.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_lambda_permission" "monitor_delta_permission" {
  statement_id = "allow_cloudwatch_events_invoke_monitor_delta"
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
  cost_filters = {}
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
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 50
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 80
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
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
  object_lock_configuration {
    object_lock_enabled = "Enabled"
  }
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

resource "aws_lambda_function" "monitor_delta" {
  function_name = "monitor_delta"
  role = aws_iam_role.jalapao_lambda_exec.arn
  handler = "monitor_delta.handler"
  runtime = "python3.12"
  source_code_hash = filebase64sha256("${path.module}/monitor_delta.py")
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
  schedule_expression = "cron(0 0? * MON *)"
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_cloudwatch_event_target" "monitor_delta_target" {
  rule = aws_cloudwatch_event_rule.monitor_delta_schedule.name
  target_id = "monitor_delta"
  arn = aws_lambda_function.monitor_delta.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_lambda_permission" "monitor_delta_permission" {
  statement_id = "allow_cloudwatch_events_invoke_monitor_delta"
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
  cost_filters = {}
  cost_types = {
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
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 50
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 80
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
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
  object_lock_configuration {
    object_lock_enabled = "Enabled"
  }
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

resource "aws_lambda_function" "monitor_delta" {
  function_name = "monitor_delta"
  role = aws_iam_role.jalapao_lambda_exec.arn
  handler = "monitor_delta.handler"
  runtime = "python3.12"
  source_code_hash = filebase64sha256("${path.module}/monitor_delta.py")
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
  schedule_expression = "cron(0 0? * MON *)"
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_cloudwatch_event_target" "monitor_delta_target" {
  rule = aws_cloudwatch_event_rule.monitor_delta_schedule.name
  target_id = "monitor_delta"
  arn = aws_lambda_function.monitor_delta.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_lambda_permission" "monitor_delta_permission" {
  statement_id = "allow_cloudwatch_events_invoke_monitor_delta"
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
  cost_filters = {}
  cost_types = {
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
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 50
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 80
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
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
  object_lock_configuration {
    object_lock_enabled = "Enabled"
  }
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

resource "aws_lambda_function" "monitor_delta" {
  function_name = "monitor_delta"
  role = aws_iam_role.jalapao_lambda_exec.arn
  handler = "monitor_delta.handler"
  runtime = "python3.12"
  source_code_hash = filebase64sha256("${path.module}/monitor_delta.py")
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
  schedule_expression = "cron(0 0? * MON *)"
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_cloudwatch_event_target" "monitor_delta_target" {
  rule = aws_cloudwatch_event_rule.monitor_delta_schedule.name
  target_id = "monitor_delta"
  arn = aws_lambda_function.monitor_delta.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_lambda_permission" "monitor_delta_permission" {
  statement_id = "allow_cloudwatch_events_invoke_monitor_delta"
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
  cost_filters = {}
  cost_types = {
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
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 50
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 80
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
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
  object_lock_configuration {
    object_lock_enabled = "Enabled"
  }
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

resource "aws_lambda_function" "monitor_delta" {
  function_name = "monitor_delta"
  role = aws_iam_role.jalapao_lambda_exec.arn
  handler = "monitor_delta.handler"
  runtime = "python3.12"
  source_code_hash = filebase64sha256("${path.module}/monitor_delta.py")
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
  schedule_expression = "cron(0 0? * MON *)"
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_cloudwatch_event_target" "monitor_delta_target" {
  rule = aws_cloudwatch_event_rule.monitor_delta_schedule.name
  target_id = "monitor_delta"
  arn = aws_lambda_function.monitor_delta.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_lambda_permission" "monitor_delta_permission" {
  statement_id = "allow_cloudwatch_events_invoke_monitor_delta"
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
  cost_filters = {}
  cost_types = {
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
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 50
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 80
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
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
  object_lock_configuration {
    object_lock_enabled = "Enabled"
  }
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

resource "aws_lambda_function" "monitor_delta" {
  function_name = "monitor_delta"
  role = aws_iam_role.jalapao_lambda_exec.arn
  handler = "monitor_delta.handler"
  runtime = "python3.12"
  source_code_hash = filebase64sha256("${path.module}/monitor_delta.py")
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
  schedule_expression = "cron(0 0? * MON *)"
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_cloudwatch_event_target" "monitor_delta_target" {
  rule = aws_cloudwatch_event_rule.monitor_delta_schedule.name
  target_id = "monitor_delta"
  arn = aws_lambda_function.monitor_delta.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_lambda_permission" "monitor_delta_permission" {
  statement_id = "allow_cloudwatch_events_invoke_monitor_delta"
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
  cost_filters = {}
  cost_types = {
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
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 50
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 80
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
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
  object_lock_configuration {
    object_lock_enabled = "Enabled"
  }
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

resource "aws_lambda_function" "monitor_delta" {
  function_name = "monitor_delta"
  role = aws_iam_role.jalapao_lambda_exec.arn
  handler = "monitor_delta.handler"
  runtime = "python3.12"
  source_code_hash = filebase64sha256("${path.module}/monitor_delta.py")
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
  schedule_expression = "cron(0 0? * MON *)"
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_cloudwatch_event_target" "monitor_delta_target" {
  rule = aws_cloudwatch_event_rule.monitor_delta_schedule.name
  target_id = "monitor_delta"
  arn = aws_lambda_function.monitor_delta.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_lambda_permission" "monitor_delta_permission" {
  statement_id = "allow_cloudwatch_events_invoke_monitor_delta"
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
  cost_filters = {}
  cost_types = {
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
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 50
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 80
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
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
  object_lock_configuration {
    object_lock_enabled = "Enabled"
  }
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

resource "aws_lambda_function" "monitor_delta" {
  function_name = "monitor_delta"
  role = aws_iam_role.jalapao_lambda_exec.arn
  handler = "monitor_delta.handler"
  runtime = "python3.12"
  source_code_hash = filebase64sha256("${path.module}/monitor_delta.py")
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
  schedule_expression = "cron(0 0? * MON *)"
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_cloudwatch_event_target" "monitor_delta_target" {
  rule = aws_cloudwatch_event_rule.monitor_delta_schedule.name
  target_id = "monitor_delta"
  arn = aws_lambda_function.monitor_delta.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_lambda_permission" "monitor_delta_permission" {
  statement_id = "allow_cloudwatch_events_invoke_monitor_delta"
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
  cost_filters = {}
  cost_types = {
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
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 50
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 80
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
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
  object_lock_configuration {
    object_lock_enabled = "Enabled"
  }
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

resource "aws_lambda_function" "monitor_delta" {
  function_name = "monitor_delta"
  role = aws_iam_role.jalapao_lambda_exec.arn
  handler = "monitor_delta.handler"
  runtime = "python3.12"
  source_code_hash = filebase64sha256("${path.module}/monitor_delta.py")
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
  schedule_expression = "cron(0 0? * MON *)"
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_cloudwatch_event_target" "monitor_delta_target" {
  rule = aws_cloudwatch_event_rule.monitor_delta_schedule.name
  target_id = "monitor_delta"
  arn = aws_lambda_function.monitor_delta.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_lambda_permission" "monitor_delta_permission" {
  statement_id = "allow_cloudwatch_events_invoke_monitor_delta"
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
  cost_filters = {}
  cost_types = {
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
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 50
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 80
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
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
  object_lock_configuration {
    object_lock_enabled = "Enabled"
  }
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

resource "aws_lambda_function" "monitor_delta" {
  function_name = "monitor_delta"
  role = aws_iam_role.jalapao_lambda_exec.arn
  handler = "monitor_delta.handler"
  runtime = "python3.12"
  source_code_hash = filebase64sha256("${path.module}/monitor_delta.py")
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
  schedule_expression = "cron(0 0? * MON *)"
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_cloudwatch_event_target" "monitor_delta_target" {
  rule = aws_cloudwatch_event_rule.monitor_delta_schedule.name
  target_id = "monitor_delta"
  arn = aws_lambda_function.monitor_delta.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_lambda_permission" "monitor_delta_permission" {
  statement_id = "allow_cloudwatch_events_invoke_monitor_delta"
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
  cost_filters = {}
  cost_types = {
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
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 50
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 80
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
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
  object_lock_configuration {
    object_lock_enabled = "Enabled"
  }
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

resource "aws_lambda_function" "monitor_delta" {
  function_name = "monitor_delta"
  role = aws_iam_role.jalapao_lambda_exec.arn
  handler = "monitor_delta.handler"
  runtime = "python3.12"
  source_code_hash = filebase64sha256("${path.module}/monitor_delta.py")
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
  schedule_expression = "cron(0 0? * MON *)"
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_cloudwatch_event_target" "monitor_delta_target" {
  rule = aws_cloudwatch_event_rule.monitor_delta_schedule.name
  target_id = "monitor_delta"
  arn = aws_lambda_function.monitor_delta.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_lambda_permission" "monitor_delta_permission" {
  statement_id = "allow_cloudwatch_events_invoke_monitor_delta"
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
  cost_filters = {}
  cost_types = {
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
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 50
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 80
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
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
  object_lock_configuration {
    object_lock_enabled = "Enabled"
  }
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

resource "aws_lambda_function" "monitor_delta" {
  function_name = "monitor_delta"
  role = aws_iam_role.jalapao_lambda_exec.arn
  handler = "monitor_delta.handler"
  runtime = "python3.12"
  source_code_hash = filebase64sha256("${path.module}/monitor_delta.py")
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
  schedule_expression = "cron(0 0? * MON *)"
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_cloudwatch_event_target" "monitor_delta_target" {
  rule = aws_cloudwatch_event_rule.monitor_delta_schedule.name
  target_id = "monitor_delta"
  arn = aws_lambda_function.monitor_delta.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_lambda_permission" "monitor_delta_permission" {
  statement_id = "allow_cloudwatch_events_invoke_monitor_delta"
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
  cost_filters = {}
  cost_types = {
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
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 50
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 80
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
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
  object_lock_configuration {
    object_lock_enabled = "Enabled"
  }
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

resource "aws_lambda_function" "monitor_delta" {
  function_name = "monitor_delta"
  role = aws_iam_role.jalapao_lambda_exec.arn
  handler = "monitor_delta.handler"
  runtime = "python3.12"
  source_code_hash = filebase64sha256("${path.module}/monitor_delta.py")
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
  schedule_expression = "cron(0 0? * MON *)"
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_cloudwatch_event_target" "monitor_delta_target" {
  rule = aws_cloudwatch_event_rule.monitor_delta_schedule.name
  target_id = "monitor_delta"
  arn = aws_lambda_function.monitor_delta.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_lambda_permission" "monitor_delta_permission" {
  statement_id = "allow_cloudwatch_events_invoke_monitor_delta"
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
  cost_filters = {}
  cost_types = {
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
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 50
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 80
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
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
  object_lock_configuration {
    object_lock_enabled = "Enabled"
  }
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

resource "aws_lambda_function" "monitor_delta" {
  function_name = "monitor_delta"
  role = aws_iam_role.jalapao_lambda_exec.arn
  handler = "monitor_delta.handler"
  runtime = "python3.12"
  source_code_hash = filebase64sha256("${path.module}/monitor_delta.py")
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
  schedule_expression = "cron(0 0? * MON *)"
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_cloudwatch_event_target" "monitor_delta_target" {
  rule = aws_cloudwatch_event_rule.monitor_delta_schedule.name
  target_id = "monitor_delta"
  arn = aws_lambda_function.monitor_delta.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_lambda_permission" "monitor_delta_permission" {
  statement_id = "allow_cloudwatch_events_invoke_monitor_delta"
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
  cost_filters = {}
  cost_types = {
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
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 50
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 80
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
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
  object_lock_configuration {
    object_lock_enabled = "Enabled"
  }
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

resource "aws_lambda_function" "monitor_delta" {
  function_name = "monitor_delta"
  role = aws_iam_role.jalapao_lambda_exec.arn
  handler = "monitor_delta.handler"
  runtime = "python3.12"
  source_code_hash = filebase64sha256("${path.module}/monitor_delta.py")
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
  schedule_expression = "cron(0 0? * MON *)"
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_cloudwatch_event_target" "monitor_delta_target" {
  rule = aws_cloudwatch_event_rule.monitor_delta_schedule.name
  target_id = "monitor_delta"
  arn = aws_lambda_function.monitor_delta.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_lambda_permission" "monitor_delta_permission" {
  statement_id = "allow_cloudwatch_events_invoke_monitor_delta"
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
  cost_filters = {}
  cost_types = {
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
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 50
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 80
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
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
  object_lock_configuration {
    object_lock_enabled = "Enabled"
  }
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

resource "aws_lambda_function" "monitor_delta" {
  function_name = "monitor_delta"
  role = aws_iam_role.jalapao_lambda_exec.arn
  handler = "monitor_delta.handler"
  runtime = "python3.12"
  source_code_hash = filebase64sha256("${path.module}/monitor_delta.py")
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
  schedule_expression = "cron(0 0? * MON *)"
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_cloudwatch_event_target" "monitor_delta_target" {
  rule = aws_cloudwatch_event_rule.monitor_delta_schedule.name
  target_id = "monitor_delta"
  arn = aws_lambda_function.monitor_delta.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_lambda_permission" "monitor_delta_permission" {
  statement_id = "allow_cloudwatch_events_invoke_monitor_delta"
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
  cost_filters = {}
  cost_types = {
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
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 50
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
    comparison_operator = "GREATER_THAN"
    notification_type = "ACTUAL"
    threshold = 80
    threshold_type = "PERCENTAGE"
    subscribers {
      address = "jalapao-monitor-budget@example.com"
      subscription_type = "EMAIL"
    }
  }
  notifications {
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
  object_lock_configuration {
    object_lock_enabled = "Enabled"
  }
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

resource "aws_lambda_function" "monitor_delta" {
  function_name = "monitor_delta"
  role = aws_iam_role.jalapao_lambda_exec.arn
  handler = "monitor_delta.handler"
  runtime = "python3.12"
  source_code_hash = filebase64sha256("${path.module}/monitor_delta.py")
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
  schedule_expression = "cron(0 0? * MON *)"
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_cloudwatch_event_target" "monitor_delta_target" {
  rule = aws_cloudwatch_event_rule.monitor_delta_schedule.name
  target_id = "monitor_delta"
  arn = aws_lambda_function.monitor_delta.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_lambda_permission" "monitor_delta_permission" {
  statement_id = "allow_cloudwatch_events_invoke_monitor_delta"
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
  object_lock_configuration {
    object_lock_enabled = "Enabled"
  }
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

resource "aws_lambda_function" "monitor_delta" {
  function_name = "monitor_delta"
  role = aws_iam_role.jalapao_lambda_exec.arn
  handler = "monitor_delta.handler"
  runtime = "python3.12"
  source_code_hash = filebase64sha256("${path.module}/monitor_delta.py")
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
  schedule_expression = "cron(0 0? * MON *)"
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_cloudwatch_event_target" "monitor_delta_target" {
  rule = aws_cloudwatch_event_rule.monitor_delta_schedule.name
  target_id = "monitor_delta"
  arn = aws_lambda_function.monitor_delta.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_lambda_permission" "monitor_delta_permission" {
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
  object_lock_configuration {
    object_lock_enabled = "Enabled"
  }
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

resource "aws_lambda_function" "monitor_delta" {
  function_name = "monitor_delta"
  role = aws_iam_role.jalapao_lambda_exec.arn
  handler = "monitor_delta.handler"
  runtime = "python3.12"
  source_code_hash = filebase64sha256("${path.module}/monitor_delta.py")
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
  schedule_expression = "cron(0 0? * MON *)"
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_cloudwatch_event_target" "monitor_delta_target" {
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
  object_lock_configuration {
    object_lock_enabled = "Enabled"
  }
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

resource "aws_lambda_function" "monitor_delta" {
  function_name = "monitor_delta"
  role = aws_iam_role.jalapao_lambda_exec.arn
  handler = "monitor_delta.handler"
  runtime = "python3.12"
  source_code_hash = filebase64sha256("${path.module}/monitor_delta.py")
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
  object_lock_configuration {
    object_lock_enabled = "Enabled"
  }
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

resource "aws_lambda_function" "monitor_delta" {
  function_name = "monitor_delta"
  role = aws_iam_role.jalapao_lambda_exec.arn
  handler = "monitor_delta.handler"
  runtime = "python3.12"
  source_code_hash = filebase64sha256("${path.module}/monitor_delta.py")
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
  object_lock_configuration {
    object_lock_enabled = "Enabled"
  }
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

resource "aws_lambda_function" "monitor_delta" {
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
  object_lock_configuration {
    object_lock_enabled = "Enabled"
  }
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

resource "aws_lambda_function" "monitor_delta" {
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
  object_lock_configuration {
    object_lock_enabled = "Enabled"
  }
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_s3_bucket" "jalapao_normative_watch_sa_east_1" {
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
  object_lock_configuration {
    object_lock_enabled = "Enabled"
  }
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}

resource "aws_s3_bucket" "jalapao_normative_watch_sa_east_1" {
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
  object_lock_configuration {
    object_lock_enabled = "Enabled"
  }
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}
      Effect = "Allow"
      Principal = "*"
      Action = "kms:*"
      Resource = "*",


                                            },
             tags = {
   project = "jalapao-monitor"
   managed_by = "iac"


        }
   project = "jalapao-monitor"
   managed_by = "iac"


            }
   project = "jalapao-monitor"
   managed_by = "iac"


                }
   project = "jalapao-monitor"
   managed_by = "iac"


                    }
   project = "jalapao-monitor"
   managed_by = "iac"


                        }
   project = "jalapao-monitor"
   managed_by = "iac"


                            }
   project = "jalapao-monitor"
   managed_by = "iac"


                                }
   project = "jalapao-monitor"
   managed_by = "iac"


                                    }
   project = "jalapao-monitor"
   managed_by = "iac"


                                        }
   project = "jalapao-monitor"
   managed_by = "iac"


                                            }
    project = "jalapao-monitor"
    managed_by = "iac"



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
  object_lock_configuration {
    object_lock_enabled = "Enabled"
  }
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}
  bucket = "jalapao-clpi-worm-sa-east-1-${var.aws_account_id    }"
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
  object_lock_configuration {
    object_lock_enabled = "Enabled"
      }
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
      }
    }
  bucket = "jalapao-clpi-worm-sa-east-1-${var.aws_account_id        }"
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
  object_lock_configuration {
    object_lock_enabled = "Enabled"
          }
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
          }
        }
  bucket = "jalapao-clpi-worm-sa-east-1-${var.aws_account_id            }"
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
  object_lock_configuration {
    object_lock_enabled = "Enabled"
              }
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
              }
            }
  bucket = "jalapao-clpi-worm-sa-east-1-${var.aws_account_id                }"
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
  object_lock_configuration {
    object_lock_enabled = "Enabled"
                  }
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
                  }
                }
  bucket = "jalapao-clpi-worm-sa-east-1-${var.aws_account_id                    }"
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
  object_lock_configuration {
    object_lock_enabled = "Enabled"
                      }
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
                      }
                    }
  bucket = "jalapao-clpi-worm-sa-east-1-${var.aws_account_id                        }"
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
  object_lock_configuration {
    object_lock_enabled = "Enabled"
                          }
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
                          }
                        }
  bucket = "jalapao-clpi-worm-sa-east-1-${var.aws_account_id                            }"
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
  object_lock_configuration {
    object_lock_enabled = "Enabled"
                              }
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
                              }
                            }
  bucket = "jalapao-clpi-worm-sa-east-1-${var.aws_account_id                                }"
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
  object_lock_configuration {
    object_lock_enabled = "Enabled"
                                  }
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
                                  }
                                }
  bucket = "jalapao-clpi-worm-sa-east-1-${var.aws_account_id                                    }"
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
  object_lock_configuration {
    object_lock_enabled = "Enabled"
                                      }
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
                                      }
                                    }
  bucket = "jalapao-clpi-worm-sa-east-1-${var.aws_account_id                                        }"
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
  object_lock_configuration {
    object_lock_enabled = "Enabled"
                                          }
             tags = {
   project = "jalapao-monitor"
   managed_by = "iac"


        }
   project = "jalapao-monitor"
   managed_by = "iac"


            }
   project = "jalapao-monitor"
   managed_by = "iac"


                }
   project = "jalapao-monitor"
   managed_by = "iac"


                    }
   project = "jalapao-monitor"
   managed_by = "iac"


                        }
   project = "jalapao-monitor"
   managed_by = "iac"


                            }
   project = "jalapao-monitor"
   managed_by = "iac"


                                }
   project = "jalapao-monitor"
   managed_by = "iac"


                                    }
   project = "jalapao-monitor"
   managed_by = "iac"


                                        }
   project = "jalapao-monitor"
   managed_by = "iac"


                                            }
    project = "jalapao-monitor"
    managed_by = "iac"
                                          }
                                        }
  bucket = "jalapao-clpi-worm-sa-east-1-634781127625"
  region = "sa-east-1"
  acl = "private"
  versioning {
    enabled = true

  server_side_encryption_configuration {
    rule {
      apply_server_side_encryption_by_default {
        sse_algorithm = "aws:kms"
        kms_master_key_id = aws_kms_key.jalapao_clpi_community_vault.arn
    
  

  object_lock_configuration {
    object_lock_enabled = "Enabled"

             tags = {
   project = "jalapao-monitor"
   managed_by = "iac"


        }
   project = "jalapao-monitor"
   managed_by = "iac"


            }
   project = "jalapao-monitor"
   managed_by = "iac"


                }
   project = "jalapao-monitor"
   managed_by = "iac"


                    }
   project = "jalapao-monitor"
   managed_by = "iac"


                        }
   project = "jalapao-monitor"
   managed_by = "iac"


                            }
   project = "jalapao-monitor"
   managed_by = "iac"


                                }
   project = "jalapao-monitor"
   managed_by = "iac"


                                    }
   project = "jalapao-monitor"
   managed_by = "iac"


                                        }
   project = "jalapao-monitor"
   managed_by = "iac"


                                            }
    project = "jalapao-monitor"
    managed_by = "iac"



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
  bucket = "jalapao-normative-watch-sa-east-1-${var.aws_account_id    }"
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
  bucket = "jalapao-normative-watch-sa-east-1-${var.aws_account_id        }"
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
  bucket = "jalapao-normative-watch-sa-east-1-${var.aws_account_id            }"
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
  bucket = "jalapao-normative-watch-sa-east-1-${var.aws_account_id                }"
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
  bucket = "jalapao-normative-watch-sa-east-1-${var.aws_account_id                    }"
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
  bucket = "jalapao-normative-watch-sa-east-1-${var.aws_account_id                        }"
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
  bucket = "jalapao-normative-watch-sa-east-1-${var.aws_account_id                            }"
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
  bucket = "jalapao-normative-watch-sa-east-1-${var.aws_account_id                                }"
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
  bucket = "jalapao-normative-watch-sa-east-1-${var.aws_account_id                                    }"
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
  bucket = "jalapao-normative-watch-sa-east-1-${var.aws_account_id                                        }"
  region = "sa-east-1"
  acl = "private"
  versioning {
    enabled = true
                                          }
             tags = {
   project = "jalapao-monitor"
   managed_by = "iac"


        }
   project = "jalapao-monitor"
   managed_by = "iac"


            }
   project = "jalapao-monitor"
   managed_by = "iac"


                }
   project = "jalapao-monitor"
   managed_by = "iac"


                    }
   project = "jalapao-monitor"
   managed_by = "iac"


                        }
   project = "jalapao-monitor"
   managed_by = "iac"


                            }
   project = "jalapao-monitor"
   managed_by = "iac"


                                }
   project = "jalapao-monitor"
   managed_by = "iac"


                                    }
   project = "jalapao-monitor"
   managed_by = "iac"


                                        }
   project = "jalapao-monitor"
   managed_by = "iac"


                                            }
    project = "jalapao-monitor"
    managed_by = "iac"
                                          }
                                        }
  bucket = "jalapao-normative-watch-sa-east-1-634781127625"
  region = "sa-east-1"
  acl = "private"
  versioning {
    enabled = true

             tags = {
   project = "jalapao-monitor"
   managed_by = "iac"


        }
   project = "jalapao-monitor"
   managed_by = "iac"


            }
   project = "jalapao-monitor"
   managed_by = "iac"


                }
   project = "jalapao-monitor"
   managed_by = "iac"


                    }
   project = "jalapao-monitor"
   managed_by = "iac"


                        }
   project = "jalapao-monitor"
   managed_by = "iac"


                            }
   project = "jalapao-monitor"
   managed_by = "iac"


                                }
   project = "jalapao-monitor"
   managed_by = "iac"


                                    }
   project = "jalapao-monitor"
   managed_by = "iac"


                                        }
   project = "jalapao-monitor"
   managed_by = "iac"


                                            }
    project = "jalapao-monitor"
    managed_by = "iac"



resource "aws_lambda_function" "monitor_delta" {
  function_name = "monitor_delta"
  role = aws_iam_role.jalapao_lambda_exec.arn
  handler = "monitor_delta.handler"
  runtime = "python3.12"
  source_code_hash = filebase64sha256("${path.module}/monitor_delta.py")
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
  function_name = "monitor_delta"
  role = aws_iam_role.jalapao_lambda_exec.arn
  handler = "monitor_delta.handler"
  runtime = "python3.12"
  source_code_hash = filebase64sha256("${path.module    }/monitor_delta.py")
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
  function_name = "monitor_delta"
  role = aws_iam_role.jalapao_lambda_exec.arn
  handler = "monitor_delta.handler"
  runtime = "python3.12"
  source_code_hash = filebase64sha256("${path.module        }/monitor_delta.py")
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
  function_name = "monitor_delta"
  role = aws_iam_role.jalapao_lambda_exec.arn
  handler = "monitor_delta.handler"
  runtime = "python3.12"
  source_code_hash = filebase64sha256("${path.module            }/monitor_delta.py")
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
  function_name = "monitor_delta"
  role = aws_iam_role.jalapao_lambda_exec.arn
  handler = "monitor_delta.handler"
  runtime = "python3.12"
  source_code_hash = filebase64sha256("${path.module                }/monitor_delta.py")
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
  function_name = "monitor_delta"
  role = aws_iam_role.jalapao_lambda_exec.arn
  handler = "monitor_delta.handler"
  runtime = "python3.12"
  source_code_hash = filebase64sha256("${path.module                    }/monitor_delta.py")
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
  function_name = "monitor_delta"
  role = aws_iam_role.jalapao_lambda_exec.arn
  handler = "monitor_delta.handler"
  runtime = "python3.12"
  source_code_hash = filebase64sha256("${path.module                        }/monitor_delta.py")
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
  function_name = "monitor_delta"
  role = aws_iam_role.jalapao_lambda_exec.arn
  handler = "monitor_delta.handler"
  runtime = "python3.12"
  source_code_hash = filebase64sha256("${path.module                            }/monitor_delta.py")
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
  function_name = "monitor_delta"
  role = aws_iam_role.jalapao_lambda_exec.arn
  handler = "monitor_delta.handler"
  runtime = "python3.12"
  source_code_hash = filebase64sha256("${path.module                                }/monitor_delta.py")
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
  function_name = "monitor_delta"
  role = aws_iam_role.jalapao_lambda_exec.arn
  handler = "monitor_delta.handler"
  runtime = "python3.12"
  source_code_hash = filebase64sha256("${path.module                                    }/monitor_delta.py")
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
  function_name = "monitor_delta"
  role = aws_iam_role.jalapao_lambda_exec.arn
  handler = "monitor_delta.handler"
  runtime = "python3.12"
  source_code_hash = filebase64sha256("${path.module                                        }/monitor_delta.py")
  environment {
    variables = {
      BUCKET_NAME = aws_s3_bucket.jalapao_normative_watch_sa_east_1.bucket
                                            }
                                          }
             tags = {
   project = "jalapao-monitor"
   managed_by = "iac"


        }
   project = "jalapao-monitor"
   managed_by = "iac"


            }
   project = "jalapao-monitor"
   managed_by = "iac"


                }
   project = "jalapao-monitor"
   managed_by = "iac"


                    }
   project = "jalapao-monitor"
   managed_by = "iac"


                        }
   project = "jalapao-monitor"
   managed_by = "iac"


                            }
   project = "jalapao-monitor"
   managed_by = "iac"


                                }
   project = "jalapao-monitor"
   managed_by = "iac"


                                    }
   project = "jalapao-monitor"
   managed_by = "iac"


                                        }
   project = "jalapao-monitor"
   managed_by = "iac"


                                            }
    project = "jalapao-monitor"
    managed_by = "iac"
                                          }
                                        }
  function_name = "monitor_delta"
  role = aws_iam_role.jalapao_lambda_exec.arn
  handler = "monitor_delta.handler"
  runtime = "python3.8"
  source_code_hash = filebase64sha256("monitor_delta.py")
  environment {
    variables = {
      BUCKET_NAME = aws_s3_bucket.jalapao_normative_watch_sa_east_1.bucket
  

             tags = {
   project = "jalapao-monitor"
   managed_by = "iac"


        }
   project = "jalapao-monitor"
   managed_by = "iac"


            }
   project = "jalapao-monitor"
   managed_by = "iac"


                }
   project = "jalapao-monitor"
   managed_by = "iac"


                    }
   project = "jalapao-monitor"
   managed_by = "iac"


                        }
   project = "jalapao-monitor"
   managed_by = "iac"


                            }
   project = "jalapao-monitor"
   managed_by = "iac"


                                }
   project = "jalapao-monitor"
   managed_by = "iac"


                                    }
   project = "jalapao-monitor"
   managed_by = "iac"


                                        }
   project = "jalapao-monitor"
   managed_by = "iac"


                                            }
    project = "jalapao-monitor"
    managed_by = "iac"



resource "aws_sns_topic" "monitor_delta_alerts" {
  name = "monitor_delta_alerts"
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}
  name = "monitor_delta_alerts"
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
      }
    }
  name = "monitor_delta_alerts"
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
          }
        }
  name = "monitor_delta_alerts"
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
              }
            }
  name = "monitor_delta_alerts"
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
                  }
                }
  name = "monitor_delta_alerts"
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
                      }
                    }
  name = "monitor_delta_alerts"
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
                          }
                        }
  name = "monitor_delta_alerts"
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
                              }
                            }
  name = "monitor_delta_alerts"
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
                                  }
                                }
  name = "monitor_delta_alerts"
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
                                      }
                                    }
  name = "monitor_delta_alerts"
             tags = {
   project = "jalapao-monitor"
   managed_by = "iac"


        }
   project = "jalapao-monitor"
   managed_by = "iac"


            }
   project = "jalapao-monitor"
   managed_by = "iac"


                }
   project = "jalapao-monitor"
   managed_by = "iac"


                    }
   project = "jalapao-monitor"
   managed_by = "iac"


                        }
   project = "jalapao-monitor"
   managed_by = "iac"


                            }
   project = "jalapao-monitor"
   managed_by = "iac"


                                }
   project = "jalapao-monitor"
   managed_by = "iac"


                                    }
   project = "jalapao-monitor"
   managed_by = "iac"


                                        }
   project = "jalapao-monitor"
   managed_by = "iac"


                                            }
    project = "jalapao-monitor"
    managed_by = "iac"
                                          }
                                        }
  name = "monitor_delta_alerts"


resource "aws_cloudwatch_event_rule" "monitor_delta_schedule" {
  name = "monitor_delta_schedule"
  schedule_expression = "cron(0 0? * MON *)"
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}
  name = "monitor_delta_schedule"
  schedule_expression = "cron(0 0? * MON *)"
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
      }
    }
  name = "monitor_delta_schedule"
  schedule_expression = "cron(0 0? * MON *)"
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
          }
        }
  name = "monitor_delta_schedule"
  schedule_expression = "cron(0 0? * MON *)"
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
              }
            }
  name = "monitor_delta_schedule"
  schedule_expression = "cron(0 0? * MON *)"
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
                  }
                }
  name = "monitor_delta_schedule"
  schedule_expression = "cron(0 0? * MON *)"
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
                      }
                    }
  name = "monitor_delta_schedule"
  schedule_expression = "cron(0 0? * MON *)"
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
                          }
                        }
  name = "monitor_delta_schedule"
  schedule_expression = "cron(0 0? * MON *)"
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
                              }
                            }
  name = "monitor_delta_schedule"
  schedule_expression = "cron(0 0? * MON *)"
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
                                  }
                                }
  name = "monitor_delta_schedule"
  schedule_expression = "cron(0 0? * MON *)"
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
                                      }
                                    }
  name = "monitor_delta_schedule"
  schedule_expression = "cron(0 0? * MON *)"
             tags = {
   project = "jalapao-monitor"
   managed_by = "iac"


        }
   project = "jalapao-monitor"
   managed_by = "iac"


            }
   project = "jalapao-monitor"
   managed_by = "iac"


                }
   project = "jalapao-monitor"
   managed_by = "iac"


                    }
   project = "jalapao-monitor"
   managed_by = "iac"


                        }
   project = "jalapao-monitor"
   managed_by = "iac"


                            }
   project = "jalapao-monitor"
   managed_by = "iac"


                                }
   project = "jalapao-monitor"
   managed_by = "iac"


                                    }
   project = "jalapao-monitor"
   managed_by = "iac"


                                        }
   project = "jalapao-monitor"
   managed_by = "iac"


                                            }
    project = "jalapao-monitor"
    managed_by = "iac"
                                          }
                                        }
  name = "monitor_delta_schedule"
  schedule_expression = "cron(0 0? * SUN *)"


resource "aws_cloudwatch_event_target" "monitor_delta_target" {
  rule = aws_cloudwatch_event_rule.monitor_delta_schedule.name
  target_id = "monitor_delta"
  arn = aws_lambda_function.monitor_delta.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}
  rule = aws_cloudwatch_event_rule.monitor_delta_schedule.name
  target_id = "monitor_delta"
  arn = aws_lambda_function.monitor_delta.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
      }
    }
  rule = aws_cloudwatch_event_rule.monitor_delta_schedule.name
  target_id = "monitor_delta"
  arn = aws_lambda_function.monitor_delta.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
          }
        }
  rule = aws_cloudwatch_event_rule.monitor_delta_schedule.name
  target_id = "monitor_delta"
  arn = aws_lambda_function.monitor_delta.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
              }
            }
  rule = aws_cloudwatch_event_rule.monitor_delta_schedule.name
  target_id = "monitor_delta"
  arn = aws_lambda_function.monitor_delta.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
                  }
                }
  rule = aws_cloudwatch_event_rule.monitor_delta_schedule.name
  target_id = "monitor_delta"
  arn = aws_lambda_function.monitor_delta.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
                      }
                    }
  rule = aws_cloudwatch_event_rule.monitor_delta_schedule.name
  target_id = "monitor_delta"
  arn = aws_lambda_function.monitor_delta.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
                          }
                        }
  rule = aws_cloudwatch_event_rule.monitor_delta_schedule.name
  target_id = "monitor_delta"
  arn = aws_lambda_function.monitor_delta.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
                              }
                            }
  rule = aws_cloudwatch_event_rule.monitor_delta_schedule.name
  target_id = "monitor_delta"
  arn = aws_lambda_function.monitor_delta.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
                                  }
                                }
  rule = aws_cloudwatch_event_rule.monitor_delta_schedule.name
  target_id = "monitor_delta"
  arn = aws_lambda_function.monitor_delta.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
                                      }
                                    }
  rule = aws_cloudwatch_event_rule.monitor_delta_schedule.name
  target_id = "monitor_delta"
  arn = aws_lambda_function.monitor_delta.arn
             tags = {
   project = "jalapao-monitor"
   managed_by = "iac"


        }
   project = "jalapao-monitor"
   managed_by = "iac"


            }
   project = "jalapao-monitor"
   managed_by = "iac"


                }
   project = "jalapao-monitor"
   managed_by = "iac"


                    }
   project = "jalapao-monitor"
   managed_by = "iac"


                        }
   project = "jalapao-monitor"
   managed_by = "iac"


                            }
   project = "jalapao-monitor"
   managed_by = "iac"


                                }
   project = "jalapao-monitor"
   managed_by = "iac"


                                    }
   project = "jalapao-monitor"
   managed_by = "iac"


                                        }
   project = "jalapao-monitor"
   managed_by = "iac"


                                            }
    project = "jalapao-monitor"
    managed_by = "iac"
                                          }
                                        }
  rule = aws_cloudwatch_event_rule.monitor_delta_schedule.name
  target_id = "monitor_delta"
  arn = aws_lambda_function.monitor_delta.arn


resource "aws_lambda_permission" "monitor_delta_permission" {
  statement_id = "allow_cloudwatch_events_invoke_monitor_delta"
  action = "lambda:InvokeFunction"
  function_name = aws_lambda_function.monitor_delta.function_name
  principal = "events.amazonaws.com"
  source_arn = aws_cloudwatch_event_rule.monitor_delta_schedule.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
  }
}
  statement_id = "allow_cloudwatch_events_invoke_monitor_delta"
  action = "lambda:InvokeFunction"
  function_name = aws_lambda_function.monitor_delta.function_name
  principal = "events.amazonaws.com"
  source_arn = aws_cloudwatch_event_rule.monitor_delta_schedule.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
      }
    }
  statement_id = "allow_cloudwatch_events_invoke_monitor_delta"
  action = "lambda:InvokeFunction"
  function_name = aws_lambda_function.monitor_delta.function_name
  principal = "events.amazonaws.com"
  source_arn = aws_cloudwatch_event_rule.monitor_delta_schedule.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
          }
        }
  statement_id = "allow_cloudwatch_events_invoke_monitor_delta"
  action = "lambda:InvokeFunction"
  function_name = aws_lambda_function.monitor_delta.function_name
  principal = "events.amazonaws.com"
  source_arn = aws_cloudwatch_event_rule.monitor_delta_schedule.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
              }
            }
  statement_id = "allow_cloudwatch_events_invoke_monitor_delta"
  action = "lambda:InvokeFunction"
  function_name = aws_lambda_function.monitor_delta.function_name
  principal = "events.amazonaws.com"
  source_arn = aws_cloudwatch_event_rule.monitor_delta_schedule.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
                  }
                }
  statement_id = "allow_cloudwatch_events_invoke_monitor_delta"
  action = "lambda:InvokeFunction"
  function_name = aws_lambda_function.monitor_delta.function_name
  principal = "events.amazonaws.com"
  source_arn = aws_cloudwatch_event_rule.monitor_delta_schedule.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
                      }
                    }
  statement_id = "allow_cloudwatch_events_invoke_monitor_delta"
  action = "lambda:InvokeFunction"
  function_name = aws_lambda_function.monitor_delta.function_name
  principal = "events.amazonaws.com"
  source_arn = aws_cloudwatch_event_rule.monitor_delta_schedule.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
                          }
                        }
  statement_id = "allow_cloudwatch_events_invoke_monitor_delta"
  action = "lambda:InvokeFunction"
  function_name = aws_lambda_function.monitor_delta.function_name
  principal = "events.amazonaws.com"
  source_arn = aws_cloudwatch_event_rule.monitor_delta_schedule.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
                              }
                            }
  statement_id = "allow_cloudwatch_events_invoke_monitor_delta"
  action = "lambda:InvokeFunction"
  function_name = aws_lambda_function.monitor_delta.function_name
  principal = "events.amazonaws.com"
  source_arn = aws_cloudwatch_event_rule.monitor_delta_schedule.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
                                  }
                                }
  statement_id = "allow_cloudwatch_events_invoke_monitor_delta"
  action = "lambda:InvokeFunction"
  function_name = aws_lambda_function.monitor_delta.function_name
  principal = "events.amazonaws.com"
  source_arn = aws_cloudwatch_event_rule.monitor_delta_schedule.arn
  tags = {
    project = "jalapao-monitor"
    managed_by = "iac"
                                      }
                                    }
  statement_id = "allow_cloudwatch_events_invoke_monitor_delta"
  action = "lambda:InvokeFunction"
  function_name = aws_lambda_function.monitor_delta.function_name
  principal = "events.amazonaws.com"
  source_arn = aws_cloudwatch_event_rule.monitor_delta_schedule.arn
             tags = {
   project = "jalapao-monitor"
   managed_by = "iac"


        }
   project = "jalapao-monitor"
   managed_by = "iac"


            }
   project = "jalapao-monitor"
   managed_by = "iac"


                }
   project = "jalapao-monitor"
   managed_by = "iac"


                    }
   project = "jalapao-monitor"
   managed_by = "iac"


                        }
   project = "jalapao-monitor"
   managed_by = "iac"


                            }
   project = "jalapao-monitor"
   managed_by = "iac"


                                }
   project = "jalapao-monitor"
   managed_by = "iac"


                                    }
   project = "jalapao-monitor"
   managed_by = "iac"


                                        }
   project = "jalapao-monitor"
   managed_by = "iac"


                                            }
    project = "jalapao-monitor"
    managed_by = "iac"
                                          }
                                        }
  statement_id = "allow_cloudwatch_events_invoke_monitor_delta"
  action = "lambda:InvokeFunction"
  function_name = aws_lambda_function.monitor_delta.function_name
  principal = "events.amazonaws.com"
  source_arn = aws_cloudwatch_event_rule.monitor_delta_schedule.arn





















  




























  subscribers {
    address = "jalapao-monitor-budget@example.com"


    address = "jalapao-monitor-budget@example.com"











  
  
  


