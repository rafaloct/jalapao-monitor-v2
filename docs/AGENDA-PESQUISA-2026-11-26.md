# Jalapão Monitor v2 — Itens Prioritários 2026 para `FILA-AUTO-DESENVOLVIMENTO.md`

> Derivado da execução da agenda de pesquisa técnica em **2026-11-26**. Compatível com `loop-devin.sh` / `loop-agy.sh` (1ª `- [ ]` Pendente, ignora `#manual`, respeita `Depends on:` no merge-train).

---

## Pendentes (Autônomos)

- [ ] **SYNC-01 — Migrar outbox transacional do Hive para Drift (SQLite WAL) e aplicar Full Jitter no `SyncService`**
  - **Âncoras:** `pubspec.yaml`, `lib/services/sync_service.dart`, `lib/providers/place_provider.dart`, `lib/providers/visit_provider.dart`, `test/`
  - **Por que agora:** Hive não oferece transações ACID multi-tabela e apresenta crashes por OOM em compactação em dispositivos Android mais antigos ([FlutterDev Postmortem](https://www.reddit.com/r/FlutterDev/comments/1qnihh3/production_postmortem_why_i_removed_hive_getx_and/)); `Timer.periodic(30s)` sem jitter gera *thundering herd* na reconexão simultânea de tablets ([AWS Exponential Backoff and Jitter](https://aws.amazon.com/blogs/architecture/exponential-backoff-and-jitter/)).
  - **Escopo:**
    - Introduzir [Drift (SQLite)](https://pub.dev/packages/drift) em isolate dedicado com `PRAGMA journal_mode=WAL`, `PRAGMA synchronous=FULL` e `PRAGMA busy_timeout=5000` ([SQLite WAL](https://www.sqlite.org/wal.html)).
    - Gravar mutações de domínio (`visit`, `place_visit`, `manual_adjustment_event`) + entrada na tabela `outbox` (com `op_id` UUID v4/v7 via `Random.secure()`, eliminando `Random()` não criptográfico) na **mesma transação**.
    - Substituir `Timer.periodic(30s)` rígido por Exponential Backoff com **Full Jitter** (`base=2s`, `cap=180s`), jitter inicial de reconexão (`0–15s`), mutex *single-flight*, lotes de 50 eventos e filas priorizadas (P0 metadados vs P1 mídia), expondo contador de falhas em vez de apenas `debugPrint`.
  - **Critério de aceite:** Testes unitários e de integração validando atomicidade em crash simulado, ausência de duplicidade em flush concorrente, ordenação causal da outbox e ratchet CI (`flutter-analyze` / `dart-format` / `flutter-unit`) verde.

- [ ] **SEC-01 — Migrar `flutter_secure_storage` v10+ e substituir pacote `opentelemetry` depreciado**
  - **Âncoras:** `pubspec.yaml`, `android/app/src/main/AndroidManifest.xml`, `lib/services/`
  - **Por que agora:** `EncryptedSharedPreferences` foi descontinuado no [`flutter_secure_storage` v10+](https://pub.dev/packages/flutter_secure_storage) (exigindo migração explícita para evitar perda de sessão/JWKS em campo), e o pacote oficial [`opentelemetry`](https://pub.dev/packages/opentelemetry) no pub.dev foi marcado como *deprecated* em outubro de 2026.
  - **Escopo:**
    - Atualizar `flutter_secure_storage` habilitando `migrateOnAlgorithmChange: true`, `migrateWithBackup: true` e definindo `android:allowBackup="false"` no `AndroidManifest.xml` (prevenindo `InvalidKeyException`).
    - Avaliar/integrar [`dartastic_opentelemetry`](https://pub.dev/packages/dartastic_opentelemetry) (ou envelope OTLP/HTTP enxuto persistido na outbox SQLite) propagando `traceparent` W3C e `idempotency_key` para medir `server_received_at - occurred_at` (*sync freshness*).
  - **Critério de aceite:** Upgrade testado em emulador Android sem perda de credenciais/tokens existentes; build de staging e `lock_check.sh` passando em CI.

- [ ] **PRIV-01 — Substituir FNV-1a por HMAC-SHA256 com salt rotativo diário nas projeções externas**
  - **Âncoras:** `lib/models/ephemeral_group_code.dart`, `hub/src/lib/ephemeral-code.ts`, `test/`, `hub/tests/`
  - **Por que agora:** FNV-1a é hash não criptográfico ([IETF draft-eastlake-fnv-31](https://www.ietf.org/archive/id/draft-eastlake-fnv-31.html)), vulnerável a reversão trivial por tabela arco-íris em volumes baixos como fervedouros de 10 vagas (LGPD art. 6º, III e art. 13 §4º — [LGPD](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm)).
  - **Escopo:**
    - Manter `G-###` apenas como rótulo efêmero diário de operação na guarita e gerar identificadores de projeção pública/pesquisa via **HMAC-SHA256 com salt rotativo diário** (ou UUID v4 sem vínculo determinístico), alinhando app Dart e Hub TypeScript.
    - Aplicar agregação temporal (janelas de 30–60 min) na projeção pública para atrativos de baixa capacidade ([k-Anonymity — Sweeney](https://epic.org/wp-content/uploads/privacy/reidentification/Sweeney_Article.pdf)).
  - **Critério de aceite:** Testes cruzados Dart + Node confirmando paridade de geração, rotação diária de salt e ausência de timestamps exatos individuais na camada pública.

- [ ] **AWS-IDEM-01 — Implementar `IdempotencyLedger` no DynamoDB (TTL 7–30 dias) na ingestão da Fase 1 Sombra** (`Depends on: AWS-3`)
  - **Âncoras:** `ops/aws/shadow/`, `api/app/routers/commands.py`, `api/app/models.py`
  - **Por que agora:** A janela nativa de deduplicação do SQS FIFO dura apenas **5 minutos** ([AWS SQS FIFO](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/FIFO-queues-exactly-once-processing.html)), insuficiente para tablets offline por horas ou dias no Jalapão.
  - **Escopo:**
    - Integrar [Powertools for AWS Lambda — Idempotency](https://docs.powertools.aws.dev/lambda/python/latest/utilities/idempotency/) (ou `TransactWriteItems` gravando evento + chave na mesma transação) com `expires_after_seconds` entre 7 e 30 dias e validação explícita do timestamp `expiration` na leitura (pois o TTL do DynamoDB pode levar até 48h).
    - Ajustar `MessageGroupId` para `tenant#place#device_id` evitando *head-of-line blocking* em atrativos de pico e aplicar [Write Sharding](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/bp-partition-key-sharding.html) em chaves de agregação diária.
  - **Critério de aceite:** Teste de replay tardio (>5 min) retornando `duplicate` sem duplicar contagem no DynamoDB; payload adulterado com mesma chave retornando `422` conforme [IETF Idempotency-Key Draft-09](https://datatracker.ietf.org/doc/html/draft-ietf-httpapi-idempotency-key-header-09).

---

## Bloqueadas — exigem ação humana (`#manual`)

- [ ] **CLPI-WORM-01 `#manual` — Revisar política S3 Object Lock (`COMPLIANCE` 3.650d vs `GOVERNANCE` + cripto-shredding) antes do gate G7**
  - **Âncoras:** `ops/aws/foundation/main.tf`, `data/community_vault/vault_policy_v1.json`
  - **Por que agora:** Em modo `COMPLIANCE` por 10 anos, **nem o usuário root da conta AWS** pode apagar ou encurtar a retenção — a única saída diante de upload acidental de PII ou ordem judicial LGPD seria encerrar a conta AWS inteira ([AWS S3 Object Lock Docs](https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lock.html)).
  - **Ação humana:** Definir com assessoria jurídica/coordenação comunitária se o bucket WORM (ainda vazio, gate G7 pendente) usará `GOVERNANCE` com MFA/multi-aprovação para exceções legais ou `COMPLIANCE` restrito estritamente a atas coletivas sem PII individual + regra de Lifecycle para S3 Glacier após 90 dias (reduzindo custo de áudios em `sa-east-1`).

- [ ] **OPS-MDM-01 `#manual` — Provisionar Headwind MDM v6+ em Ubuntu 24.04 LTS para rollout OTA da frota**
  - **Âncoras:** `docs/operations/FLEET_UPDATE_POLICY.md`
  - **Por que agora:** O painel legado Headwind MDM v5 encerra suporte em **dezembro de 2026** ([Headwind MDM Download](https://h-mdm.com/download/)), e alternativas como Shorebird não atualizam código nativo nem possuem modo self-hosted ([Shorebird](https://shorebird.dev/)).
  - **Ação humana:** Subir instância self-hosted do Headwind MDM v6+ (Apache 2.0) em Ubuntu 24.04 LTS com canais por atrativo (`staging` → `piloto` → `frota`) para distribuição controlada de APKs fora da Play Store.
