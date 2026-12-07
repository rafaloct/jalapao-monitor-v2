terraform {
  required_version = ">= 1.6.0"

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 6.0"
    }
    archive = {
      source  = "hashicorp/archive"
      version = "~> 2.4"
    }
  }

  backend "gcs" {
    bucket = "jalapao-tfstate"
    prefix = "shadow"
  }
}

provider "google" {
  project = var.project_id
  region  = var.region

  default_labels = {
    project    = "jalapao-monitor"
    managed_by = "iac"
  }
}

locals {
  labels = {
    project    = "jalapao-monitor"
    managed_by = "iac"
  }
  sa_ingest_email = "${var.sa_ingest_account_id}@${var.project_id}.iam.gserviceaccount.com"
  function_source_bucket = (
    var.function_source_bucket != ""
    ? var.function_source_bucket
    : "${var.project_id}-jalapao-cf-src"
  )
}

data "google_project" "project" {
  project_id = var.project_id
}

# ---------------------------------------------------------------------------
# 0. APIs necessarias
# ---------------------------------------------------------------------------

resource "google_project_service" "shadow" {
  for_each = toset([
    "firestore.googleapis.com",
    "firebaserules.googleapis.com",
    "pubsub.googleapis.com",
    "cloudfunctions.googleapis.com",
    "cloudbuild.googleapis.com",
    "run.googleapis.com",
    "artifactregistry.googleapis.com",
    "iam.googleapis.com",
  ])

  project            = var.project_id
  service            = each.value
  disable_on_destroy = false
}

# ---------------------------------------------------------------------------
# GCP-IAC-01 — pipeline de ingestao Fase 1 Sombra (port de ops/aws/shadow)
#
# Semantica (function/ingest_idempotente.py — transacao Firestore):
#   Put ledger (doc inexistente OU `expiration` vencida) + create evento
#   append-only + set contador sequencial da entidade + Increment(1) no
#   agregado diario shardado — tudo atomico; replay tardio retorna
#   `duplicate` sem duplicar contagem.
#
#   Pub/Sub nao tem dedup nativa de 5min: o ledger Firestore e a UNICA
#   linha de dedup (cobre janela muito maior — TTL 7-30d).
# ---------------------------------------------------------------------------

# 1. Firestore Native + PITR — store operacional Fase 1A
resource "google_firestore_database" "shadow" {
  name             = var.firestore_database_id
  project          = var.project_id
  location_id      = var.region
  type             = "FIRESTORE_NATIVE"
  concurrency_mode = "OPTIMISTIC"

  point_in_time_recovery_enablement = "POINT_IN_TIME_RECOVERY_ENABLED"
  delete_protection_state           = "DELETE_PROTECTION_ENABLED"

  depends_on = [google_project_service.shadow]
}

# 1b. TTL do ledger sobre `expiration` (Timestamp): o sweep do Firestore e
#     eventual (ate ~72h documentadas) — a leitura valida `expiration`
#     explicitamente dentro da transacao, como no port AWS.
resource "google_firestore_field" "ledger_expiration_ttl" {
  project    = var.project_id
  database   = google_firestore_database.shadow.name
  collection = var.ledger_collection
  field      = "expiration"

  index_config {}

  ttl_config {}
}

# 1c. Security Rules append-only nas colecoes de trilha (spec §1:
#     `allow update, delete: if false`). Rules valem para client SDKs —
#     o server SDK da function bypassa (enforcement real: create-only no
#     codigo + IAM minimo).
resource "google_firebaserules_ruleset" "shadow_append_only" {
  project = var.project_id

  source {
    files {
      name    = "firestore.rules"
      content = file("${path.module}/firestore.rules")
    }
  }

  depends_on = [google_project_service.shadow]
}

resource "google_firebaserules_release" "shadow_append_only" {
  name         = "cloud.firestore"
  ruleset_name = google_firebaserules_ruleset.shadow_append_only.name
  project      = var.project_id
}

# 2. Pub/Sub — topico de ingestao + DLQ + subscription push ordenada
#    (port: SQS FIFO MessageGroupId=tenant#place → ordering_key)
resource "google_pubsub_topic" "ingest" {
  name    = "jalapao-ingest"
  project = var.project_id

  message_storage_policy {
    allowed_persistence_regions = [var.region]
  }

  labels = local.labels

  depends_on = [google_project_service.shadow]
}

resource "google_pubsub_topic" "ingest_dlq" {
  name    = "jalapao-ingest-dlq"
  project = var.project_id

  message_storage_policy {
    allowed_persistence_regions = [var.region]
  }

  labels = local.labels

  depends_on = [google_project_service.shadow]
}

# Dead-letter exige: publisher do service agent Pub/Sub no topico DLQ +
# subscriber na subscription de origem.
resource "google_pubsub_topic_iam_member" "dlq_pubsub_publisher" {
  topic   = google_pubsub_topic.ingest_dlq.id
  role    = "roles/pubsub.publisher"
  member  = "serviceAccount:service-${data.google_project.project.number}@gcp-sa-pubsub.iam.gserviceaccount.com"
  project = var.project_id
}

# ---------------------------------------------------------------------------
# 3. Cloud Function gen2 `ingest_idempotente` (Python 3.12)
#    Modelo HTTP + push subscription: permite declarar dead_letter_policy
#    e enable_message_ordering explicitamente (event trigger Eventarc
#    criaria subscription propria sem esses controles via TF).
# ---------------------------------------------------------------------------

data "archive_file" "ingest_idempotente" {
  type        = "zip"
  source_dir  = "${path.module}/function"
  excludes    = ["test_ingest_idempotente.py", "__pycache__"]
  output_path = "${path.module}/ingest_idempotente.zip"
}

resource "google_storage_bucket_object" "ingest_idempotente" {
  name   = "ingest_idempotente-${data.archive_file.ingest_idempotente.output_md5}.zip"
  bucket = local.function_source_bucket
  source = data.archive_file.ingest_idempotente.output_path
}

resource "google_cloudfunctions2_function" "ingest_idempotente" {
  name        = "jalapao-ingest-idempotente"
  description = "Ingestao idempotente Fase 1 Sombra (GCP-IAC-01): ledger Firestore TTL 7-30d + tx atomica"
  location    = var.region
  project     = var.project_id

  build_config {
    runtime     = "python312"
    entry_point = "ingest_idempotente"
    source {
      storage_source {
        bucket = local.function_source_bucket
        object = google_storage_bucket_object.ingest_idempotente.name
      }
    }
  }

  service_config {
    max_instance_count    = 10
    available_memory      = "256Mi"
    timeout_seconds       = 60
    service_account_email = local.sa_ingest_email

    environment_variables = {
      LEDGER_COLLECTION       = var.ledger_collection
      EVENTS_COLLECTION       = var.events_collection
      AGGREGATES_COLLECTION   = var.aggregates_collection
      IDEMPOTENCY_TTL_SECONDS = tostring(var.idempotency_ttl_seconds)
      AGGREGATE_SHARDS        = tostring(var.aggregate_shard_count)
    }
  }

  depends_on = [google_project_service.shadow]
}

# sa-ingest: escrita no Firestore + invoker da function (OIDC do push).
resource "google_project_iam_member" "sa_ingest_datastore" {
  project = var.project_id
  role    = "roles/datastore.user"
  member  = "serviceAccount:${local.sa_ingest_email}"
}

resource "google_cloudfunctions2_function_iam_member" "sa_ingest_invoker" {
  cloud_function = google_cloudfunctions2_function.ingest_idempotente.name
  location       = var.region
  project        = var.project_id
  role           = "roles/cloudfunctions.invoker"
  member         = "serviceAccount:${local.sa_ingest_email}"
}

resource "google_cloud_run_service_iam_member" "sa_ingest_run_invoker" {
  service  = google_cloudfunctions2_function.ingest_idempotente.name
  location = var.region
  project  = var.project_id
  role     = "roles/run.invoker"
  member   = "serviceAccount:${local.sa_ingest_email}"
}

# sa-hub (foundation): leitura futura do Hub na sombra — viewer, sem escrita.
resource "google_project_iam_member" "sa_hub_datastore_viewer" {
  project = var.project_id
  role    = "roles/datastore.viewer"
  member  = "serviceAccount:sa-hub@${var.project_id}.iam.gserviceaccount.com"
}

resource "google_pubsub_subscription" "ingest_push" {
  name    = "jalapao-ingest-push"
  topic   = google_pubsub_topic.ingest.id
  project = var.project_id

  # Ordenacao por ordering_key=tenant_id#place_id (spec §1)
  enable_message_ordering = true
  ack_deadline_seconds    = 60

  push_config {
    push_endpoint = google_cloudfunctions2_function.ingest_idempotente.service_config[0].uri
    oidc_token {
      service_account_email = local.sa_ingest_email
      audience              = google_cloudfunctions2_function.ingest_idempotente.service_config[0].uri
    }
    attributes = {
      x-goog-version = "v1"
    }
  }

  dead_letter_policy {
    dead_letter_topic     = google_pubsub_topic.ingest_dlq.id
    max_delivery_attempts = 5
  }

  retry_policy {
    minimum_backoff = "10s"
    maximum_backoff = "120s"
  }

  expiration_policy {
    ttl = "" # nunca expira (subscription ativa de pipeline)
  }

  labels = local.labels

  depends_on = [
    google_pubsub_topic_iam_member.dlq_pubsub_publisher,
    google_cloud_run_service_iam_member.sa_ingest_run_invoker,
  ]
}
