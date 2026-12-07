# Plano de Arquitetura AWS (`sa-east-1`) — Jalapão Monitor v2

> **SUPERSEDED por [`GCP-SOUTHAMERICA-EAST1.md`](GCP-SOUTHAMERICA-EAST1.md)** (2026-12-07): a arquitetura alvo migrou para Google Cloud após bloqueio de permissões IAM na AWS (`AWS-3..6`). Este documento permanece como referência dos invariantes normativos, tenants, RBAC, fases de migração e gates — a implementação de serviços segue o mapa de equivalência do plano GCP.

- **Status:** `SUPERSEDED` — ver [`GCP-SOUTHAMERICA-EAST1.md`](GCP-SOUTHAMERICA-EAST1.md). **Não provisiona recursos**, não altera o schema PocketBase/Hive atual e não autoriza cutover de produção sem aprovação humana explícita dos gates listados na §10.
- **Tarefa:** `AWS-1` (`FILA-AUTO-DESENVOLVIMENTO.md`, frente `AUDITORIA-AWS`).
- **Dependência atendida:** `AUD-1` concluída em [`docs/research/NORMAS-VERIFICADAS-JALAPAO.md`](../research/NORMAS-VERIFICADAS-JALAPAO.md) (`commit 37180e1`), cujas **8 correções normativas vinculantes** governam integralmente a camada de Voucher/TTS, capacidades de carga, isenções e multi-tenancy deste plano.
- **Alinhamento no repositório:**
  - Auditoria técnica de origem: [`docs/audit/AUDITORIA-AWS-FAPT-2026-11-21.md`](../audit/AUDITORIA-AWS-FAPT-2026-11-21.md)
  - Arquitetura atual (baseline legado): [`docs/ARCHITECTURE.md`](../ARCHITECTURE.md) e [`docs/operations/DOKPLOY_RUNBOOK.md`](../operations/DOKPLOY_RUNBOOK.md)
  - ADR estrutural anterior: [`docs/adr/0001-authoritative-backend.md`](../adr/0001-authoritative-backend.md) (`PROPOSED`, ver reconciliação em §1.2)
  - Segurança e acesso: [`docs/security/ACCESS_MATRIX.md`](../security/ACCESS_MATRIX.md) (`APROVADO`), [`docs/security/THREAT_MODEL.md`](../security/THREAT_MODEL.md) (`PROPOSED`), [`docs/security/RETENTION_POLICY.md`](../security/RETENTION_POLICY.md) (`DRAFT`)
  - Contratos já implementados na onda `AUD-2`..`AUD-5`: [`docs/contracts/community-clpi-vault.md`](../contracts/community-clpi-vault.md), [`data/community_vault/vault_policy_v1.json`](../../data/community_vault/vault_policy_v1.json), [`data/capacity/normative_capacities_v1.json`](../../data/capacity/normative_capacities_v1.json), [`docs/contracts/monitoring-session.md`](../contracts/monitoring-session.md), [`docs/TIMEZONE_POLICY.md`](../TIMEZONE_POLICY.md)

---

## 1. Contexto, Motivação e Reconciliação Arquitetural

### 1.1 Limitações da stack atual (VPS Dokploy + PocketBase single-node)

A topologia atual em produção e staging (`ops/dokploy/docker-compose.yml` no host ipex, PocketBase SQLite `:8090` + Hub Next.js `:3000`, conforme [`DOKPLOY_RUNBOOK.md`](../operations/DOKPLOY_RUNBOOK.md)) validou com sucesso a ergonomia de campo offline (piloto Fervedouro Beija-Flor, 06/09/2026: 16 grupos, 145 visitantes) e a operação inicial do Hub. Contudo, para ordenamento territorial oficial (prefeituras, Naturatins, UFT/NERUDS e comunidades quilombolas), ela apresenta cinco limites estruturais:

1. **Contenção de escrita em SQLite sob rajadas offline:** quando dezenas de tablets descarregam filas locais simultaneamente ao recuperar sinal Starlink/Wi-Fi em pico de temporada (julho — 53.966+ visitantes/ano no PEJ), o banco single-node sofre contenção de escrita e risco de saturação do host (precedente observado no restore drill de 2026-11-21: load 99–180 e HTTP 524 no proxy).
2. **Polling contínuo de 30 segundos:** tanto o `SyncService` do app quanto a leitura do Hub dependem de ciclos periódicos de 30s, gerando tráfego ocioso e janela de duplicidade multi-tablet.
3. **Ausência de WORM hardware/cloud para cartografia social:** o volume `pb_data` coabita no mesmo host que dados operacionais; a cartografia social quilombola (21 marcos da ASCOFAGAITA, `pontos_mapa_falado.geojson`, áudios, TCLEs e limites fundiários FCP/INCRA) exige isolamento criptográfico e imutabilidade jurídica (`S3 Object Lock COMPLIANCE`).
4. **Camada de Voucher/TTS e RBAC institucional:** o marco legal verificado em [`NORMAS-VERIFICADAS-JALAPAO.md`](../research/NORMAS-VERIFICADAS-JALAPAO.md) exige validação offline de vouchers sem coleta de CPF, separação rigorosa entre poder de polícia e agente arrecadador, veto comunitário CLPI e isolamento por município (`tenant_id`).
5. **Governança de dados e residência no Brasil:** operação institucional sob LGPD (Lei nº 13.709/2018) e Governo Digital (Lei nº 14.129/2021) demanda residência em região brasileira (`sa-east-1`, São Paulo), trilha append-only imutável, KMS dedicado e backups automatizados com PITR.

### 1.2 Reconciliação explícita com a ADR 0001 (offline-first vs. backend autoritativo)

A [`ADR 0001`](../adr/0001-authoritative-backend.md) (`PROPOSED`, Issue #2) propôs um cliente sem banco local durável, reconhecendo explicitamente em sua §4.2 que, se a realidade de campo exigir sobreviver a interrupções prolongadas e reinícios sem rede, uma **exceção nomeada de fila local delimitada (outbox)** precisa ser formalizada.

Após o piloto em campo (06/09/2026) e a verificação normativa da `AUD-1`, este plano registra a síntese recomendada para aprovação humana:

- **Preservar operação 100% offline no tablet (obrigação operacional e normativa):** o **Decreto Municipal de Mateiros nº 131/2019 (art. 5º, §§1º–5º)** — referenciado pela **IN Naturatins nº 02/2024 (art. 2º)** — consagra a validação offline via aplicativo Android/iOS com envio diário posterior. A ausência de cobertura 4G em fervedouros, prainhas e trilhas torna inviável exigir conexão contínua para registrar chegada/saída.
- **Preservar a autoridade do servidor e a UX honesta da ADR 0001:** o store local no Flutter atua exclusivamente como **outbox durável idempotente** (Hive atual preservado até migração controlada; cada evento nasce com `idempotency_key` UUID v4 e chave natural consultável). A UI continua exibindo explicitamente o estado `Sync: Pendente no tablet` versus `Confirmado no servidor` — nenhum evento pendente é promovido a dado oficial do Hub/SEDEMATUR antes do ACK (`applied | duplicate`) do backend AWS.
- **Invariantes preservados sem exceção:** timestamps sempre em **UTC** no backend e exibição em **BRT (`America/Sao_Paulo`)** via `hub/src/lib/tz.ts` ([`TIMEZONE_POLICY.md`](../TIMEZONE_POLICY.md)); contratos canônicos de eventos intactos ([`docs/contracts/monitoring-session.md`](../contracts/monitoring-session.md)); separação absoluta entre **limite operacional** e **capacidade de suporte ambiental** (Código Florestal art. 4º, IV/XI); zero coleta de CPF/nome civil na contagem (`AUD-3`, códigos efêmeros `G-###`).

---

## 2. Visão Geral — Arquitetura AWS em 4 Camadas (`sa-east-1`)

Toda a infraestrutura operacional e o cofre comunitário residem exclusivamente na região **AWS `sa-east-1` (São Paulo, Brasil)**, atendendo residência de dados, baixa latência para o Tocantins e conformidade com LGPD e Lei nº 14.129/2021.

```mermaid
flowchart TB
    subgraph L1["Camada 1 — Campo Offline (Tablets Android / Flutter)"]
        APP["App Flutter (Hive/Outbox Idempotente)\nAlto contraste · Códigos G-### · Ajustes Auditáveis"]
        QR["Validador QR Offline\nChave Pública ECDSA (AWS KMS kid)\nZERO CPF / ZERO Nome Civil"]
        APP --- QR
    end

    subgraph L2["Camada 2 — Ingestão Idempotente & Vigilância (sa-east-1)"]
        APIGW["API Gateway HTTP API\nTLS 1.3 · JWT Cognito · Rate Limit"]
        SQS["SQS FIFO\nMessageGroupId: tenant#place\nDedup: idempotency_key"]
        DLQ["SQS DLQ + Alarme CloudWatch"]
        L_ING["Lambda Ingestão Idempotente (ARM64)\nValida IN 02/2024 · CLPI · Audit Trail"]
        EVB["EventBridge Scheduler (Semanal)"]
        L_DELTA["Lambda Python monitor_delta.py\nBarco Digital · DOE-TO · Portais"]
        SNS["Amazon SNS\nAlertas Normativos → Hub/E-mail"]
        APIGW --> SQS --> L_ING
        SQS -.falha persistente.-> DLQ
        EVB --> L_DELTA --> SNS
    end

    subgraph L3["Camada 3 — Persistência Segregada (sa-east-1)"]
        DDB["Fase 1A: DynamoDB On-Demand + PITR\nAppend-Only Events · NormativeCapacities\nMulti-tenant (tenant_id)"]
        PG["Fase 1B (opcional): RDS PostgreSQL + PostGIS\nRLS por tenant · PEJ / APA / CAR / APP 50m"]
        KMS_V["AWS KMS\nChave Assimétrica ECDSA (Voucher/TTS)"]
        S3_WORM["S3 Object Lock WORM (COMPLIANCE 10 anos)\njalapao-clpi-worm-sa-east-1\nSSE-KMS dedicado · 21 marcos ASCOFAGAITA\npontos_mapa_falado.geojson · Áudios · TCLEs"]
        S3_AN["Fase 2/H3: S3 Parquet (Anonimizado)\n+ Athena + Lambda Container XGBoost"]
        L_ING --> DDB
        L_ING -.Fase 1B.-> PG
        L_DELTA --> S3_AN
    end

    subgraph L4["Camada 4 — Hub Web, Identidade & Governança"]
        COG["Amazon Cognito User Pools\nRBAC 6 Papéis + MFA Privilegiado"]
        CF["Amplify Hosting / CloudFront (HTTPS)\nHub Next.js · BRT America/Sao_Paulo\nTrava Ecológica AUD-4 (<80% · active · CLPI)"]
        TV["Projeção Pública Sanitizada\nDisplay TV / Lista Áreas Controladas"]
        COG --- APIGW
        COG --- CF
        DDB --> CF
        DDB --> TV
        S3_WORM -.Acesso restrito CLPI\nlideranca_comunitaria / coord.-> COG
    end

    APP --"Lote HTTPS (ao recuperar 4G/Starlink)\nSubstitui polling 30s"--> APIGW
    KMS_V -.sync periódica da chave pública.-> QR
```

### 2.1 Comparativo direto: Stack Atual (VPS/Dokploy) vs. Arquitetura Alvo AWS (`sa-east-1`)

| Camada / Capacidade | Stack Atual (VPS/Dokploy) | Arquitetura Alvo AWS (`sa-east-1`) | Ganho Direto para o Jalapão Monitor |
|---|---|---|---|
| **Campo & Sync Offline** | Flutter + Hive + REST PocketBase + polling 30s | Flutter + Outbox idempotente (UUID v4) + envio em lote para API Gateway + SQS FIFO + Lambda | Absorve rajadas de 50+ tablets após reconexão Starlink/Wi-Fi sem travar escrita; elimina polling ocioso de 30s; gera recibo diário assinado à SEDEMATUR (Dec. 131/2019). |
| **Validação de Voucher / TTS** | Inexistente no protótipo | AWS KMS (chave assimétrica ECDSA P-256) + verificação offline de QR no Flutter (sem CPF) | Valida bilhetes físicos/digitais e 7 isenções legais (LC 003/2026 + Dec. 099/2026) sem internet, sem coletar CPF ou nome, sob feature flag (`tts_enforcement_enabled=false` em 2026). |
| **Dados Operacionais & Geo** | SQLite único (`pb_data`) | DynamoDB On-Demand + PITR (Fase 1A) ou RDS PostgreSQL + PostGIS (Fase 1B) | Trilha append-only imutável para ajustes manuais (`AUD-3`); tabela normativa versionada (`AUD-2`); PostGIS cruza limites PEJ, APA, CAR e APPs de veredas/nascentes (50 m). |
| **Cartografia Social & CLPI** | Mesmo ecossistema / manifest segregado local (`AUD-5`) | S3 dedicado `jalapao-clpi-worm-sa-east-1` com Object Lock (`COMPLIANCE`, 3.650d) + `SSE-KMS` exclusivo | Isolamento criptográfico e imutabilidade probatória para FCP/INCRA sobre os 21 marcos ASCOFAGAITA, `pontos_mapa_falado.geojson`, áudios e TCLEs; zero vazamento para camada pública. |
| **Identidade & RBAC** | Contas PocketBase simples (`role` básico) + senha Hub | Amazon Cognito User Pools (6 papéis institucionais + MFA obrigatório para papéis críticos) | Separa poder de polícia (`fiscal_poder_policia`) de `agente_arrecadador`, condutor (`condutor_guia`), `operador_atrativo`, veto comunitário (`lideranca_comunitaria`) e `coordenador_pesquisa`. |
| **Vigilância Normativa** | Manual / script local (`monitor_delta.py` planejado) | EventBridge Scheduler + Lambda Python + S3 versionado + SNS | Roda semanalmente (< US$ 1/mês) e alerta no Hub quando Mateiros, DOE-TO ou COMURJA publicarem novo decreto/IN. |
| **Hub Web & IA Preditiva** | Next.js em contêiner Dokploy; sem camada analítica | Amplify Hosting / CloudFront + S3 Parquet + Athena + Lambda Container (XGBoost/RF em lote) | Baixa latência no Tocantins; relatórios automáticos MTur (Mapa do Turismo); previsões D+1/D+7 em lote com trava ética `AUD-4`, sem pagar GPU 24/7. |

---

## 3. Detalhamento Técnico das 4 Camadas

### 3.1 Camada 1 — Campo Offline (Flutter) e Validação Criptográfica de Voucher/TTS

#### Preservação da ergonomia validada em campo
Nenhuma evolução para a AWS pode degradar os quatro acertos comprovados nas telas do protótipo v2 e no piloto do Fervedouro Beija-Flor:
- Fluxo em dois passos (`1. Fila de Espera` → `2. Na Água`) com alto contraste sob sol forte, alvos de toque ≥ 48 dp, botões rápidos (`1, 2, 4, 10`) e alerta de tempo excedido (`+3:15 CHAMAR SAÍDA`).
- Encerramento estimado de grupos sem check-out (>4h) evitando "grupos zumbis".
- Códigos efêmeros `G-###` (`AUD-3`) e ajustes manuais exclusivamente via evento imutável com motivo obrigatório (`manual_adjustment_events`).
- Visibilidade explícita de pendência de sincronização (`1 pend.` / `Sync: Pendente no tablet`).

#### Arquitetura de validação offline de QR Voucher/TTS via AWS KMS (ECDSA sem CPF)

Para atender simultaneamente o **Decreto Mateiros nº 131/2019** (validação offline via app), a **IN Naturatins nº 02/2024** (art. 2º, §4º — validação eletrônica por guia/condutor), a **LC nº 003/2026** e o **Decreto nº 099/2026** (art. 7º e art. 16 — bilhete com ID único + QR Code e minimização LGPD):

1. **Emissão (lado servidor / emissor credenciado):**
   - A chave privada reside exclusivamente em HSM do **AWS KMS** (`KeySpec = ECC_NIST_P256`, `KeyUsage = SIGN_VERIFY`, algoritmo `ECDSA_SHA_256`). A chave privada jamais é exportada.
   - Ao emitir um voucher/ticket TTS, o backend assina um token compacto (JWS compacto ou CBOR/COSE) contendo **apenas metadados operacionais mínimos — zero CPF, zero RG, zero nome civil**:

```json
{
  "v": 1,
  "kid": "kms-sa-east-1-mateiros-2027q1",
  "tid": "mateiros",
  "jti": "tkt_01JXYZ8A9B2C3D4E5F6G7H8J9K",
  "cat": "tts_isento",
  "pax": 4,
  "ex": "estudante_excursao",
  "cycle_days": 8,
  "iat": 1798761600,
  "exp": 1801353600
}
```

2. **Distribuição da chave pública (sem segredo no APK):**
   - O endpoint público `GET /v1/keys/jwks.json` (servido via CloudFront com cache longo e HTTPS obrigatório) publica o conjunto de chaves públicas (`kms:GetPublicKey`) identificadas por `kid`, mantendo simultaneamente a chave vigente e a anterior durante rotação programada (janela mínima de 30 dias).
   - O app Flutter armazena o JWKS em cache local criptografado e verifica a assinatura ECDSA 100% offline no dispositivo ao ler o QR Code.

3. **Ciclo de 8 dias e anti-fraude offline (LC 003/2026 art. 153 / Dec. 099/2026 art. 5º):**
   - O ciclo de validade da TTS é de **até 8 dias consecutivos contados do primeiro acesso em área controlada** (não da data de compra).
   - Na primeira leitura offline em um atrativo ou `barreira_controle`, o app grava o evento `voucher.validated` no outbox com `jti`, `first_access_at` (UTC), `place_id`, `device_id`, `guide_credential_id` (quando aplicável) e `ex` (isenção anonimizada).
   - No servidor (Camada 2), a Lambda consolida o `first_access_at` canônico do `jti` e detecta uso após `first_access_at + 8d` ou duplicidade anômala em múltiplos postos — gerando alerta de auditoria para `fiscal_poder_policia`, **sem bloquear a operação de campo offline**.

4. **Regras normativas vinculantes herdadas de `AUD-1` ([`NORMAS-VERIFICADAS-JALAPAO.md`](../research/NORMAS-VERIFICADAS-JALAPAO.md)):**
   - **Feature flag de exigibilidade tributária (`tts_enforcement_enabled`):** nasce `false` para todos os tenants em 2026. Para `mateiros`, só pode ser habilitada por ato administrativo humano (`#manual`) após cumprimento cumulativo das **3 condições** da LC 003/2026 (art. 3º) e do Decreto 099/2026 (art. 18): (i) vigência tributária em **01/01/2027** (anterioridades anual + nonagesimal), (ii) implantação formal da estrutura administrativa e lista oficial de áreas controladas (Dec. 099/2026 art. 3º, §3º), e (iii) **levantamento/compatibilidade com a decisão judicial no Processo TJTO nº `0000376-88.2026.8.27.2736`** (Atureja × Município de Mateiros, acompanhamento MPF).
   - **Proibição absoluta de bloqueio de livre trânsito (Dec. 099/2026 art. 11, §2º):** o app e as barreiras (`barreira_controle`) **nunca** impedem livre trânsito em via pública nem impõem sanção política por inadimplemento tributário. Inadimplência ou ausência de ticket gera apenas registro informativo/notificação administrativa; bloqueio de entrada só é admitido por **capacidade de suporte, segurança ou proteção ambiental**.
   - **Exatamente os 7 incisos legais de isenção (LC 003/2026 art. 152, §5º; Dec. 099/2026 art. 9º):** o enum anonimizado no app, API e banco suporta exclusivamente os 7 incisos verificados (além de `none` para pagante) — vedada coleta de laudo/documento excessivo (art. 9º, §§1º–2º) e vedada categoria inexistente ("servidor"):
     1. `morador` — moradores e domiciliados em Mateiros (inciso I)
     2. `estudante_excursao` — estudantes em excursão educativa acadêmica/científica (inciso II)
     3. `menor_10` — crianças até 10 anos (inciso III)
     4. `idoso_65_mais` — idosos a partir de 65 anos (inciso IV)
     5. `guia_em_servico` — guias de turismo credenciados em exercício profissional (inciso V)
     6. `transito_trabalho_sem_visitacao` — pessoas em trânsito ou exclusivamente a trabalho sem visitação a área controlada (inciso VI)
     7. `pcd` — pessoas com deficiência (física, intelectual, visual, auditiva, múltipla, Síndrome de Down e cadeirantes — inciso VII)
   - **Credenciamento de condutor, limite de grupo e isenção quilombola:**
     - `max_pax_per_guide` é parametrizado por atrativo/jurisdição na tabela normativa: **10 pessoas/condutor** nos atrativos municipais de Mateiros (Lei 174/2019 art. 1º, §3º, mantido pela Lei 005/2025) e **12 pessoas/condutor** no PEJ (IN Naturatins nº 02/2024 art. 4º, recomendando alerta preventivo a partir de 10 dado o lapso textual `"12 (dez)"`).
     - **Isenção expressa de CADASTUR (IN SECTUR-TO nº 002/2022, art. 2º, parágrafo único):** o campo `cadastur_number` é estritamente opcional e **nunca bloqueante** para condutores locais e para as Associações Quilombolas de **Mumbuca, Rio Novo, Carrapato, Boa Esperança, Prata** e **ASCOFAGAITA** (exigindo apenas autorização ambiental do Naturatins quando aplicável).
   - **Desacoplamento de portais externos instáveis:** os portais citados no Dec. 131/2019 (`jalapao-to.com.br` — `NXDOMAIN` em 22/11/2026) e na IN SECTUR-TO 002/2022 (`voucherturistico.com.br` — *timeout* em 22/11/2026) são tratados como **conectores opcionais assíncronos** (webhook/API adaptadora), nunca como dependência síncrona no caminho crítico de campo.
   - **Recibo diário assinado em lote à SEDEMATUR (Dec. 131/2019 art. 5º):** ao final do dia (ou na descarga do outbox), a API emite um comprovante estatístico agregado em lote (com `batch_id`, contagem por atrativo/isenção, hash SHA-256 e assinatura KMS) sem reproduzir a coleta nominal da Lei 154/2017 art. 2º, §3º (incompatível com LGPD art. 6º, III).

---

### 3.2 Camada 2 — Ingestão Idempotente (API Gateway HTTP API + SQS FIFO + Lambda) e Vigilância Normativa

#### Substituição do polling de 30 segundos por ingestão orientada a eventos
- **Endpoint de entrada (`Amazon API Gateway HTTP API`):**
  - Somente HTTPS (TLS 1.2+/1.3); JWT Authorizer nativo validando tokens do **Amazon Cognito** (`tenant_id`, `role`, `device_id` nos claims).
  - Throttling configurável por rota e por dispositivo para mitigar DoS (`THREAT_MODEL.md` §3.2).
  - Contrato aderente ao envelope canônico de [`docs/contracts/monitoring-session.md`](../contracts/monitoring-session.md): `POST /v1/commands` (unitário) e `POST /v1/commands/batch` (descarga do outbox offline de até 100 comandos por requisição), além de `GET /v1/commands/{idempotency_key}` e consultas por chave natural (cenários F3/F4 da ADR 0001).
- **Buffer e ordenação causal (`Amazon SQS FIFO`):**
  - `MessageGroupId = "{tenant_id}#{place_id}"` preserva a ordem estrita de chegada → entrada → saída → ajuste manual dentro de cada atrativo, permitindo paralelismo total entre atrativos diferentes.
  - `MessageDeduplicationId = "{idempotency_key}"` provê primeira linha de deduplicação nativa (janela de 5 minutos) sem carga no banco.
  - **Dead-Letter Queue (`jalapao-ingest-dlq.fifo`):** `maxReceiveCount = 5` com alarme CloudWatch imediato (`ApproximateNumberOfMessagesVisible > 0`) — nenhum evento de campo é descartado silenciosamente.
- **Processador Idempotente (`AWS Lambda`, runtime Python 3.12 ou Node.js 20 em arquitetura `arm64`/Graviton2):**
  - Segunda linha de idempotência persistente em `IdempotencyLedger` (transação condicional no DynamoDB com TTL operacional configurável) para cobrir reenvios após dias offline (>5 min da janela SQS).
  - Valida invariantes de domínio antes de persistir:
    - Conformidade com [`normative_capacities_v1.json`](../../data/capacity/normative_capacities_v1.json) (ex.: IN Naturatins 02/2024 — Dunas 600/dia = 200 manhã + 400 tarde; Serra do Espírito Santo 250/dia; ≤15% desacompanhados).
    - Rejeição de PII livre em rótulos de grupo (exigência de código efêmero `G-###` — `AUD-3`).
    - Motivo obrigatório e gravação append-only em `manual_adjustment_events` (`AUD-3`).
    - Gate CLPI obrigatório em transições `pending -> active` (`AUD-5`).
  - Atualiza projeções de leitura (`CurrentState` e feed público sanitizado) e dispara notificação realtime ao Hub (via API Gateway WebSocket / SSE leve), eliminando o polling contínuo de 30s.

#### Pipeline semanal de Vigilância Normativa (`monitor_delta.py`)
- **Orquestração:** `Amazon EventBridge Scheduler` (cron semanal, ex.: segundas-feiras 09:00 UTC / 06:00 BRT) invoca `AWS Lambda` (Python 3.12, `arm64`, memória 256 MB, timeout 120s).
- **Fontes monitoradas (verificadas em `AUD-1`):** API Barco Digital de Mateiros (`api-pmmateiros.barcodigital.com.br`), DOE-TO (`diariooficial.to.gov.br`), portais oficiais de São Félix do Tocantins, Lizarda, Dianópolis e Aurora do Tocantins.
- **Persistência e alerta:** grava snapshots versionados e diffs JSON/Markdown no bucket S3 `jalapao-normative-watch-sa-east-1` (versionamento habilitado, criptografia SSE-S3/KMS, sem PII) e publica em tópico **Amazon SNS** (`jalapao-normative-alerts`) consumido por e-mail da coordenação e feed de alertas do Hub.
- **Custo estimado:** **< US$ 1,00/mês** (4–8 execuções/mês dentro do free tier permanente de Lambda/EventBridge/SNS + poucos MB em S3).

---

### 3.3 Camada 3 — Persistência Segregada (Operacional/Geo vs. Cofre WORM CLPI)

#### Princípio arquitetural: separação física de domínios
> *"Misturar restaurante privado, fiscalização tributária municipal e cartografia social quilombola no mesmo banco single-node é o caminho mais curto para repetir a rejeição das tentativas de 2018, 2021 e junho de 2026."* — [`AUDITORIA-AWS-FAPT-2026-11-21.md`](../audit/AUDITORIA-AWS-FAPT-2026-11-21.md)

Na AWS `sa-east-1`, a persistência é particionada em **três domínios físicos independentes** com chaves KMS e políticas IAM distintas:

#### 3.3.1 Domínio Operacional e Normativo — Fase 1A (DynamoDB On-Demand) vs. Fase 1B (RDS PostgreSQL + PostGIS)

- **Fase 1A — `Amazon DynamoDB` (On-Demand + PITR — Recomendada para o Piloto):**
  - Custo estritamente proporcional ao uso (sazonalidade alta + operação 08h–18h BRT).
  - **Append-only por desenho:** eventos de visitação (`visit.*`, `queue.*`), ajustes manuais (`manual_adjustment_events`), validações de voucher (`voucher.validated`) e deliberações CLPI (`community_approvals`) só aceitam `PutItem` com condição `attribute_not_exists(PK)` — políticas IAM da Lambda de ingestão **não concedem `dynamodb:DeleteItem` nem `dynamodb:UpdateItem`** sobre as tabelas de trilha auditável.
  - **Tabela normativa versionada (`NormativeCapacities`):** replica o contrato `AUD-2` ([`normative_capacities_v1.json`](../../data/capacity/normative_capacities_v1.json)) com `capacity_instantaneous`, `capacity_daily`, `capacity_shifts` (manhã/tarde), `source_norm`, `capacity_status` (`normativa_vigente | licenca_ambiental | estimativa_operacional`), `managing_authority`, `uc_regime` (SNUC art. 11/15), `max_pax_per_guide` e `effective_from`.
  - **Multi-tenancy nativo (`tenant_id`):** todas as partições iniciam com `TENANT#{tenant_id}#...`, impedindo vazamento cross-município e permitindo perfis regulatórios independentes (ver §3.3.4).

- **Fase 1B — `Amazon RDS PostgreSQL 16 + PostGIS` (Evolução Geoespacial):**
  - Ativada quando o projeto precisar de consultas espaciais nativas (ex.: cruzamento automático de pontos coletados em campo com polígonos oficiais do **PEJ — Lei 1.203/2001**, **APA Jalapão**, **CAR** e faixas de **APP de 50 metros** em veredas e nascentes — **Código Florestal, Lei nº 12.651/2012, art. 4º, IV e XI**).
  - Instância inicial enxuta `db.t4g.micro` (ARM64, 2 vCPU, 1 GB RAM, gp3 20 GB, backup automatizado 14 dias, criptografia KMS, sub-rede privada).
  - **Row-Level Security (RLS)** habilitada em todas as tabelas multi-tenant (`tenant_id = current_setting('app.tenant_id')`) + triggers `BEFORE UPDATE OR DELETE` bloqueando mutação em tabelas de auditoria.

#### 3.3.2 Domínio Comunitário — Cofre WORM ASCOFAGAITA / CLPI (`S3 Object Lock COMPLIANCE`)

Alinhado 1:1 ao contrato já implementado em `AUD-5` ([`docs/contracts/community-clpi-vault.md`](../contracts/community-clpi-vault.md) e [`data/community_vault/vault_policy_v1.json`](../../data/community_vault/vault_policy_v1.json)), pronto para provisionamento desacoplado em `AWS-2`:

| Parâmetro | Especificação Obrigatória (`sa-east-1`) | Fundamento Legal / Contratual |
|---|---|---|
| **Nome / Prefixo** | `jalapao-clpi-worm-sa-east-1` (ou sufixo de conta) | Segregação física da camada pública (`AUD-5`) |
| **Acesso Público** | `BlockPublicAccess` = 100% ativo (todas as 4 flags `true`) | LGPD art. 11 (dados sensíveis de comunidades tradicionais) |
| **Versionamento** | `Enabled` (obrigatório para Object Lock) | Integridade histórica de versões |
| **Object Lock (WORM)** | Modo **`COMPLIANCE`**, retenção padrão **`3650` dias (10 anos)** | Lastro probatório imutável para FCP/INCRA e atas CLPI (nem o usuário root pode apagar antes do prazo) |
| **Criptografia** | **`SSE-KMS`** com chave gerenciada exclusiva `alias/jalapao-clpi-community-vault` | Isolamento criptográfico: comprometer a chave operacional não decifra o cofre comunitário |
| **Layout de chaves** | `{association_id}/geojson/{version}/pontos_mapa_falado.geojson`, `.../audios/{year}/`, `.../tcles/{year}/`, `.../atas-clpi/{year}/`, `.../fundiario/{year}/`, `.../manifests/{year}/` | Contrato `vault_policy_v1.json` (cobre os 21 marcos ASCOFAGAITA, Povoado do Prata, Mumbuca, Rio Novo, Carrapato, Boa Esperança) |
| **Projeção Pública** | **PROIBIDA** para ativos brutos (`public_export_allowed = false`); projeção de atrativos autorizados exige sanitização (`sanitizeCommunityGeoJsonForPublicLayer`) + aprovação CLPI registrada | Convenção 169 OIT · Lei nº 15.180/2025 art. 2º, VIII e art. 3º, II |

#### 3.3.3 Domínio Analítico e IA Preditiva (Horizonte 3 — S3 Parquet + Athena + Lambda Container)

- Bucket separado `jalapao-analytics-sa-east-1` recebendo apenas séries **anonimizadas e agregadas** (LGPD art. 12; Lei nº 14.129/2021 art. 29, §1º — formato aberto legível por máquina, sem PII e sem ativos do cofre CLPI).
- `Amazon Athena` (pay-per-query, ~US$ 5/TB escaneado — custo residual com Parquet particionado) gera relatórios periódicos para o **Mapa do Turismo Brasileiro (MTur)**, UFT/NERUDS e conselhos municipais (COMTUR/COMURJA).
- **IA em lote com trava ética:** treinamento e inferência D+1/D+7 em **AWS Lambda Container Image** (scikit-learn / Random Forest / XGBoost — 0 custo ocioso, sem GPU 24/7), condicionados a:
  1. Acúmulo prévio de baseline real limpo (sem ajustes manuais opacos — garantido por `AUD-3`).
  2. **Trava ética anti-concentração (`AUD-4`):** o motor preditivo e o Hub são tecnicamente proibidos de sugerir redirecionamento para atrativo acima de **80% da cota diária**, com `status != active`, sem aprovação CLPI ou sem viabilidade de deslocamento em estrada 4x4 real.
  3. **Natureza consultiva:** recomendações de redistribuição são apoio à decisão humana, nunca decisão automatizada sobre pessoas ou fechamento automático de acesso (`AGENTS.md` / LGPD art. 20).

#### 3.3.4 Perfis Multi-Tenant (`tenant_id`) conforme verificação `AUD-1`

| `tenant_id` | Esfera / Base Legal Verificada (`AUD-1`) | Modo Operacional na Arquitetura AWS | Flags & Restrições Obrigatórias |
|---|---|---|---|
| `mateiros` | Lei 154/2017 · Dec. 131/2019 · Lei 174/2019 (c/ Lei 005/2025) · LC 003/2026 · Dec. 099/2026 | `voucher_tts_staged` (monitoramento + barreira + preparo TTS/Voucher) | `tts_enforcement_enabled=false` até `2027-01-01` + liberação TJTO (`0000376-88.2026.8.27.2736`) + estrutura + lista de áreas controladas; `max_pax_per_guide=10`; 7 isenções exatas; proibido bloquear via pública (art. 11, §2º). |
| `pej_naturatins` | Lei Est. 1.203/2001 · **IN Naturatins nº 02/2024** · IN SECTUR-TO nº 002/2022 | `uc_protecao_integral` (Dunas 600/dia = 200M+400T; Serra 250/dia) | `max_pax_per_guide=12` (alerta preventivo em 10); cota desacompanhados ≤ 15%/turno; isenção de CADASTUR para associações quilombolas e condutores locais. |
| `sao_felix` | Leis 294/2021 e 349/2026 (íntegra pendente via e-SIC) · Povoado do Prata | `participatory_no_fee` (monitoramento participativo sem taxa) | `tts_enforcement_enabled=false` permanente até verificação da íntegra legal; CLPI obrigatório com Associação Quilombola do Povoado do Prata. |
| `lizarda` | Decretos nº 025, 026 e 027/2026 | `cadtur_fiscalizacao_sem_taxa` | Suporte a CADTUR, autorização municipal do atrativo e leitura de fiscalização (`fiscal_poder_policia`); sem cobrança nem voucher. |
| `dianopolis` | Lei Municipal nº 1.558/2023 | `voucher_issqn_fumtur_pgat` | Modelo fiscal próprio (ISSQN 3% + FUMTUR 1%, 5 vias, PGAT, Estudo de Capacidade, 50% desconto moradores, tipo `praia_fluvial`). |
| `aurora` | Dec. 068/2026 (COMTUR paritário) + Dec. 076/2026 | `comtur_fiscalizacao_sem_taxa` | Governança paritária e fiscalização municipal sem taxa ou voucher. |

---

### 3.4 Camada 4 — Hub Web (Amplify / CloudFront) e Identidade Cognito RBAC (6 Papéis)

#### Entrega do Hub Next.js
- **Hospedagem recomendada:** **AWS Amplify Hosting** (integração nativa com Next.js 14+ SSR/SSG, preview branches por PR, TLS gerenciado via ACM e distribuição global via **Amazon CloudFront** com edge locations em São Paulo e Fortaleza). Alternativa equivalente para build puramente estático: **S3 privado + CloudFront OAC**.
- **Política de timezone e segurança:** preserva integralmente `hub/src/lib/tz.ts` (`America/Sao_Paulo`), elimina a senha única compartilhada (`NEXT_PUBLIC_HUB_PASSWORD`, risco R5 aberto em [`ACCESS_MATRIX.md`](../security/ACCESS_MATRIX.md)) e exige autenticação OIDC/JWT via Cognito para rotas administrativas/territoriais.
- **Projeções separadas:**
  - **Hub Autenticado:** visão filtrada estritamente pelos claims `tenant_id` e `cognito:groups` do usuário logado.
  - **Projeção Pública Sanitizada (`GET /v1/public/{tenant_id}/status` via CloudFront):** somente atrativos `status = active` com CLPI aprovado, ocupação agregada, lista oficial de áreas controladas (quando publicada — Dec. 099/2026 art. 3º, §3º) e transparência LGPD/DPO (art. 23, I). Zero PII, zero `actor_id`, zero `device_id`.

#### Amazon Cognito RBAC — 6 Papéis Institucionais (reconciliados com `ACCESS_MATRIX.md`)

A matriz abaixo operacionaliza os **6 papéis institucionais do Cognito** exigidos pelo marco legal e pela auditoria, preservando 100% de compatibilidade com os casos negativos `N1`–`N10` e os papéis aprovados na [`ACCESS_MATRIX.md`](../security/ACCESS_MATRIX.md) (Issue #13):

| # | Grupo Cognito (RBAC) | Equivalência `ACCESS_MATRIX.md` | Quem atua / Base Legal | Permissões Principais (Escopo) | Restrições Explícitas & MFA |
|---|---|---|---|---|---|
| 1 | `fiscal_poder_policia` | Novo papel legal (recorte territorial auditado) | Agentes identificados da SEDEMATUR (Dec. 099/2026 art. 4º), Naturatins e Comissões de Fiscalização (Lizarda Dec. 027/2026, Aurora Dec. 076/2026) | Leitura de fluxos, validações de voucher/TTS, trilha de ajustes manuais (`AUD-3`) e relatórios de fiscalização no próprio `tenant_id` | **MFA obrigatório.** Sem acesso ao cofre WORM comunitário; não altera eventos passados (append-only); não bloqueia via pública por tributo. |
| 2 | `agente_arrecadador` | Novo papel legal (`emp`) | Postos/estabelecimentos credenciados (LC 003/2026 art. 152, §7º; Dec. 099/2026 art. 2º, IV) | Emissão/consulta de bilhete/TTS e registro anonimizado dos 7 incisos de isenção no próprio posto | **Vedação técnica de poder de polícia** (sem acesso a auditoria de terceiros, sem edição de capacidade normativa, sem cofre CLPI). |
| 3 | `condutor_guia` | `agencia_guia` | Condutor Ambiental Local / Guia CADASTUR / AJCA / Associações Quilombolas (Lei 174/2019 + Lei 005/2025 + IN 02/2024 + IN SECTUR 002/2022) | Validação offline de QR voucher no app, check-in/reservas dos próprios grupos (`self`), consulta a cotas/disponibilidade | **CADASTUR nunca obrigatório** para associações quilombolas e condutores locais; zero acesso a dados de outros guias (`N5`). |
| 4 | `operador_atrativo` | `operador` + `gerente` (distinguíveis por claim `scope: atr \| emp`) | Monitor/guarda no tablet pareado e gerente do atrativo/empreendimento | Registro de fila/água/contador (`G-###`), ajustes manuais com motivo obrigatório, reservas do próprio local (`atr`/`emp`) | Dispositivo pareado rotacionável (sem segredo no APK); não altera `status`/`approved_at` de `places`; sem acesso a outros atrativos (`N1`/`N2`). |
| 5 | `lideranca_comunitaria` | Novo papel CLPI (`AUD-5`) | Representantes da ASCOFAGAITA, Povoado do Prata, Mumbuca, Rio Novo, Carrapato e Boa Esperança (Conv. 169 OIT; Lei 15.180/2025) | **Aprovação e veto CLPI** em `pending -> active`, controle de visibilidade pública e acesso exclusivo ao prefixo da própria associação no bucket S3 WORM | **MFA obrigatório.** Isolamento por `association_id` (uma associação não lê o cofre de outra); `cadastur_exempt = true`. |
| 6 | `coordenador_pesquisa` | `coordenador` + `pesquisador` + `admin` (separados via sub-claim `tier: coord \| research \| sysadmin`) | Coordenação UFT/NERUDS, FAPT/SEPLAN, COMURJA, equipe de pesquisa e administração técnica auditada | `coord`: visão territorial consolidada + gestão de dispositivos; `research`: somente exports anonimizados/Parquet (`N4`); `sysadmin`: plano de controle auditado (`CloudTrail`) | **MFA obrigatório** para `coord` e `sysadmin`. `research` nunca acessa PII nem cofre bruto sem autorização ética/CLPI específica. |

> **Nota sobre papéis sem conta humana da `ACCESS_MATRIX.md`:** `display_tv` continua autenticando via token de dispositivo read-only restrito à projeção pública agregada do próprio atrativo (`N6`/`T6`); `turista` acessa apenas rotas públicas sanitizadas e status `self` de voucher com token opaco de alta entropia sem PII (`N3`/`N7`/`N9`/`T7`).

---

## 4. Análise de Custos (`sa-east-1`) e Sustentabilidade Financeira

### 4.1 Premissas de dimensionamento (base nov./2026, região `sa-east-1`)

- **Perfil de carga Fase 1 (Piloto Mateiros + São Félix):** até **15.000 visitantes/mês** em alta temporada (julho), ~5–20 tablets ativos em horário comercial (**08h–18h BRT**), ~60.000–150.000 eventos operacionais/mês (~2–5 mil eventos/dia em pico), ~10–30 usuários ativos no Hub/Cognito, ~5–20 GB acumulados no S3 WORM (áudios, PDFs de TCLE, GeoJSON).
- **Perfil de carga Fase 2 (COMURJA — 9 municípios + IA Batch):** até **100.000 visitantes/mês**, ~50–100 tablets, consultas Athena mensais para MTur/pesquisa, treino mensal XGBoost/RF em Lambda Container.
- **Exclusão explícita:** não inclui o custo da instância **EC2 de desenvolvimento/CI** já existente (ver §5). Valores em USD são estimativas referenciais de tabela pública `sa-east-1` (podem variar conforme câmbio e consumo real; não constituem aprovação orçamentária).

### 4.2 Breakdown detalhado da Fase 1A — Serverless Piloto (~US$ 32/mês — Recomendada)

| Serviço AWS (`sa-east-1`) | Uso Estimado (Piloto / Alta Temporada) | Custo Estimado (US$/mês) | Observação |
|---|---|---:|---|
| **Amazon API Gateway (HTTP API)** | ~200k–500k requisições/mês (lotes + consultas Hub) | ~US$ 0,70 | HTTP API custa ~70% menos que REST API |
| **Amazon SQS FIFO** | ~300k requisições/mês (ingestão + DLQ) | ~US$ 0,20 | Dentro ou próximo do free tier (1M req/mês) |
| **AWS Lambda (ARM64 Graviton2)** | Ingestão + projeção + `monitor_delta.py` (~300k inv., 256 MB) | ~US$ 0,50 | Coberto majoritariamente pelo free tier permanente |
| **Amazon DynamoDB (On-Demand + PITR)** | ~500k WCU/RCU + 2 GB storage + PITR contínuo | ~US$ 3,50 | Escala a zero à noite e na baixa temporada |
| **Amazon S3 (WORM CLPI + Watch + Analytics)** | ~25 GB Standard/IA + Object Lock + versionamento + reqs | ~US$ 1,50 | Retenção 10 anos; Glacier Instant Retrieval opcional para áudios arquivados |
| **AWS KMS (Chaves Dedicadas)** | 3 CMKs (Voucher ECDSA + Cofre CLPI + Operacional) + operações | ~US$ 3,50 | US$ 1,00/mês por CMK + ~US$ 0,50 de chamadas `Sign`/`Encrypt` |
| **Amazon Cognito User Pools** | < 500 MAUs (6 papéis; limite free tier = 10k MAUs Lite/Essentials) | ~US$ 0,00 – 2,00 | MFA via TOTP (app autenticador) sem custo de SMS |
| **AWS Amplify Hosting / CloudFront + Route 53** | Hub Next.js + ~50 GB transferência `sa-east-1` + zona DNS/ACM | ~US$ 12,00 | Maior componente variável em `sa-east-1` (egress Brasil) |
| **CloudWatch Logs, Métricas & Alarmes + SNS** | Retenção 30–90 dias + 5–10 alarmes + alertas normativos | ~US$ 4,50 | Retenção explícita evita crescimento infinito de logs |
| **EventBridge Scheduler + CloudTrail (trilha básica)** | Agendamento semanal `monitor_delta.py` + trilha management events | ~US$ 0,60 | 1ª trilha de management events do CloudTrail gratuita |
| **Margem de contingência / tráfego de pico (~15%)** | Rajadas férias de julho / testes de carga | ~US$ 3,00 – 5,00 | Buffer operacional para sazonalidade |
| **TOTAL ESTIMADO — FASE 1A (SERVERLESS)** | **Piloto auditável em São Paulo (`sa-east-1`)** | **~US$ 32/mês** | **≈ R$ 190/mês — cabe com folga no Edital FAPT (R$ 50 mil)** |

### 4.3 Comparativo entre cenários de infraestrutura

| Cenário | Custo Estimado (`sa-east-1`) | Quando adotar | Trade-off principal |
|---|---:|---|---|
| **Atual: VPS Dokploy + PocketBase** | **~US$ 18/mês** | Baseline atual já operacional (protótipo / pré-migração) | Menor custo fixo, mas single-node SQLite, sem WORM, sem KMS HSM, sem isolamento nativo multi-tenant/CLPI. |
| **AWS Fase 1A: Serverless Piloto (Recomendada)** | **~US$ 32/mês** | **Piloto Mateiros + São Félix (Nov/2026–Mar/2027)** | Governança AWS completa (+US$ 14/mês vs. VPS), zero idle 24/7, WORM 10 anos, KMS offline e escalabilidade de rajada. |
| **AWS Fase 1B: Serverless + RDS PostGIS** | **~US$ 62/mês** | Quando ativar cruzamento espacial nativo (PEJ/APA/CAR/APP 50 m) | +US$ 30/mês pelo `db.t4g.micro` Single-AZ em `sa-east-1`; RLS nativo + SQL geoespacial completo. |
| **AWS Fase 2: COMURJA (9 municípios) + IA Batch** | **~US$ 135/mês** | Escala intermunicipal + relatórios MTur/Athena + XGBoost mensal | Custeio compartilhável entre consórcio COMURJA e módulo SaaS opcional. |
| **Anti-padrão rejeitado (ECS/EKS + RDS Multi-AZ + SageMaker 24/7)** | **> US$ 300/mês** | **Não adotar** | Inviabiliza continuidade pós-edital e desperdiça recursos fora do horário 08h–18h BRT. |

### 4.4 Guardrails financeiros e sustentabilidade pós-edital (mar/2027+)

- **AWS Budgets obrigatórios antes de qualquer carga produtiva:** criar alertas automatizados por e-mail/SNS em **50% (US$ 16)**, **80% (US$ 26)** e **100% (US$ 32)** na Fase 1A, somados ao **AWS Cost Anomaly Detection** (limite US$ 5/dia).
- **Separação comercial para sustentabilidade pós-bolsa FAPT:** módulos comerciais de interesse de empreendimentos privados (gestão de reservas de restaurantes/pousadas, controle de caixa e impressão fiscal/operacional) operam em **camada comercial desacoplada (SaaS opcional)**, em tabela/escopo separado do painel público de ordenamento ambiental — cumprindo a distinção da **LC nº 003/2026 (art. 152, §6º)** e a **Lei nº 15.180/2025**, e financiando a nuvem após março de 2027 sem contaminar dados públicos ou comunitários.

---

## 5. Separação Estrita: EC2 de Desenvolvimento vs. Produção

> **Regra de ouro:** a instância EC2 usada para loops autônomos de engenharia, builds Flutter/Android, emulador e runner de CI/CD (`self-hosted`) **jamais** pode hospedar banco territorial de produção, chaves de assinatura de produção ou dados comunitários reais.

| Dimensão | Ambiente EC2-Dev / CI (`self-hosted`) | Ambiente Staging (Homologação) | Ambiente Produção Territorial (`sa-east-1`) |
|---|---|---|---|
| **Finalidade** | Compilação, testes unitários/widget, emulador E2E, loops autônomos | Validação pré-release, restore drills, dados sintéticos (`docs/contracts/synthetic-dataset.md`) | Operação oficial em campo (prefeituras, Naturatins, UFT/NERUDS, comunidades) |
| **Dados permitidos** | **Somente dados sintéticos**; zero PII real, zero TCLE/áudio comunitário | Somente dados sintéticos / mascarados | Dados operacionais reais (sem CPF), trilha auditável e cofre WORM CLPI |
| **Credenciais / IAM** | Apenas acesso mínimo a artefatos de CI / Device Farm / staging (proibido credencial de produção ou chave KMS de prod) | Role IAM restrita a recursos com tag `env=staging` | Conta AWS dedicada (via AWS Organizations) ou isolamento IAM estrito `env=prod` + MFA humano obrigatório |
| **Risco de indisponibilidade** | Alto por desenho (builds Gradle/QEMU consomem CPU/RAM; precedente de load 99–180 no VPS compartilhado) | Médio (descartável) | **Isolado** (serverless gerenciado + SLA AWS `sa-east-1`, imune a builds de engenharia) |
| **Deploy / Alteração** | Livre para pipelines e loops | Automático a partir de `develop` | **Somente via CI verde + aprovação humana** (`PRODUCTION_ALLOWED=NO` para agentes) |

**Implicação para o perfil AWS local na EC2:** antes de provisionar produção, o mantenedor deve garantir contas ou roles segregadas (`jalapao-staging` vs. `jalapao-prod`). O agente em modo `LOOP` (`AWS-2`) pode atuar somente na fundação desacoplada autorizada e sem tocar em dados reais ou produção operacional.

---

## 6. Roadmap — Horizontes 1 a 3 (até Março/2027 e Escala COMURJA)

### Horizonte 1 · Nov–Dez/2026 — Saneamento de Dados e Fundação AWS

| Entrega | Estado Atual no Repositório (`develop`) | Próximo Passo |
|---|---|---|
| Verificação normativa primária (`AUD-1`) | **Concluída** (`commit 37180e1`, [`NORMAS-VERIFICADAS-JALAPAO.md`](../research/NORMAS-VERIFICADAS-JALAPAO.md)) | Manter atualizada via `monitor_delta.py` |
| Schema `praia_fluvial` + `barreira_controle` e tabela normativa unificada (`AUD-2`) | **Concluída** (`commit 5a54042`, [`normative_capacities_v1.json`](../../data/capacity/normative_capacities_v1.json)) | Substituir `estimativa_operacional` por licenças ambientais Naturatins (`#manual`) |
| Códigos efêmeros `G-###` e ajustes manuais auditáveis (`AUD-3`) | **Concluída** (`commit 61a98d6`, `manual_adjustment_events`) | Replicar como append-only no DynamoDB (H2) |
| Trava ecológica anti-concentração no Hub (`AUD-4`) | **Concluída** (`commit 19765a0`, `ecological-redirect.ts`) | Reutilizar como guardrail da camada preditiva (H3) |
| CLPI obrigatório `pending -> active` e segregação comunitária (`AUD-5`) | **Concluída** (`commit a3b315c`, [`community-clpi-vault.md`](../contracts/community-clpi-vault.md)) | Conectar ao bucket WORM provisionado em `AWS-2` |
| **Fundação AWS desacoplada (`AWS-2`):** S3 Object Lock WORM (`jalapao-clpi-worm-sa-east-1` + KMS dedicado) + EventBridge/Lambda `monitor_delta.py` + SNS + Budgets | **Próxima tarefa da fila (`AWS-2`)** | Provisionamento via IaC (Terraform/CDK/SAM versionado em `ops/aws/`), sem impacto no PocketBase atual |

### Horizonte 2 · Jan–Fev/2027 — Voucher Offline KMS, Cognito RBAC e Campo São Félix

- **Identidade e Governança:** provisionar Amazon Cognito com os **6 papéis RBAC** (§3.4) + MFA para `fiscal_poder_policia`, `lideranca_comunitaria` e `coordenador_pesquisa`; substituir autenticação simples do Hub e do app.
- **Ingestão e Store Fase 1A:** provisionar API Gateway HTTP API + SQS FIFO (+ DLQ) + Lambda Idempotente + DynamoDB On-Demand (PITR) em `sa-east-1`; migrar Hub Next.js para Amplify/CloudFront em staging e depois piloto.
- **Camada Voucher/TTS Offline (sob feature flag):**
  - Provisionar chave assimétrica KMS ECDSA (`ECC_NIST_P256`) + endpoint JWKS público; implementar verificação offline de QR no Flutter (zero CPF/nome), registro de `guide_credential_id` (`max_pax_per_guide` 10/12 com isenção de CADASTUR para quilombolas/locais) e contador anonimizado dos **7 incisos de isenção**.
  - **Gate legal obrigatório:** manter `tts_enforcement_enabled=false` em `mateiros` até confirmação formal de (1) vigência ≥ 01/01/2027, (2) decisão judicial favorável/compatível no Proc. TJTO `0000376-88.2026.8.27.2736`, (3) estrutura administrativa e lista oficial de áreas controladas (Dec. 099/2026 art. 3º, §3º).
- **Campo São Félix do Tocantins (DRP Povoado do Prata):** ativar `tenant_id = sao_felix` em modo `participatory_no_fee` com aprovação CLPI da Associação Quilombola do Povoado do Prata e ingestão segura dos marcos/TCLEs no cofre WORM.
- **Sombra e Piloto controlado:** executar Fases 1 e 2 da migração (§7) com reconciliação testada antes de qualquer cutover.

### Horizonte 3 · Mar/2027+ — COMURJA, MTur, PostGIS (Fase 1B) e IA com Trava Ética

- **Transparência Ativa e MTur:** ativar pipeline diário DynamoDB/RDS → S3 Parquet anonimizado + **Amazon Athena**, gerando automaticamente séries anuais compatíveis com a manutenção dos municípios no **Mapa do Turismo Brasileiro (MTur)** e exports reproduzíveis de pesquisa ([`docs/contracts/research-export.md`](../contracts/research-export.md)).
- **Ativação opcional de PostGIS (Fase 1B):** provisionar `RDS PostgreSQL + PostGIS` (`~US$ 62/mês`) para cruzamento espacial nativo com limites do PEJ, APA Jalapão, CAR e APPs de 50 m em veredas/nascentes (Lei 12.651/2012).
- **IA Preditiva em Lote (sem GPU 24/7):** treinar e servir previsões D+1/D+7 (Random Forest / XGBoost em Lambda Container) somente após consolidação de baseline limpo e validação estatística, acopladas permanentemente à trava ética `AUD-4` (<80% cota diária, `active`, CLPI aprovado, tempo de deslocamento real).
- **Expansão Multi-Município (COMURJA) e Sustentabilidade:** onboarding dos tenants `lizarda`, `dianopolis` e `aurora` com seus perfis regulatórios verificados (§3.3.4) e desacoplamento do módulo comercial opcional de reservas/caixa para restaurantes e atrativos privados.

---

## 7. Critérios de Migração (VPS/PocketBase → AWS) e Plano de Rollback

A migração segue a abordagem faseada e reversível estabelecida na [`ADR 0001 §7`](../adr/0001-authoritative-backend.md) e no [`DOKPLOY_RUNBOOK.md §4–§6`](../operations/DOKPLOY_RUNBOOK.md), sem big-bang cutover.

### 7.1 Fases de migração e critérios objetivos de saída (Go / No-Go)

| Fase | Escopo | Critérios Objetivos de Saída (Go / No-Go) |
|---|---|---|
| **Fase 0 — Fundação Desacoplada (`AWS-2`)** | Provisionar S3 Object Lock WORM (`jalapao-clpi-worm-sa-east-1`), KMS dedicado, `monitor_delta.py` (EventBridge + Lambda + SNS) e AWS Budgets. PocketBase e Hub em VPS seguem 100% intocados. | 1. IaC versionado e revisado;<br>2. Teste de recusa de `DeleteObject` no bucket WORM (`COMPLIANCE`) comprovado;<br>3. `BlockPublicAccess` verificado;<br>4. 1ª execução de `monitor_delta.py` gera snapshot S3 + notificação SNS sem erro;<br>5. Budgets 50%/80%/100% ativos. |
| **Fase 1 — Sombra (Shadow / Dual-Write)** | Provisionar API Gateway + SQS FIFO + Lambda + DynamoDB + Cognito + Hub staging em Amplify/CloudFront. Eventos do staging (e espelhamento read-only/shadow de produção) são enviados em paralelo à AWS enquanto PocketBase permanece fonte oficial. | 1. **≥ 14 dias consecutivos** em sombra sem falhas não resolvidas na DLQ (`DLQ = 0`);<br>2. **100% de paridade de contagens** entre PocketBase (deduplicando `visits` ↔ `place_visits`) e DynamoDB;<br>3. Latência p95 de ingestão < 500 ms em `sa-east-1`;<br>4. Validação offline de QR ECDSA aprovada em modo avião no dispositivo físico;<br>5. Matriz de acesso (`T1`–`T10`, `N1`–`N10`) validada em testes automatizados;<br>6. **Script de reconciliação reversa AWS → PocketBase testado com sucesso em staging.** |
| **Fase 2 — Piloto em 1 Atrativo** | Migrar 1 atrativo piloto (com aprovação comunitária/gestor) para escrita primária na AWS. Exportar histórico do atrativo (`places`, `visits` deduplicado com `place_visits`, `reservations`, `manual_adjustment_events`, `normative_capacities`) preservando UTC e mapeamento de `place_id`. | 1. Operação contínua em campo por janela acordada (mín. 1 fim de semana de alto fluxo / 7 dias) sem perda de eventos offline;<br>2. Recibo diário em lote conferido com contagem local;<br>3. Custo real medido dentro do teto da Fase 1A (≤ US$ 32/mês projetado);<br>4. Zero vazamento de PII ou dados do cofre WORM em projeções públicas;<br>5. Aprovação formal do mantenedor para avanço à Fase 3. |
| **Fase 3 — Cutover Territorial & Soak** | Migrar demais atrativos ativos; repontar DNS Cloudflare (TTL reduzido para 60s antes da janela) de `jalapao.ipexdesenvolvimento.cloud` → Amplify/CloudFront e API → API Gateway. Colocar PocketBase em VPS em modo **`read-only`** + backup zip externo verificado (`sha256` + `unzip -t`). | 1. Zero divergência de contagem nas primeiras 72h pós-cutover;<br>2. Todos os tablets sincronizando na API AWS sem erros 4xx/5xx anômalos;<br>3. **Janela de soak de ≥ 30 dias** com PocketBase read-only preservado antes de qualquer descomissionamento do VPS. |

> **Atenção crítica na migração histórica de dados (`ADR 0001 §7`):** o legado `DashboardScreen` cria registros tanto em `visits` quanto em `place_visits` ao entrar na água. O ETL de migração PocketBase → AWS **deve obrigatoriamente deduplicar pares `visits` ↔ `place_visits`** antes da carga e emitir relatório de reconciliação provando que nenhum grupo foi contado em dobro.

### 7.2 Plano de Rollback por Fase

| Fase | Gatilho de Rollback | Procedimento Técnico | RTO / RPO Esperados |
|---|---|---|---|
| **Fase 0 (Fundação)** | Erro de IaC, custo inesperado ou falha em `monitor_delta.py` | Desabilitar regra EventBridge e destruir recursos não-WORM. **Atenção:** objetos já gravados em S3 Object Lock `COMPLIANCE` não podem (e não devem) ser excluídos — preservar bucket intacto por lastro legal CLPI. | RTO < 15 min · RPO = 0 (produção não afetada) |
| **Fase 1 (Sombra)** | Divergência de contagem, DLQ crescente, falha de autenticação Cognito | Desligar flag de espelhamento/dual-write; PocketBase e Hub Dokploy permanecem como fonte única sem interrupção. | RTO < 10 min · RPO = 0 |
| **Fase 2 (Piloto 1 Atrativo)** | Falha de sincronização em campo, erro de validação offline, rejeição operacional | 1. Congelar escrita do atrativo piloto na API AWS;<br>2. Executar o **script de reconciliação reversa AWS → PocketBase** (testado previamente na saída da Fase 1), exportando eventos em UTC com mapeamento de `place_id`;<br>3. Reimportar no PocketBase e validar contagens (`restore_check.sh` adaptado);<br>4. Reverter configuração/flavor do tablet piloto para `pb-jalapao.ipexdesenvolvimento.cloud`. | RTO < 2h · RPO = 0 (eventos retidos no outbox do tablet e no DynamoDB append-only) |
| **Fase 3 (Cutover Territorial)** | Incidente severo pós-cutover durante a janela de soak (30 dias) | 1. Reativar escrita no PocketBase VPS (que foi mantido intacto em read-only);<br>2. Executar carga incremental (delta) dos eventos append-only registrados no DynamoDB desde o timestamp do cutover para o PocketBase (UTC preservado);<br>3. Reverter records DNS no Cloudflare (TTL 60s) para o host ipex (`46.202.150.132`);<br>4. Executar `./tooling/ci/smoke_staging.sh` e confirmar retorno de sync dos tablets;<br>5. Preservar o backup pré-cutover de `pb_data` intocado para auditoria forense. | RTO < 2h · RPO = 0 (trilha append-only na AWS preserva todos os eventos da janela) |

---

## 8. Observabilidade, Segurança e Conformidade LGPD na AWS

### 8.1 Observabilidade enxuta (sem over-engineering)

Evolui [`docs/operations/OBSERVABILITY_PLAN.md`](../operations/OBSERVABILITY_PLAN.md) para primitivas nativas da AWS sem adicionar contêineres pesados:
- **Métricas e Alarmes CloudWatch (obrigatórios desde a Fase 1):**
  - `SQS DLQ ApproximateNumberOfMessagesVisible > 0` → alerta imediato (Sev Alta) via SNS.
  - `API Gateway 5XXError > 1%` em 5 min → alerta Sev Alta.
  - `Lambda Errors > 0` ou `Throttles > 0` na função de ingestão → alerta Sev Alta.
  - `monitor_delta.py` sem execução bem-sucedida em 8 dias → alerta Sev Média.
  - **Sonda sintética externa** (Canary leve ou monitor SaaS gratuito conforme `OBSERVABILITY_PLAN.md` Opção B) validando `GET /v1/health` da API e `GET /` do Hub.
- **Logs estruturados (JSON):** `correlation_id`, `tenant_id`, `place_id`, `event_id`, `status` — **proibição estrita** de logar tokens JWT, chaves, PINs, nomes pessoais, telefones ou payloads do cofre WORM. Retenção configurada em 30–90 dias no CloudWatch Logs (com arquivamento barato em S3 se exigido por D1).
- **Auditoria de plano de controle:** **AWS CloudTrail** habilitado em `sa-east-1` registrando todas as chamadas IAM, KMS, Cognito e S3 Object Lock.

### 8.2 Controles de Segurança e LGPD

- **Transporte e Repouso:** TLS 1.2+/1.3 obrigatório em todas as bordas (elimina risco R4 de HTTP cleartext); criptografia em repouso em todos os stores (DynamoDB, S3, SQS, RDS) com separação de chaves KMS entre domínio operacional, assinatura de voucher e cofre comunitário CLPI.
- **Minimização por desenho (LGPD art. 6º, III):**
  - Zero CPF/nome civil na contagem de visitação e no QR Code de voucher/TTS (`G-###` implementado em `AUD-3`).
  - Retenção e anonimização das tabelas operacionais e reservas aderentes à [`docs/security/RETENTION_POLICY.md`](../security/RETENTION_POLICY.md) assim que D1–D4 forem formalizados.
  - Proteção reforçada de dados sensíveis (LGPD art. 11 — comunidades tradicionais e PcD): categoria `pcd` registrada apenas como contador estatístico anonimizado sem identificação do titular; acervos quilombolas confinados ao cofre S3 WORM com `BlockPublicAccess` e controle de acesso por `association_id`.
- **Proteção contra segredos no código:** nenhuma chave AWS, secret do Cognito ou chave privada KMS entra no repositório Git ou no APK Flutter (mantém `ci/secrets-scan` com gitleaks verde).

---

## 9. Handoff Direto para `AWS-2` (Escopo Seguro da Fundação Inicial)

Este plano delimita exatamente o que a próxima tarefa da fila (`AWS-2`) pode executar de forma segura e desacoplada, sem afetar o ambiente produtivo atual:

1. **IaC versionado em `ops/aws/foundation/`** (Terraform ou AWS SAM/CDK, padrão declarativo revisável) em região **`sa-east-1`**, tagueado com `project=jalapao-monitor` e `managed_by=iac`:
   - Chave KMS dedicada `alias/jalapao-clpi-community-vault` (rotação anual ativada).
   - Bucket S3 `jalapao-clpi-worm-sa-east-1-<account-id>` com `BlockPublicAccess` 100%, versionamento `Enabled`, criptografia padrão `SSE-KMS` apontando à chave acima e **Object Lock `COMPLIANCE` 3.650 dias**, aderente a [`data/community_vault/vault_policy_v1.json`](../../data/community_vault/vault_policy_v1.json).
   - Bucket S3 versionado `jalapao-normative-watch-sa-east-1-<account-id>` para snapshots/diffs do monitoramento legislativo.
   - `AWS Lambda` Python (`monitor_delta.py`) + `EventBridge Scheduler` semanal + tópico `SNS` para alertas de alteração normativa (API Barco Digital Mateiros + DOE-TO + portais COMURJA).
2. **Gate de execução em `AWS-2`:** se credenciais AWS com permissão na região `sa-east-1` ou configuração de billing/budgets não estiverem disponíveis no runner, **não improvisar** — mover `AWS-2` para `Bloqueadas — exigem humano` (`#manual`) conforme protocolo da fila.

---

## 10. Decisões Humanas e Gates Pendentes (`#manual`)

Nenhuma etapa de provisionamento produtivo ou cutover pode iniciar sem registro formal das decisões humanas abaixo:

| # | Decisão / Gate Humano | Responsável / Fórum | Impacto se Pendente |
|---|---|---|---|
| **G1** | **Aprovação de orçamento AWS e teto mensal** (Fase 1A ~US$ 32/mês; Fase 1B ~US$ 62/mês) + criação de conta/política AWS Organizations separada da EC2-dev | Mantenedor + Coordenação UFT/NERUDS (Edital FAPT 02/2024) | Bloqueia provisionamento produtivo (Fase 1 em diante). |
| **G2** | **Aprovação da revisão da ADR 0001 (decisões D-A a D-I)** incorporando a exceção nomeada de outbox local offline (Dec. 131/2019) + escolha AWS Serverless (Fase 1A) vs. FastAPI/VPS | Mantenedor (Issue #2) | Bloqueia início da implementação da Camada 2/3 operacional. |
| **G3** | **Aprovação do `THREAT_MODEL.md` e decisões LGPD D1–D4, D6, D7** (Controlador, Operador, DPO, prazos de retenção, MFA e validade de tokens públicos) | Mantenedor + UFT/NERUDS / Assessoria Jurídica (Issue #13) | Bloqueia go-live com dados reais e ativação do fluxo de reservas/mídia. |
| **G4** | **Liberação legal e judicial da TTS de Mateiros** (`tts_enforcement_enabled`): vigência 01/01/2027 (LC 003/2026 art. 3º) + julgamento/compatibilidade do **Proc. TJTO `0000376-88.2026.8.27.2736`** + publicação da lista oficial de áreas controladas (Dec. 099/2026 art. 3º, §3º) | Prefeitura de Mateiros / SEDEMATUR / Mantenedor | Mantém `tts_enforcement_enabled=false` (sistema opera apenas em monitoramento/auditoria sem cobrança). |
| **G5** | **Íntegra das Leis nº 294/2021 e nº 349/2026 de São Félix do Tocantins** via e-SIC | Equipe de pesquisa / Prefeitura de São Félix | Mantém `sao_felix` em modo `participatory_no_fee` sem regras fiscais específicas. |
| **G6** | **Licenças ambientais individuais de atrativos privados** (Cachoeira da Formiga e fervedouros privados) e **harmonização do limite 10 vs. 12 pessoas/condutor** | Proprietários / Naturatins / SEDEMATUR | Mantém `estimativa_operacional` na tabela normativa e alerta preventivo em 10 pax/condutor. |
| **G7** | **Validação comunitária do cofre WORM e política de acesso CLPI** (ASCOFAGAITA e Associação Quilombola do Povoado do Prata) | Lideranças comunitárias + UFT/NERUDS | Nenhuma carga de `pontos_mapa_falado.geojson`, áudios ou TCLEs reais antes de aprovação comunitária formal. |

---

## 11. Referências

- [`docs/audit/AUDITORIA-AWS-FAPT-2026-11-21.md`](../audit/AUDITORIA-AWS-FAPT-2026-11-21.md) — Crítica técnica das 8 telas e proposta inicial de arquitetura AWS.
- [`docs/research/NORMAS-VERIFICADAS-JALAPAO.md`](../research/NORMAS-VERIFICADAS-JALAPAO.md) — Verificação normativa primária (`AUD-1`): 21 diplomas verificados e 8 correções vinculantes.
- [`docs/contracts/community-clpi-vault.md`](../contracts/community-clpi-vault.md) e [`data/community_vault/vault_policy_v1.json`](../../data/community_vault/vault_policy_v1.json) — Contrato CLPI e especificação do cofre WORM (`AUD-5`).
- [`data/capacity/normative_capacities_v1.json`](../../data/capacity/normative_capacities_v1.json) — Tabela normativa unificada de capacidades (`AUD-2`).
- [`docs/adr/0001-authoritative-backend.md`](../adr/0001-authoritative-backend.md) — ADR de backend autoritativo, falhas F1–F7 e migração faseada.
- [`docs/security/ACCESS_MATRIX.md`](../security/ACCESS_MATRIX.md), [`docs/security/THREAT_MODEL.md`](../security/THREAT_MODEL.md) e [`docs/security/RETENTION_POLICY.md`](../security/RETENTION_POLICY.md) — Matriz de acesso aprovada, STRIDE e retenção LGPD.
- [`docs/operations/DOKPLOY_RUNBOOK.md`](../operations/DOKPLOY_RUNBOOK.md), [`docs/operations/ENVIRONMENTS.md`](../operations/ENVIRONMENTS.md) e [`docs/operations/OBSERVABILITY_PLAN.md`](../operations/OBSERVABILITY_PLAN.md) — Baseline operacional VPS/Dokploy, ambientes e observabilidade.
- [`docs/TIMEZONE_POLICY.md`](../TIMEZONE_POLICY.md) — Política UTC no backend e `America/Sao_Paulo` no Hub.
