output "aws_account_id" {
  value = var.aws_account_id
}

output "clpi_kms_key_arn" {
  value = data.aws_kms_key.jalapao_clpi_community_vault.arn
}

output "clpi_kms_alias_arn" {
  value = aws_kms_alias.jalapao_clpi_community_vault.arn
}

output "clpi_worm_bucket_name" {
  value = aws_s3_bucket.jalapao_clpi_worm.bucket
}

output "normative_watch_bucket_name" {
  value = aws_s3_bucket.jalapao_normative_watch.bucket
}

output "normative_alerts_topic_arn" {
  value = aws_sns_topic.jalapao_normative_alerts.arn
}

output "monitor_delta_function_arn" {
  value = aws_lambda_function.monitor_delta.arn
}

output "monitor_delta_schedule_arn" {
  value = aws_cloudwatch_event_rule.monitor_delta_weekly.arn
}

output "phase1a_budget_name" {
  value = terraform_data.jalapao_phase1a_monthly_budget.output.budget_name
}
