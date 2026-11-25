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

variable "clpi_kms_key_id" {
  description = "ID da chave KMS dedicada ao cofre comunitario CLPI (com rotacao anual habilitada)"
  type        = string
  default     = "d41d8ae5-3206-4dcf-a8e0-27753ac7cd0a"
}

variable "lambda_exec_role_name" {
  description = "Nome da role IAM pre-existente para execucao da Lambda"
  type        = string
  default     = "jalapao-lambda-exec"
}

variable "watch_schedule_expression" {
  description = "Expressao cron semanal do EventBridge (segundas 09:00 UTC / 06:00 BRT)"
  type        = string
  default     = "cron(0 9 ? * MON *)"
}

variable "budget_limit_usd" {
  description = "Teto mensal aprovado em G1 para Fase 1A (USD)"
  type        = string
  default     = "32"
}
