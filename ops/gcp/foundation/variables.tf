variable "project_id" {
  description = "Projeto GCP alvo. GCP-0 RESOLVIDA (2026-12-07): projeto dedicado `jalapao-monitor-v2` criado pelo mantenedor."
  type        = string
  default     = "jalapao-monitor-v2"
}

variable "region" {
  description = "Regiao GCP obrigatoria (residencia de dados no Brasil — mesma cidade de sa-east-1)"
  type        = string
  default     = "southamerica-east1"
}

variable "billing_account_id" {
  description = "Billing account para o Budget (id publico — mesmo criterio de aws_account_id). Resolvida no GCP-0: conta `mentosca` vinculada a jalapao-monitor-v2."
  type        = string
  default     = "0146E5-D0A292-09A567"
}

variable "clpi_retention_days" {
  description = "Retencao do cofre CLPI em dias (spec: 10 anos = 3650). SEM Bucket Lock — decisao CLPI-WORM-01 pendente (#manual)."
  type        = number
  default     = 3650
}

variable "watch_schedule_cron" {
  description = "Cron semanal da vigilancia normativa (segundas 09:00 UTC / 06:00 BRT) — espelha o EventBridge `cron(0 9 ? * MON *)`"
  type        = string
  default     = "0 9 * * MON"
}

variable "budget_limit_usd" {
  description = "Teto mensal da Fase 1A (paridade G1 ~US$32)"
  type        = string
  default     = "32"
}

variable "function_source_bucket" {
  description = "Bucket GCS dos zips de source das Cloud Functions (vazio → '<project_id>-jalapao-cf-src')"
  type        = string
  default     = ""
}
