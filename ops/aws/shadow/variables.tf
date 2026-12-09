variable "aws_account_id" {
  description = "ID publico da conta AWS alvo"
  type        = string
  default     = "634781127625"
}

variable "aws_region" {
  description = "Regiao AWS obrigatoria (residencia de dados no Brasil)"
  type        = string
  default     = "sa-east-1"
}

variable "lambda_exec_role_name" {
  description = "Nome da role IAM pre-existente para execucao da Lambda"
  type        = string
  default     = "jalapao-lambda-exec"
}

variable "ledger_table_name" {
  description = "Tabela DynamoDB do IdempotencyLedger (TTL sobre `expiration`)"
  type        = string
  default     = "jalapao-idempotency-ledger"
}

variable "events_table_name" {
  description = "Tabela DynamoDB da trilha append-only de eventos sombra"
  type        = string
  default     = "jalapao-shadow-events"
}

variable "aggregates_table_name" {
  description = "Tabela DynamoDB de agregados (DAGG# diario shardado + ESEQ# sequencial de entidade)"
  type        = string
  default     = "jalapao-shadow-aggregates"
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
