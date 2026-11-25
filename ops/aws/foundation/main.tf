terraform {
  required_version = ">= 1.6.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
    archive = {
      source  = "hashicorp/archive"
      version = "~> 2.4"
    }
  }

  backend "s3" {
    bucket  = "jalapao-tfstate-sa-east-1-634781127625"
    key     = "foundation/terraform.tfstate"
    region  = "sa-east-1"
    encrypt = true
  }
}

provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      project    = "jalapao-monitor"
      managed_by = "iac"
    }
  }
}

# ---------------------------------------------------------------------------
# 1. Cofre Comunitario CLPI — Chave KMS dedicada + Alias
#
# Nota operacional: a politica IAM do usuario executor (jalapao-aws) permite
# kms:CreateKey, kms:EnableKeyRotation, kms:TagResource, kms:CreateAlias e
# kms:DescribeKey (ja aplicados na chave d41d8ae5-3206-4dcf-a8e0-27753ac7cd0a),
# mas nao inclui kms:GetKeyRotationStatus exigido pelo Read de aws_kms_key.
# Por isso o recurso gerenciado e aws_kms_alias + data aws_kms_key.
# ---------------------------------------------------------------------------

resource "aws_kms_alias" "jalapao_clpi_community_vault" {
  name          = "alias/jalapao-clpi-community-vault"
  target_key_id = var.clpi_kms_key_id
}

data "aws_kms_key" "jalapao_clpi_community_vault" {
  key_id = aws_kms_alias.jalapao_clpi_community_vault.target_key_id
}

# ---------------------------------------------------------------------------
# 2. Cofre Comunitario CLPI — Bucket S3 Object Lock WORM (COMPLIANCE, 3650d)
#    Alinhado a docs/contracts/community-clpi-vault.md e vault_policy_v1.json
# ---------------------------------------------------------------------------

resource "aws_s3_bucket" "jalapao_clpi_worm" {
  bucket              = "jalapao-clpi-worm-sa-east-1-${var.aws_account_id}"
  object_lock_enabled = true
}

resource "aws_s3_bucket_public_access_block" "jalapao_clpi_worm" {
  bucket = aws_s3_bucket.jalapao_clpi_worm.id

  block_public_acls       = true
  ignore_public_acls      = true
  block_public_policy     = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_versioning" "jalapao_clpi_worm" {
  bucket = aws_s3_bucket.jalapao_clpi_worm.id

  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "jalapao_clpi_worm" {
  bucket = aws_s3_bucket.jalapao_clpi_worm.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm     = "aws:kms"
      kms_master_key_id = aws_kms_alias.jalapao_clpi_community_vault.name
    }
    bucket_key_enabled = false
  }
}

resource "aws_s3_bucket_object_lock_configuration" "jalapao_clpi_worm" {
  bucket = aws_s3_bucket.jalapao_clpi_worm.id

  rule {
    default_retention {
      mode = "COMPLIANCE"
      days = 3650
    }
  }

  depends_on = [aws_s3_bucket_versioning.jalapao_clpi_worm]
}

resource "aws_s3_bucket_policy" "jalapao_clpi_worm_tls_only" {
  bucket = aws_s3_bucket.jalapao_clpi_worm.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid       = "DenyInsecureTransport"
        Effect    = "Deny"
        Principal = "*"
        Action    = "s3:*"
        Resource = [
          aws_s3_bucket.jalapao_clpi_worm.arn,
          "${aws_s3_bucket.jalapao_clpi_worm.arn}/*",
        ]
        Condition = {
          Bool = {
            "aws:SecureTransport" = "false"
          }
        }
      }
    ]
  })

  depends_on = [aws_s3_bucket_public_access_block.jalapao_clpi_worm]
}

# ---------------------------------------------------------------------------
# 3. Bucket S3 Versionado — Vigilancia Normativa (sem PII)
# ---------------------------------------------------------------------------

resource "aws_s3_bucket" "jalapao_normative_watch" {
  bucket = "jalapao-normative-watch-sa-east-1-${var.aws_account_id}"
}

resource "aws_s3_bucket_public_access_block" "jalapao_normative_watch" {
  bucket = aws_s3_bucket.jalapao_normative_watch.id

  block_public_acls       = true
  ignore_public_acls      = true
  block_public_policy     = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_versioning" "jalapao_normative_watch" {
  bucket = aws_s3_bucket.jalapao_normative_watch.id

  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "jalapao_normative_watch" {
  bucket = aws_s3_bucket.jalapao_normative_watch.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
    bucket_key_enabled = false
  }
}

# ---------------------------------------------------------------------------
# 4. Topico SNS de Alertas Normativos e Orcamentarios
# ---------------------------------------------------------------------------

resource "aws_sns_topic" "jalapao_normative_alerts" {
  name = "jalapao-normative-alerts"
}

resource "aws_sns_topic_policy" "jalapao_normative_alerts" {
  arn = aws_sns_topic.jalapao_normative_alerts.arn

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "AllowAccountPublishAndManage"
        Effect = "Allow"
        Principal = {
          AWS = "arn:aws:iam::${var.aws_account_id}:root"
        }
        Action = [
          "SNS:GetTopicAttributes",
          "SNS:SetTopicAttributes",
          "SNS:AddPermission",
          "SNS:RemovePermission",
          "SNS:DeleteTopic",
          "SNS:Subscribe",
          "SNS:ListSubscriptionsByTopic",
          "SNS:Publish",
        ]
        Resource = aws_sns_topic.jalapao_normative_alerts.arn
      },
      {
        Sid    = "AllowAwsBudgetsPublish"
        Effect = "Allow"
        Principal = {
          Service = "budgets.amazonaws.com"
        }
        Action   = "SNS:Publish"
        Resource = aws_sns_topic.jalapao_normative_alerts.arn
        Condition = {
          StringEquals = {
            "aws:SourceAccount" = var.aws_account_id
          }
        }
      }
    ]
  })
}

# ---------------------------------------------------------------------------
# 5. Lambda Python monitor_delta.py + Agendamento Semanal EventBridge
#    Usa exclusivamente a role pre-existente jalapao-lambda-exec.
# ---------------------------------------------------------------------------

data "archive_file" "monitor_delta" {
  type        = "zip"
  source_file = "${path.module}/../lambda/monitor_delta.py"
  output_path = "${path.module}/../lambda/monitor_delta.zip"
}

resource "aws_lambda_function" "monitor_delta" {
  function_name    = "jalapao-monitor-delta"
  description      = "Vigilancia normativa semanal (Mateiros Barco Digital, DOE-TO, COMURJA)"
  role             = "arn:aws:iam::${var.aws_account_id}:role/${var.lambda_exec_role_name}"
  handler          = "monitor_delta.handler"
  runtime          = "python3.12"
  architectures    = ["arm64"]
  memory_size      = 256
  timeout          = 120
  filename         = data.archive_file.monitor_delta.output_path
  source_code_hash = data.archive_file.monitor_delta.output_base64sha256

  environment {
    variables = {
      WATCH_BUCKET        = aws_s3_bucket.jalapao_normative_watch.bucket
      SNS_TOPIC_ARN       = aws_sns_topic.jalapao_normative_alerts.arn
      SOURCES_TIMEOUT_SEC = "10"
    }
  }
}

resource "aws_cloudwatch_event_rule" "monitor_delta_weekly" {
  name                = "jalapao-normative-watch-weekly"
  description         = "Execucao semanal da vigilancia normativa (segundas 09:00 UTC / 06:00 BRT)"
  schedule_expression = var.watch_schedule_expression
}

resource "aws_cloudwatch_event_target" "monitor_delta_weekly" {
  rule      = aws_cloudwatch_event_rule.monitor_delta_weekly.name
  target_id = "jalapao-monitor-delta"
  arn       = aws_lambda_function.monitor_delta.arn
}

resource "aws_lambda_permission" "allow_eventbridge_weekly" {
  statement_id  = "AllowExecutionFromEventBridgeWeekly"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.monitor_delta.function_name
  principal     = "events.amazonaws.com"
  source_arn    = aws_cloudwatch_event_rule.monitor_delta_weekly.arn
}

# ---------------------------------------------------------------------------
# 6. AWS Budgets — Guardrails 50% / 80% / 100% (G1 aprovado ~US$ 32/mes)
#
# Nota operacional: a politica IAM do usuario jalapao-aws permite
# budgets:CreateBudget / DescribeBudget / ModifyBudget, mas nao inclui
# budgets:ListTagsForResource exigido pelo Read de aws_budgets_budget no
# provider AWS v6. O provisionamento idempotente via terraform_data garante
# o budget jalapao-phase1a-monthly-32usd com notificacoes 50%/80%/100% no SNS.
# ---------------------------------------------------------------------------

resource "terraform_data" "jalapao_phase1a_monthly_budget" {
  input = {
    account_id    = var.aws_account_id
    budget_name   = "jalapao-phase1a-monthly-32usd"
    limit_usd     = var.budget_limit_usd
    sns_topic_arn = aws_sns_topic.jalapao_normative_alerts.arn
  }

  provisioner "local-exec" {
    interpreter = ["/bin/bash", "-c"]
    command     = <<-EOT
      set -euo pipefail
      if aws budgets describe-budget --account-id "${self.input.account_id}" --budget-name "${self.input.budget_name}" >/dev/null 2>&1; then
        echo "Budget ${self.input.budget_name} ja existe e esta ativo."
      else
        aws budgets create-budget \
          --account-id "${self.input.account_id}" \
          --budget '{"BudgetName":"'"${self.input.budget_name}"'","BudgetLimit":{"Amount":"'"${self.input.limit_usd}"'","Unit":"USD"},"TimeUnit":"MONTHLY","BudgetType":"COST"}' \
          --notifications-with-subscribers '[
            {"Notification":{"NotificationType":"ACTUAL","ComparisonOperator":"GREATER_THAN","Threshold":50,"ThresholdType":"PERCENTAGE"},"Subscribers":[{"SubscriptionType":"SNS","Address":"'"${self.input.sns_topic_arn}"'"}]},
            {"Notification":{"NotificationType":"ACTUAL","ComparisonOperator":"GREATER_THAN","Threshold":80,"ThresholdType":"PERCENTAGE"},"Subscribers":[{"SubscriptionType":"SNS","Address":"'"${self.input.sns_topic_arn}"'"}]},
            {"Notification":{"NotificationType":"ACTUAL","ComparisonOperator":"GREATER_THAN","Threshold":100,"ThresholdType":"PERCENTAGE"},"Subscribers":[{"SubscriptionType":"SNS","Address":"'"${self.input.sns_topic_arn}"'"}]}
          ]'
      fi
    EOT
  }

  depends_on = [aws_sns_topic_policy.jalapao_normative_alerts]
}
