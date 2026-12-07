output "project_id" {
  value = var.project_id
}

output "voucher_keyring_id" {
  value = google_kms_key_ring.jalapao_voucher.id
}

output "voucher_sign_key_id" {
  value = google_kms_crypto_key.jalapao_voucher_sign.id
}

output "clpi_vault_key_id" {
  value = google_kms_crypto_key.jalapao_clpi_vault.id
}

output "clpi_worm_bucket_name" {
  value = google_storage_bucket.jalapao_clpi_worm.name
}

output "normative_watch_bucket_name" {
  value = google_storage_bucket.jalapao_normative_watch.name
}

output "function_source_bucket_name" {
  value = google_storage_bucket.function_source.name
}

output "normative_alerts_topic_id" {
  value = google_pubsub_topic.jalapao_normative_alerts.id
}

output "sa_ingest_email" {
  value = google_service_account.sa_ingest.email
}

output "sa_monitor_email" {
  value = google_service_account.sa_monitor.email
}

output "sa_hub_email" {
  value = google_service_account.sa_hub.email
}

output "monitor_delta_function_uri" {
  value = google_cloudfunctions2_function.monitor_delta.service_config[0].uri
}

output "monitor_delta_schedule_id" {
  value = google_cloud_scheduler_job.monitor_delta_weekly.id
}

output "monthly_budget_name" {
  value = length(google_billing_budget.jalapao_monthly) > 0 ? google_billing_budget.jalapao_monthly[0].display_name : null
}
