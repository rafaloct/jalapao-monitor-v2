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
    key     = "shadow/terraform.tfstate"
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
# AWS-IDEM-01 — IdempotencyLedger + trilha/agregados da ingestao Fase 1 Sombra
#
# Escopo deste modulo (codigo e IaC versionados): as tres tabelas DynamoDB
# que a Lambda `ingest_idempotente` usa na mesma TransactWriteItems e a
# propria Lambda. A fila SQS FIFO `jalapao-ingest.fifo`, a DLQ, o API
# Gateway e o event source mapping sao escopo do AWS-3 (hoje #manual por
# IAM — ver FILA-AUTO-DESENVOLVIMENTO.md); este modulo NAO os provisiona.
#
# Semantica (lambda/ingest_idempotente.py):
#   Put ledger (inexistente OU expiration vencida) + Put evento append-only
#   + Update contador sequencial da entidade + ADD agregado diario shardado,
#   tudo atomico — replay tardio retorna `duplicate` sem duplicar contagem.
# ---------------------------------------------------------------------------

# 1. IdempotencyLedger — segunda linha de dedup (alem dos 5 min do FIFO)
resource "aws_dynamodb_table" "idempotency_ledger" {
  name         = var.ledger_table_name
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "pk"

  attribute {
    name = "pk"
    type = "S"
  }

  # TTL sobre o atributo `expiration` (epoch seconds): o sweep do DynamoDB
  # pode levar ate 48h, por isso a leitura valida `expiration` explicitamente.
  ttl {
    attribute_name = "expiration"
    enabled        = true
  }

  point_in_time_recovery {
    enabled = true
  }
}

# 2. Trilha append-only de eventos sombra (Fase 1A, §3.3.1)
resource "aws_dynamodb_table" "shadow_events" {
  name         = var.events_table_name
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "pk"
  range_key    = "sk"

  attribute {
    name = "pk"
    type = "S"
  }

  attribute {
    name = "sk"
    type = "S"
  }

  point_in_time_recovery {
    enabled = true
  }
}

# 3. Agregados: contagem diaria shardada (write sharding) + sequencial por
#    entidade. Mesma tabela — pk com prefixo DAGG# ou ESEQ#.
resource "aws_dynamodb_table" "shadow_aggregates" {
  name         = var.aggregates_table_name
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "pk"

  attribute {
    name = "pk"
    type = "S"
  }

  point_in_time_recovery {
    enabled = true
  }
}

# ---------------------------------------------------------------------------
# 4. Lambda ingest_idempotente — usa exclusivamente a role pre-existente
#    jalapao-lambda-exec (mesma regra do foundation; iam:PassRole so para ela).
#
#    NOTA IAM (mesmo bloqueio do AWS-3, registrado na fila): hoje a role so
#    tem AWSLambdaBasicExecutionRole + jalapao-foundation-inline (S3 watch,
#    SNS, KMS). Para esta funcao rodar e preciso acrescentar na politica
#    inline da role — decisao humana no console/admin:
#      dynamodb:PutItem / GetItem / UpdateItem / TransactWriteItems / Query
#      nas 3 tabelas acima; sqs:ReceiveMessage/DeleteMessage/
#      GetQueueAttributes no jalapao-ingest.fifo (quando AWS-3 criar a fila).
# ---------------------------------------------------------------------------

data "archive_file" "ingest_idempotente" {
  type        = "zip"
  source_dir  = "${path.module}/lambda"
  excludes    = ["test_ingest_idempotente.py", "__pycache__"]
  output_path = "${path.module}/ingest_idempotente.zip"
}

resource "aws_lambda_function" "ingest_idempotente" {
  function_name    = "jalapao-ingest-idempotente"
  description      = "Ingestao idempotente Fase 1 Sombra (AWS-IDEM-01): ledger TTL 7-30d + TransactWriteItems"
  role             = "arn:aws:iam::${var.aws_account_id}:role/${var.lambda_exec_role_name}"
  handler          = "ingest_idempotente.handler"
  runtime          = "python3.12"
  architectures    = ["arm64"]
  memory_size      = 256
  timeout          = 60
  filename         = data.archive_file.ingest_idempotente.output_path
  source_code_hash = data.archive_file.ingest_idempotente.output_base64sha256

  environment {
    variables = {
      LEDGER_TABLE            = aws_dynamodb_table.idempotency_ledger.name
      EVENTS_TABLE            = aws_dynamodb_table.shadow_events.name
      AGGREGATES_TABLE        = aws_dynamodb_table.shadow_aggregates.name
      IDEMPOTENCY_TTL_SECONDS = tostring(var.idempotency_ttl_seconds)
      AGGREGATE_SHARDS        = tostring(var.aggregate_shard_count)
    }
  }
}
