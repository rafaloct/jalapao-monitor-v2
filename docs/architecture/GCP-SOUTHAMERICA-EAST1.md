# Plano de Arquitetura GCP (`southamerica-east1`) — Jalapão Monitor v2

- **Status:** `PROPOSED` — substitui [`AWS-SA-EAST-1.md`](AWS-SA-EAST-1.md) como arquitetura alvo. **Não provisiona recursos** e não autoriza cutover sem os gates da §10 do plano AWS (mantidos, adaptados abaixo).
- **Motivação da troca de nuvem:** a Fase 1 AWS ficou bloqueada em permissões IAM (`AWS-3..6`, `#manual`, `bc9a81c`..) — o profile `jalapao-aws` não tinha permissões mínimas para provisionar e o custo administrativo de manter conta/organização AWS separada não se justifica para o porte do projeto. GCP oferece equivalente funcional 1:1 em `southamerica-east1` (São Paulo — **mesma cidade de `sa-east-1`**, preservando residência LGPD/Lei 14.129) com free tier mais generoso e autenticação já existente no projeto `tds-app-ipex`.
- **Invariantes herdadas integralmente** do plano AWS (não repetidas aqui): regras normativas `AUD-1` (8 correções vinculantes), append-only auditável, códigos `G-###`/zero-PII, gate CLPI `pending→active`, trava ecológica 80%, feature flag `tts_enforcement_enabled`, ciclo de 8 dias do voucher, 7 isenções exatas, multi-tenancy por `tenant_id`, política de timezone UTC/BRT, fases de migração sombra→piloto→cutover com rollback.

---

## 1. Mapa de Equivalência AWS → GCP (`southamerica-east1`)

| Camada | AWS (`sa-east-1`) | GCP (`southamerica-east1`) | Delta relevante |
|---|---|---|---|
| Entrada HTTPS | API Gateway HTTP API + JWT Authorizer | **Cloud Run** `jalapao-ingest-api` (FastAPI já scaffoldada em `api/` — GH-116) validando JWT **Identity Platform** via `google-auth`; Cloud Armor p/ rate limit | Cloud Run já é o runtime da API v1 — elimina um componente (API GW) em vez de portar |
| Buffer ordenado | SQS FIFO `MessageGroupId=tenant#place` | **Pub/Sub** `jalapao-ingest` com **ordering key** `tenant_id#place_id` | Ordering key ≠ FIFO estrito: garante ordem por chave, não dedup nativa de 5min — a dedup vive toda no ledger Firestore |
| DLQ | SQS DLQ `maxReceiveCount=5` + alarme CW | **Pub/Sub dead-letter topic** `jalapao-ingest-dlq` (`max_delivery_attempts=5`) + alerta Cloud Monitoring | Equivalente direto |
| Processador | Lambda `ingest_idempotente` (Python arm64) | **Cloud Function gen2** `ingest_idempotente` (Python 3.12) com trigger Pub/Sub — código de `ops/aws/shadow/lambda/` portável quase 1:1 | Sem Graviton; gen2 roda em Cloud Run por baixo |
| Store operacional Fase 1A | DynamoDB On-Demand + PITR, append-only via IAM | **Firestore** modo Native, locação `southamerica-east1`, PITR habilitado | Append-only vira regra de Security Rules (`allow update, delete: if false` nas coleções de trilha) em vez de política IAM — igualmente enforcement |
| Store geo Fase 1B | RDS PostgreSQL + PostGIS | **Cloud SQL PostgreSQL 16 + PostGIS** (`db-f1-micro`→`db-g1-small`, RLS por tenant) | Equivalente direto |
| Assinatura voucher | KMS `ECC_NIST_P256` `SIGN_VERIFY` | **Cloud KMS** chave assimétrica `EC_SIGN_P256_SHA256` em keyring `jalapao-voucher` | JWKS endpoint idêntico (`GET /v1/keys/jwks.json` no Cloud Run) |
| Cofre CLPI WORM | S3 Object Lock `COMPLIANCE` 3.650d + SSE-KMS | **GCS bucket `jalapao-clpi-worm`** com **retention policy 10 anos + `retentionPolicyLock`** (Bucket Lock = equivalente do COMPLIANCE: nem owner/root remove) + CMEK dedicada | Decisão jurídica `CLPI-WORM-01` permanece `#manual` — lock é irreversível como COMPLIANCE |
| Bucket versionado (watch) | S3 `jalapao-normative-watch` versionado | GCS `jalapao-normative-watch` com `versioning.enabled` | Equivalente direto |
| Agenda semanal | EventBridge Scheduler | **Cloud Scheduler** (cron semanal, 3 jobs free) → Pub/Sub ou HTTP → Function `monitor_delta` | `monitor_delta.py` portável quase 1:1 (fontes e diffs não mudam) |
| Alertas | SNS `jalapao-normative-alerts` (email) | **Pub/Sub** `jalapao-normative-alerts` + subscriber Function enviando e-mail (SendGrid) + feed do Hub | GCP não tem SNS-com-email nativo; SendGrid free (100/dia) ou Mailgun cobre |
| Identidade RBAC | Cognito User Pools (6 papéis + MFA) | **Identity Platform** (tenant do `tds-app-ipex` ou projeto dedicado) — custom claims `{tenant_id, role, scope}`, MFA TOTP | 50k MAU free; claims via `setCustomUserClaims`; mesmos 6 papéis da ACCESS_MATRIX |
| Hosting Hub | Amplify + CloudFront | **Firebase Hosting** (CDN global, deploy Next.js estático/SSR via Cloud Run) | SSR Next.js precisa de integração `frameworksBackend` (Cloud Run) — mesma função do Amplify |
| Observabilidade | CloudWatch alarms + Logs + CloudTrail | **Cloud Monitoring** alert policies (DLQ>0, 5xx>1%, function errors, monitor_delta stale 8d) + Cloud Logging (30-90d) + **Cloud Audit Logs** (Admin Activity on por padrão) | Audit Logs já vêm ligados — ganho vs CloudTrail |
| Custos | Budgets 50/80/100% + Cost Anomaly | **Cloud Billing Budget** com thresholds 50/80/100% + alertas Pub/Sub→email | Cost anomaly automático é recurso AWS-only; budget alerts cobrem |
| Analytics H3 | S3 Parquet + Athena + Lambda container | **GCS + BigQuery** (pay-per-query) + **Cloud Run job** mensal XGBoost/RF | Equivalente direto |
| IaC | Terraform `ops/aws/` | Terraform provider `google`, `ops/gcp/` (foundation + shadow), state em GCS `jalapao-tfstate` | Mesma disciplina: `project=jalapao-monitor`, `managed_by=iac` |
| DNS | Route 53 | **Cloudflare** (já em uso — sem mudança) | — |
| Perfil local | `AWS_PROFILE=jalapao-aws` (bloqueado) | `gcloud` account `rafaloct@gmail.com` + projeto dedicado `jalapao-monitor` (criar) ou `tds-app-ipex` (reusar) | Decisão §3 |

---

## 2. Fases de migração (inalteradas)

Mesmas fases do plano AWS §7.1 — Fase 0 fundação desacoplada, Fase 1 sombra ≥14 dias `DLQ=0` + paridade 100% + reconciliação reversa testada, Fase 2 piloto 1 atrativo, Fase 3 cutover + soak 30d com PocketBase read-only. Os critérios Go/No-Go são os mesmos; apenas os nomes de serviço trocam conforme o mapa acima.

## 3. Decisões novas específicas GCP

| # | Decisão | Recomendação |
|---|---|---|
| **GCP-0** | **Projeto dedicado vs reusar `tds-app-ipex`** | **RESOLVIDA (2026-12-07):** projeto dedicado `jalapao-monitor-v2` criado pelo mantenedor; billing vinculado à conta `0146E5-D0A292-09A567` (`mentosca`); APIs do pipeline habilitadas (run, pubsub, cloudfunctions, cloudbuild, firestore, cloudscheduler, cloudkms, monitoring, logging, identitytoolkit, firebase, billingbudgets, eventarc, artifactregistry). |
| **GCP-AUTH** | `gcloud auth` do mantenedor | **RESOLVIDA:** `rafaloct@gmail.com` autenticada; default project `jalapao-monitor-v2` |
| **GCP-ORG** | Service accounts por função | `sa-ingest@`, `sa-monitor@`, `sa-hub@` — nunca chave de usuário em CI (mesma regra "credencial de prod fora da EC2-dev") |
| **GCP-COST** | Teto financeiro | Budget `jalapao-monitor-monthly` US$ 32 (paridade com estimativa Fase 1A AWS — GCP tende a ficar abaixo pelos free tiers maiores) |

## 4. Estimativa de custo GCP Fase 1A (referência, `southamerica-east1`)

| Serviço | Uso estimado | Custo/mês |
|---|---|---:|
| Cloud Run (API + SSR Hub) | ~500k req/mês | ~US$ 2–8 |
| Pub/Sub (ingest + DLQ + alerts) | ~300k msgs | ~US$ 0 (free 10 GB) |
| Cloud Functions gen2 | ~300k inv | ~US$ 0 (free 2M) |
| Firestore Native + PITR | ~2 GB, ~500k ops | ~US$ 1–4 |
| GCS (WORM + watch + analytics ~25 GB) | Standard + retention | ~US$ 1 |
| Cloud KMS (3 chaves: voucher/vault/ops) | key versions + ops | ~US$ 1–2 |
| Identity Platform | <500 MAU | ~US$ 0 (free 50k) |
| Firebase Hosting | ~50 GB egress BR | ~US$ 5–10 |
| Cloud Scheduler + Monitoring + Logging | 3 jobs + alertas + 30d logs | ~US$ 1–3 |
| Contingência ~15% | pico julho | ~US$ 2–4 |
| **TOTAL** | | **~US$ 13–32/mês** — ≤ teto da Fase 1A AWS |

## 5. Fila reescrita (AWS-3..6 → GCP)

Os itens `#manual` `AWS-3`, `AWS-4`, `AWS-5`, `AWS-6` são substituídos por `GCP-3`..`GCP-6` com mesma semântica; `CLPI-WORM-01` mantém-se (a decisão jurídica de retenção irreversível independe da nuvem — vira GCS Bucket Lock). Desbloqueio prático: o único pré-requisito humano passa a ser `gcloud auth login` + projeto/billing — não mais a cadeia de políticas IAM.

---

## Referências

- [`AWS-SA-EAST-1.md`](AWS-SA-EAST-1.md) — plano original SUPERSEDED; invariants normativos, tenants, RBAC, fases e gates permanecem válidos salvo contradição explícita aqui.
- [`../operations/DOKPLOY_RUNBOOK.md`](../operations/DOKPLOY_RUNBOOK.md), [`../operations/ENVIRONMENTS.md`](../operations/ENVIRONMENTS.md) — baseline VPS/Dokploy que permanece fonte oficial até o cutover.
- `ops/aws/` — IaC + lambdas existentes a portar para `ops/gcp/`.
