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
    prefix = "foundation"
  }
}

provider "google" {
  project = var.project_id
  region  = var.region

  # billingbudgets.googleapis.com exige quota project explicito — ADC com
  # user-creds nao envia x-goog-user-project sozinho.
  billing_project       = var.project_id
  user_project_override = true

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
# 0. APIs necessarias (enablement idempotente; disable_on_destroy=false —
#    desativar API em uso derruba servicos dependentes)
# ---------------------------------------------------------------------------

resource "google_project_service" "foundation" {
  for_each = toset([
    "cloudresourcemanager.googleapis.com",
    "serviceusage.googleapis.com",
    "iam.googleapis.com",
    "cloudkms.googleapis.com",
    "storage.googleapis.com",
    "pubsub.googleapis.com",
    "cloudscheduler.googleapis.com",
    "cloudfunctions.googleapis.com",
    "cloudbuild.googleapis.com",
    "run.googleapis.com",
    "artifactregistry.googleapis.com",
    "billingbudgets.googleapis.com",
    "monitoring.googleapis.com",
  ])

  project            = var.project_id
  service            = each.value
  disable_on_destroy = false
}

# ---------------------------------------------------------------------------
# 1. Cloud KMS — keyring `jalapao-voucher` + chave de assinatura do voucher
#    (port de docs/architecture/AWS-SA-EAST-1.md: KMS ECC_NIST_P256 →
#    EC_SIGN_P256_SHA256). Usada pela camada de voucher QR (assinatura sem
#    CPF — invariante AUD-1); a validacao do app usa a chave PUBLICA (JWKS).
# ---------------------------------------------------------------------------

resource "google_kms_key_ring" "jalapao_voucher" {
  name     = "jalapao-voucher"
  location = var.region
  project  = var.project_id

  depends_on = [google_project_service.foundation]
}

resource "google_kms_crypto_key" "jalapao_voucher_sign" {
  name     = "jalapao-voucher-sign"
  key_ring = google_kms_key_ring.jalapao_voucher.id
  purpose  = "ASYMMETRIC_SIGN"

  version_template {
    algorithm        = "EC_SIGN_P256_SHA256"
    protection_level = "SOFTWARE"
  }

  lifecycle {
    prevent_destroy = true
  }

  labels = local.labels
}

# ---------------------------------------------------------------------------
# 2. Cofre Comunitario CLPI — keyring/chave CMEK dedicada + bucket WORM
#    (port de ops/aws/foundation: KMS clpi-community-vault + S3 Object Lock).
#    ATENCAO: retention_policy SEM is_locked — a decisao juridica de lock
#    irreversivel (CLPI-WORM-01) esta #manual na fila; sem lock a policy
#    pode ser reduzida/removida por admin (nao e COMPLIANCE equivalente).
# ---------------------------------------------------------------------------

resource "google_kms_key_ring" "jalapao_clpi" {
  name     = "jalapao-clpi"
  location = var.region
  project  = var.project_id

  depends_on = [google_project_service.foundation]
}

resource "google_kms_crypto_key" "jalapao_clpi_vault" {
  name            = "jalapao-clpi-vault"
  key_ring        = google_kms_key_ring.jalapao_clpi.id
  purpose         = "ENCRYPT_DECRYPT"
  rotation_period = "7776000s" # rotacao 90d — cofre comunitario sensivel

  lifecycle {
    prevent_destroy = true
  }

  labels = local.labels
}

# O service agent do GCS precisa de encrypter/decrypter na chave CMEK.
data "google_storage_project_service_account" "gcs" {
  project = var.project_id
}

resource "google_kms_crypto_key_iam_member" "gcs_clpi_vault" {
  crypto_key_id = google_kms_crypto_key.jalapao_clpi_vault.id
  role          = "roles/cloudkms.cryptoKeyEncrypterDecrypter"
  member        = "serviceAccount:${data.google_storage_project_service_account.gcs.email_address}"
}

resource "google_storage_bucket" "jalapao_clpi_worm" {
  name     = "${var.project_id}-jalapao-clpi-worm"
  location = upper(var.region)
  project  = var.project_id

  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"

  versioning {
    enabled = true
  }

  encryption {
    default_kms_key_name = google_kms_crypto_key.jalapao_clpi_vault.id
  }

  # Retencao WORM 10 anos SEM lock (decisao CLPI-WORM-01 adotada 2026-12-07 —
  # ver docs/security/CLPI-WORM-DECISION.md). Bucket Lock
  # (`retention_policy_lock`) seria o equivalente irreversivel do S3 Object
  # Lock COMPLIANCE — bloqueia exclusao/reducao ate por admin, em conflito
  # potencial com DSR LGPD. Sem CNPJ emitido nem assessoria juridica, a
  # solucao natural e a reversivel: retention nao-travada + versioning +
  # UBLA/PAP + IAM estrito. Lock permanece opcao para atas coletivas sem
  # PII, pendente de revisao juridica antes do gate G7.
  retention_policy {
    is_locked        = false
    retention_period = var.clpi_retention_days * 86400
  }

  # Audios/atas migram para Archive em 90d (paridade com lifecycle Glacier
  # do spec AWS — reduz custo em southamerica-east1 mantendo o objeto).
  lifecycle_rule {
    action {
      type          = "SetStorageClass"
      storage_class = "ARCHIVE"
    }
    condition {
      age = 90
    }
  }

  labels = local.labels

  depends_on = [google_kms_crypto_key_iam_member.gcs_clpi_vault]
}

# ---------------------------------------------------------------------------
# 3. Bucket GCS versionado — Vigilancia Normativa (sem PII)
# ---------------------------------------------------------------------------

resource "google_storage_bucket" "jalapao_normative_watch" {
  name     = "${var.project_id}-jalapao-normative-watch"
  location = upper(var.region)
  project  = var.project_id

  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"

  versioning {
    enabled = true
  }

  labels = local.labels
}

# ---------------------------------------------------------------------------
# 4. Bucket GCS — source zips das Cloud Functions gen2 (build Cloud Build)
# ---------------------------------------------------------------------------

resource "google_storage_bucket" "function_source" {
  name     = local.function_source_bucket
  location = upper(var.region)
  project  = var.project_id

  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"

  versioning {
    enabled = true
  }

  labels = local.labels
}

# ---------------------------------------------------------------------------
# 5. Topico Pub/Sub de alertas normativos e orcamentarios
#    (port do SNS jalapao-normative-alerts; o subscriber que envia e-mail
#    via SendGrid/Mailgun — spec §1 — fica para tarefa propria)
# ---------------------------------------------------------------------------

resource "google_pubsub_topic" "jalapao_normative_alerts" {
  name    = "jalapao-normative-alerts"
  project = var.project_id

  message_storage_policy {
    allowed_persistence_regions = [var.region]
  }

  labels = local.labels

  depends_on = [google_project_service.foundation]
}

# Budgets publicam no topico via service agent Google-managed.
# A SA de sistema `billing-budget@system.gserviceaccount.com` so materializa
# algum tempo (ate ~24h) APOS o primeiro budget da billing account — gated
# por var.budget_pubsub_notifications enquanto a propagacao nao ocorre
# (criado manualmente 2026-12-07 via gcloud, importado no state).
resource "google_pubsub_topic_iam_member" "budget_alerts_publisher" {
  count = var.budget_pubsub_notifications ? 1 : 0

  topic   = google_pubsub_topic.jalapao_normative_alerts.id
  role    = "roles/pubsub.publisher"
  member  = "serviceAccount:billing-budget@system.gserviceaccount.com"
  project = var.project_id
}

# ---------------------------------------------------------------------------
# 6. Service accounts por funcao (spec GCP-ORG) — nunca chave de usuario
# ---------------------------------------------------------------------------

resource "google_service_account" "sa_ingest" {
  account_id   = "sa-ingest"
  display_name = "Jalapao ingest (push Pub/Sub -> Firestore)"
  project      = var.project_id
}

resource "google_service_account" "sa_monitor" {
  account_id   = "sa-monitor"
  display_name = "Jalapao monitor (vigilancia normativa semanal)"
  project      = var.project_id
}

resource "google_service_account" "sa_hub" {
  account_id   = "sa-hub"
  display_name = "Jalapao hub (leitura da sombra — GCP-4/5)"
  project      = var.project_id
}

# ---------------------------------------------------------------------------
# 7. Cloud Function gen2 monitor_delta + Cloud Scheduler semanal
#    (port de ops/aws/foundation: Lambda python3.12 + EventBridge
#    `cron(0 9 ? * MON *)` → Function HTTP + Scheduler OIDC sa-monitor)
# ---------------------------------------------------------------------------

data "archive_file" "monitor_delta" {
  type        = "zip"
  source_dir  = "${path.module}/function"
  excludes    = ["test_monitor_delta.py", "__pycache__"]
  output_path = "${path.module}/monitor_delta.zip"
}

resource "google_storage_bucket_object" "monitor_delta" {
  name   = "monitor_delta-${data.archive_file.monitor_delta.output_md5}.zip"
  bucket = google_storage_bucket.function_source.name
  source = data.archive_file.monitor_delta.output_path
}

resource "google_cloudfunctions2_function" "monitor_delta" {
  name        = "jalapao-monitor-delta"
  description = "Vigilancia normativa semanal (Mateiros Barco Digital, DOE-TO, COMURJA)"
  location    = var.region
  project     = var.project_id

  build_config {
    runtime     = "python312"
    entry_point = "monitor_delta"
    source {
      storage_source {
        bucket = google_storage_bucket.function_source.name
        object = google_storage_bucket_object.monitor_delta.name
      }
    }
  }

  service_config {
    max_instance_count    = 2
    available_memory      = "256Mi"
    timeout_seconds       = 120
    service_account_email = google_service_account.sa_monitor.email

    environment_variables = {
      WATCH_BUCKET        = google_storage_bucket.jalapao_normative_watch.name
      ALERTS_TOPIC        = google_pubsub_topic.jalapao_normative_alerts.id
      SOURCES_TIMEOUT_SEC = "10"
    }
  }

  depends_on = [google_project_service.foundation]
}

# sa-monitor publica alertas e grava snapshots no bucket versionado.
resource "google_pubsub_topic_iam_member" "sa_monitor_alerts_publisher" {
  topic   = google_pubsub_topic.jalapao_normative_alerts.id
  role    = "roles/pubsub.publisher"
  member  = "serviceAccount:${google_service_account.sa_monitor.email}"
  project = var.project_id
}

resource "google_storage_bucket_iam_member" "sa_monitor_watch_admin" {
  bucket = google_storage_bucket.jalapao_normative_watch.name
  role   = "roles/storage.objectAdmin"
  member = "serviceAccount:${google_service_account.sa_monitor.email}"
}

# O Scheduler invoca a function com OIDC de sa-monitor → invoker em gen2
# exige roles/cloudfunctions.invoker + roles/run.invoker no servico.
resource "google_cloudfunctions2_function_iam_member" "sa_monitor_invoker" {
  cloud_function = google_cloudfunctions2_function.monitor_delta.name
  location       = var.region
  project        = var.project_id
  role           = "roles/cloudfunctions.invoker"
  member         = "serviceAccount:${google_service_account.sa_monitor.email}"
}

resource "google_cloud_run_service_iam_member" "sa_monitor_run_invoker" {
  service  = google_cloudfunctions2_function.monitor_delta.name
  location = var.region
  project  = var.project_id
  role     = "roles/run.invoker"
  member   = "serviceAccount:${google_service_account.sa_monitor.email}"
}

resource "google_cloud_scheduler_job" "monitor_delta_weekly" {
  name        = "jalapao-normative-watch-weekly"
  description = "Execucao semanal da vigilancia normativa (segundas 09:00 UTC / 06:00 BRT)"
  schedule    = var.watch_schedule_cron
  time_zone   = "Etc/UTC"
  region      = var.region
  project     = var.project_id

  http_target {
    http_method = "POST"
    uri         = google_cloudfunctions2_function.monitor_delta.service_config[0].uri
    oidc_token {
      service_account_email = google_service_account.sa_monitor.email
      audience              = google_cloudfunctions2_function.monitor_delta.service_config[0].uri
    }
  }

  retry_config {
    retry_count = 1
  }

  depends_on = [google_project_service.foundation]
}

# ---------------------------------------------------------------------------
# 8. Cloud Billing Budget — guardrails 50% / 80% / 100%
#    (port do Budget jalapao-phase1a-monthly-32usd; G1 aprovado ~US$32/mes)
# ---------------------------------------------------------------------------

resource "google_billing_budget" "jalapao_monthly" {
  count = var.billing_account_id != "" ? 1 : 0

  billing_account = var.billing_account_id
  display_name    = "jalapao-monitor-monthly"

  amount {
    specified_amount {
      # Billing account `mentosca` e em BRL — a API rejeita moeda divergente
      # ("CostView has different currency code USD than parent BRL").
      currency_code = "BRL"
      units         = var.budget_limit_brl
    }
  }

  # API de budgets rejeita projects/<numero> ("Invalid project name") —
  # exige projects/<project_id> (verificado via gcloud billing budgets create).
  budget_filter {
    projects = ["projects/${data.google_project.project.project_id}"]
  }

  threshold_rules {
    threshold_percent = 0.5
    spend_basis       = "CURRENT_SPEND"
  }
  threshold_rules {
    threshold_percent = 0.8
    spend_basis       = "CURRENT_SPEND"
  }
  threshold_rules {
    threshold_percent = 1.0
    spend_basis       = "CURRENT_SPEND"
  }

  # all_updates_rule tambem depende da SA de sistema — gated junto do
  # IAM binding acima ate a propagacao (ver comentario no
  # budget_alerts_publisher). Sem a regra, o budget notifica os admins
  # de billing por e-mail (guardrail preservado).
  dynamic "all_updates_rule" {
    for_each = var.budget_pubsub_notifications ? [1] : []
    content {
      pubsub_topic   = google_pubsub_topic.jalapao_normative_alerts.id
      schema_version = "1.0"
    }
  }

  depends_on = [google_project_service.foundation]
}

# ---------------------------------------------------------------------------
# 9. Alertas operacionais (GCP-6) — canal Pub/Sub dedicado
#    `jalapao-normative-alerts` + policies de monitoramento dos recursos
#    da Fase Sombra. O canal Pub/Sub permite consumidores programaticos
#    (hub, n8n, function de fan-out); budget notifica admins por e-mail
#    enquanto all_updates_rule esta gated.
#
#    Pre-requisito unico fora do TF: a SA de sistema de notificacao do
#    Cloud Monitoring so materializa quando habilitada explicitamente —
#    `gcloud beta services identity create --service=monitoring.googleapis.com`
#    (executado em 2026-12-07; o IAM member abaixo assume que ela existe).
# ---------------------------------------------------------------------------

resource "google_pubsub_topic_iam_member" "monitoring_alerts_publisher" {
  topic   = google_pubsub_topic.jalapao_normative_alerts.id
  role    = "roles/pubsub.publisher"
  member  = "serviceAccount:service-${data.google_project.project.number}@gcp-sa-monitoring-notification.iam.gserviceaccount.com"
  project = var.project_id
}

resource "google_monitoring_notification_channel" "normative_pubsub" {
  display_name = "jalapao-normative-alerts-pubsub"
  type         = "pubsub"
  project      = var.project_id

  labels = {
    topic = google_pubsub_topic.jalapao_normative_alerts.id
  }

  depends_on = [google_project_service.foundation]
}

locals {
  alert_channels = [google_monitoring_notification_channel.normative_pubsub.id]
  alert_doc      = "Fase Sombra GCP-6 — investigar antes de prosseguir (docs/operations/AGENT_COORDINATION.md)."
}

# (a) Backlog no DLQ de ingestao — qualquer mensagem retida = veneno terminal
#     (422 fingerprint, envelope malformado apos 5 tentativas).
resource "google_monitoring_alert_policy" "dlq_backlog" {
  display_name = "jalapao-ingest-dlq backlog > 0"
  combiner     = "OR"
  project      = var.project_id

  conditions {
    display_name = "DLQ num_undelivered_messages > 0"
    condition_threshold {
      filter          = "resource.type=\"pubsub_subscription\" AND resource.labels.subscription_id=\"jalapao-ingest-dlq-pull\" AND metric.type=\"pubsub.googleapis.com/subscription/num_undelivered_messages\""
      comparison      = "COMPARISON_GT"
      threshold_value = 0
      duration        = "60s"
      aggregations {
        alignment_period   = "60s"
        per_series_aligner = "ALIGN_MAX"
      }
    }
  }

  notification_channels = local.alert_channels
  documentation {
    content = local.alert_doc
  }
}

# (b) Erros 5xx na Function de ingestao — cada 5xx vira retry/DLQ; taxa >0
#     em 5min ja merece investigacao (transiente isolado nao dispara: precisa
#     sustentar por `duration`).
resource "google_monitoring_alert_policy" "ingest_fn_5xx" {
  display_name = "jalapao-ingest-idempotente 5xx > 0 (5min)"
  combiner     = "OR"
  project      = var.project_id

  conditions {
    display_name = "cloud_run request_count 5xx"
    condition_threshold {
      filter          = "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"jalapao-ingest-idempotente\" AND metric.type=\"run.googleapis.com/request_count\" AND metric.labels.response_code_class=\"5xx\""
      comparison      = "COMPARISON_GT"
      threshold_value = 0
      duration        = "300s"
      aggregations {
        alignment_period   = "300s"
        per_series_aligner = "ALIGN_SUM"
      }
    }
  }

  notification_channels = local.alert_channels
  documentation {
    content = local.alert_doc
  }
}

# (c) 5xx > 1% das requests no Cloud Run ingest-api em 5min — policy criada
#     antes do servico existir (GCP-3B): metrica so aparece quando o servico
#     for deployado; ausencia de dados nao dispara alerta.
resource "google_monitoring_alert_policy" "ingest_api_5xx_ratio" {
  display_name = "jalapao-ingest-api 5xx > 1% (5min)"
  combiner     = "OR"
  project      = var.project_id

  conditions {
    display_name = "cloud_run request_count ratio 5xx"
    condition_monitoring_query_language {
      query    = <<-EOT
        fetch cloud_run_revision
        | metric 'run.googleapis.com/request_count'
        | filter resource.service_name == 'jalapao-ingest-api'
        | { filter metric.response_code_class == '5xx'
            | group_by [], 5m, .sum
          ; ident
            | group_by [], 5m, .sum }
        | ratio
        | condition gt(val(), 0.01)
      EOT
      duration = "300s"
    }
  }

  notification_channels = local.alert_channels
  documentation {
    content = local.alert_doc
  }
}

# (d) Mensagem mais antiga nao-acked na subscription de ingestao > 300s —
#     backpressure: function lenta, scaling preso ou veneno em retry.
resource "google_monitoring_alert_policy" "ingest_oldest_unacked" {
  display_name = "jalapao-ingest-push oldest_unacked > 300s"
  combiner     = "OR"
  project      = var.project_id

  conditions {
    display_name = "oldest_unacked_message_age"
    condition_threshold {
      filter          = "resource.type=\"pubsub_subscription\" AND resource.labels.subscription_id=\"jalapao-ingest-push\" AND metric.type=\"pubsub.googleapis.com/subscription/oldest_unacked_message_age\""
      comparison      = "COMPARISON_GT"
      threshold_value = 300
      duration        = "120s"
      aggregations {
        alignment_period   = "60s"
        per_series_aligner = "ALIGN_MAX"
      }
    }
  }

  notification_channels = local.alert_channels
  documentation {
    content = local.alert_doc
  }
}

# (e) monitor_delta — falha de execucao do scheduler semanal via log-matched
#     alert. NOTA (gap documentado): condition_absent aceita no maximo 23h30m,
#     o que nao cobre a cadencia semanal — a deteccao de "sem execucao em 8d"
#     exigiria um heartbeat-checker dedicado (tarefa futura); este alerta cobre
#     falhas reais da execucao agendada, que e o modo de falha observavel.
resource "google_monitoring_alert_policy" "monitor_delta_failure" {
  display_name = "jalapao-monitor-delta execucao falhou"
  combiner     = "OR"
  project      = var.project_id

  conditions {
    display_name = "scheduler/function erro"
    condition_matched_log {
      filter = "resource.type=\"cloud_scheduler_job\" AND resource.labels.job_id=\"jalapao-normative-watch-weekly\" AND severity>=ERROR"
    }
  }

  alert_strategy {
    notification_rate_limit {
      period = "21600s"
    }
  }

  notification_channels = local.alert_channels
  documentation {
    content = local.alert_doc
  }
}
