output "firestore_database_id" {
  value = google_firestore_database.shadow.id
}

output "ledger_collection" {
  value = var.ledger_collection
}

output "events_collection" {
  value = var.events_collection
}

output "aggregates_collection" {
  value = var.aggregates_collection
}

output "ingest_topic_id" {
  value = google_pubsub_topic.ingest.id
}

output "ingest_dlq_topic_id" {
  value = google_pubsub_topic.ingest_dlq.id
}

output "ingest_push_subscription_id" {
  value = google_pubsub_subscription.ingest_push.id
}

output "ingest_function_uri" {
  value = google_cloudfunctions2_function.ingest_idempotente.service_config[0].uri
}
