variable "project_id" {
  description = "Projeto GCP alvo (mesmo do foundation — GCP-0 resolvida: jalapao-monitor-v2)"
  type        = string
  default     = "jalapao-monitor-v2"
}

variable "region" {
  description = "Regiao GCP obrigatoria (residencia de dados no Brasil)"
  type        = string
  default     = "southamerica-east1"
}

variable "firestore_database_id" {
  description = "Id do database Firestore Native (default = database padrao do projeto)"
  type        = string
  default     = "(default)"
}

variable "sa_ingest_account_id" {
  description = "account_id da service account de ingestao criada no foundation"
  type        = string
  default     = "sa-ingest"
}

variable "ledger_collection" {
  description = "Colecao Firestore do IdempotencyLedger (TTL sobre `expiration`)"
  type        = string
  default     = "idempotency_ledger"
}

variable "events_collection" {
  description = "Colecao Firestore da trilha append-only de eventos sombra"
  type        = string
  default     = "events"
}

variable "aggregates_collection" {
  description = "Colecao Firestore de agregados (DAGG# diario shardado + ESEQ# sequencial)"
  type        = string
  default     = "aggregates"
}

variable "idempotency_ttl_seconds" {
  description = "expires_after_seconds do ledger — spec AWS-IDEM-01 exige faixa 7-30d"
  type        = number
  default     = 2592000 # 30 dias

  validation {
    condition     = var.idempotency_ttl_seconds >= 604800 && var.idempotency_ttl_seconds <= 2592000
    error_message = "idempotency_ttl_seconds fora da faixa 7-30d da spec AWS-IDEM-01 (604800-2592000s)."
  }
}

variable "aggregate_shard_count" {
  description = "Numero de shards das chaves de agregacao diaria (write sharding)"
  type        = number
  default     = 8

  validation {
    condition     = var.aggregate_shard_count >= 1
    error_message = "aggregate_shard_count precisa ser >= 1."
  }
}

variable "function_source_bucket" {
  description = "Bucket GCS dos zips de source das Cloud Functions (vazio → '<project_id>-jalapao-cf-src', criado no foundation)"
  type        = string
  default     = ""
}
