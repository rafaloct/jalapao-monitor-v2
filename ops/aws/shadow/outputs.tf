output "ledger_table_name" {
  value = aws_dynamodb_table.idempotency_ledger.name
}

output "events_table_name" {
  value = aws_dynamodb_table.shadow_events.name
}

output "aggregates_table_name" {
  value = aws_dynamodb_table.shadow_aggregates.name
}

output "ingest_lambda_arn" {
  value = aws_lambda_function.ingest_idempotente.arn
}
