# Contrato canônico — `media_snapshot`

- **Status:** `PROPOSED (GATED / BLOCKED para ativação operacional)` — recorte do
  epic [#10](https://github.com/rafaloct/jalapao-monitor-v2/issues/10) (tarefa
  10.3 da [decomposição](../proposals/EPIC_DECOMPOSITION.md)). Aguarda revisão
  na [#121](https://github.com/rafaloct/jalapao-monitor-v2/issues/121).
- **Escopo:** especificação do evento canônico **`media_snapshot`** (entidade
  `media_snapshot`) — metadados obrigatórios (atrativo, timestamp, câmera,
  protocolo/versão, integridade e classe de retenção), **separação física e
  lógica obrigatória entre stream ao vivo e armazenamento de snapshot**, ciclo de
  vida por comandos `POST /v1/commands` no envelope aprovado, **acesso restrito
  ao papel `pesquisa` (`pesquisador`)** conforme a matriz aprovada,
  salvaguardas de privacidade/anti-biometria/anti-automação e reconciliação F3/F4.
  Cobre **monitoramento turístico** apenas — cartografia/DRP é domínio separado
  (`AGENTS.md`).
- **Depende de:**
  - Taxonomia canônica de eventos [`events/README.md`](./events/README.md)
    (#97, concluída — `DEPENDS_ON` declarado na #121, §2.9);
  - Envelope aprovado em [`monitoring-session.md`](./monitoring-session.md)
    (#23, concluída) e schema executável
    [`schema/command-envelope.schema.json`](./schema/command-envelope.schema.json);
  - Matriz de acesso aprovada
    [`../security/ACCESS_MATRIX.md`](../security/ACCESS_MATRIX.md) (#13 — linha
    `Mídia/snapshots (futuro #10)`, §2 e §4);
  - Threat model [`../security/THREAT_MODEL.md`](../security/THREAT_MODEL.md)
    (§3.5 — STRIDE de mídia/snapshots), política de retenção
    [`../security/RETENTION_POLICY.md`](../security/RETENTION_POLICY.md)
    (`DRAFT` — linha R8 e lacunas D2/D3/D4) e
    [`../TIMEZONE_POLICY.md`](../TIMEZONE_POLICY.md);
  - **Dependência pendente (`#95` / tarefa 10.1):**
    `docs/security/MEDIA_PRIVACY_PROTOCOL.md` (draft ainda não redigido na
    [#95](https://github.com/rafaloct/jalapao-monitor-v2/issues/95)) e decisões
    institucionais **D2** (retenção de mídia) e **D3** (consentimento e
    sinalização). Este contrato **não decide** D2–D4 nem substitui o protocolo
    10.1: parametriza explicitamente os vínculos com o futuro protocolo e
    mantém `media_snapshot` **`BLOCKED` para captura real, armazenamento real e
    exportação** até aprovação humana do protocolo + D2/D3 (§1.1 e §9).
- **Integra-se ainda a:** [`../operations/DEVICE_INVENTORY.md`](../operations/DEVICE_INVENTORY.md)
  (#108 — dispositivos `type = "camera"`),
  [`device-heartbeat.md`](./device-heartbeat.md) (#109 — §2),
  [`data-dictionary.md`](./data-dictionary.md) (#100 — §6 e §7.1),
  [`data-quality.md`](./data-quality.md) (#99),
  [`research-export.md`](./research-export.md) (#101),
  [`synthetic-dataset.md`](./synthetic-dataset.md) (#114 — §5.10) e
  [`community-clpi-vault.md`](./community-clpi-vault.md) (AUD-5). Nenhuma API,
  gateway de mídia, câmera ou bucket de snapshot está implementado — este
  documento é especificação.
- **Exemplos:** payloads e envelopes inline — identificadores **sintéticos**
  (o escopo permitido da #121 restringe esta entrega a
  `docs/contracts/media-snapshot.md`).
- **Schema executável:**
  [`schema/command-envelope.schema.json`](./schema/command-envelope.schema.json).

---

## 1. Princípios inegociáveis e separação dos dois produtos (#10)

O epic [#10](https://github.com/rafaloct/jalapao-monitor-v2/issues/10) estabelece
que vídeo ao vivo e snapshot científico são **dois produtos arquiteturalmente
distintos**, separados por finalidade, cadência, persistência e audiência:

| Dimensão | Produto A — Visual ao vivo (stream) | Produto B — Snapshot científico (`media_snapshot`) |
|---|---|---|
| **Finalidade** | Percepção situacional em tempo real | Série científica para pesquisa (1 imagem/hora de operação) |
| **Cadência** | Fluxo contínuo efêmero (WebRTC / LL-HLS) | **Exatamente 1 imagem por hora** configurada por câmera/atrativo (`scheduled_hourly`) |
| **Gravação histórica** | **Proibida** — sem DVR, sem VOD, sem replay, sem histórico em disco | Persistida **exclusivamente** após aplicação das regras de privacidade do protocolo |
| **Áudio** | **Sem áudio por padrão** | **Sem áudio** (imagem estática apenas) |
| **Store / persistência** | Somente buffer transitório em memória no *media gateway* | **`snapshot_store` dedicado e isolado** (§2) — **nunca** no mesmo store do stream |
| **Evento canônico** | Não gera evento `media_snapshot` | Gera `snapshot.captured` / `snapshot.quarantined` / `snapshot.retention_expired` / `snapshot.corrected` |
| **Acesso** | Consulta por papel/token conforme protocolo (fora deste contrato) | **Restrito ao papel `pesquisa` (`pesquisador`)** em visão minimizada e governança estrita (§6) |

### 1.1 Estado de gate (`BLOCKED` até #95 + D2/D3)

1. Conforme [`events/README.md`](./events/README.md) §2.9,
   [`data-dictionary.md`](./data-dictionary.md) §6 e
   [`research-export.md`](./research-export.md) §2/§14, o tipo `media_snapshot`
   permanece **`BLOCKED`** para operação real enquanto não existirem:
   - o protocolo de privacidade de mídia
     (`docs/security/MEDIA_PRIVACY_PROTOCOL.md`, issue
     [#95](https://github.com/rafaloct/jalapao-monitor-v2/issues/95), tarefa 10.1)
     aprovado pelo mantenedor;
   - as decisões institucionais **D2** (prazo e regra de retenção —
     `RETENTION_POLICY.md` R8) e **D3** (consentimento, sinalização no local e
     enquadramento), além do procedimento **D4** para consulta/eliminação por
     titular (`ACCESS_MATRIX.md` §8);
   - e a aprovação humana de hardware/campo prevista no epic #10 (`#manual`).
2. Até lá, nenhum dado ou imagem real entra em `snapshot_store`, nenhuma câmera
   real é ativada e a única utilização admitida em staging/testes de schema é a
   fatia sintética **somente-metadados** descrita em
   [`synthetic-dataset.md`](./synthetic-dataset.md) §5.10 (`enabled=false` por
   padrão; sem binários).

### 1.2 Invariantes estruturais

1. **Snapshot nunca no mesmo store do stream (aceite #121).** O *scheduler* de
   captura é um componente isolado do fluxo de distribuição ao vivo: grava o
   artefato já anonimizado/mascarado no `snapshot_store` dedicado antes de
   emitir `snapshot.capture` para `/v1/commands`. Nenhum arquivo de snapshot pode
   residir em bucket, volume, diretório, prefixo ou servidor de mídia do stream
   WebRTC/LL-HLS, nem em `pb_data` operacional, nem no cofre comunitário CLPI
   (`community_clpi_vault`).
2. **Proibição absoluta de biometria e reconhecimento facial (epic #10,
   `THREAT_MODEL.md` §3.5).** É proibido executar detecção/identificação facial,
   extração de embeddings biométricos, leitura automática de placas para
   identificação individual ou correlação de indivíduos entre snapshots.
3. **Privacidade antes da persistência (Privacy by Design).** Toda imagem
   candidata passa por enquadramento aprovado, *privacy masks* configuradas no
   protocolo (#95), redução de resolução compatível com a finalidade científica
   (contagem/ocupação/paisagem, sem identificação individual) e remoção de
   metadados EXIF pessoais/sensíveis **antes** da gravação definitiva no
   `snapshot_store`. Se a máscara falhar na pré-gravação, o snapshot é
   descartado antes de persistir — nunca salvo "bruto para mascarar depois".
4. **Proibição de automação operacional ou ambiental.** Um `media_snapshot` (ou
   qualquer análise futura derivada dele) **nunca** cria `decision_log`,
   **nunca** altera `operational_limit` e **nunca** transiciona
   `places.status` ou `place_closure_workflow` (`AGENTS.md`, epic #9,
   `incident-decision-events.md` §1.3).
5. **Série imutável e tempo UTC/BRT.** Eventos `media_snapshot` seguem a regra 1
   de `events/README.md` §1: nenhum evento é editado ou apagado via `DELETE`;
   retificações de metadados usam `snapshot.correct` (`snapshot.corrected` com
   `supersedes_event_id`) e término de retenção registra
   `snapshot.retention_expired`. Todos os timestamps autoritativos trafegam em
   RFC 3339 UTC; janelas horárias civis de operação convertem para
   `America/Sao_Paulo` (BRT = UTC-3 o ano todo —
   [`../TIMEZONE_POLICY.md`](../TIMEZONE_POLICY.md)).
6. **Governança CLPI (`community-clpi-vault.md`, AUD-5).** Em atrativos que
   exigem Consulta Livre, Prévia e Informada (`requires_community_approval = true`),
   captura e exposição de snapshots estão subordinadas à deliberação comunitária
   vigente (`community_approval_ref`) e ficam terminantemente bloqueadas em áreas
   `restricted_community` ou `blocked_private_residence`.

---

## 2. Arquitetura de persistência separada (Stream × `snapshot_store` × Cofre CLPI)

```text
  [Câmera IP / Edge]
         │
         ▼ (publisher autenticado; sem áudio)
  [Media Gateway] ──► WebRTC / LL-HLS (buffer transitório em RAM; ZERO gravação histórica)
         │
         │ (canal de amostragem separado; 1x/hora configurada)
         ▼
  [Snapshot Scheduler + Privacy Processor]
         │ 1) aplica enquadramento + privacy_mask + downgrade resolução + strip EXIF
         │ 2) verifica protocolo (#95) ativo + D2/D3 liberados + CLPI (se aplicável)
         │ 3) calcula content_sha256 e grava exclusivamente no store isolado
         ├──────────────────────────────────────► [snapshot_store] (privado, KMS próprio, BlockPublicAccess 100%)
         │                                               ▲
         │ 4) emite comando POST /v1/commands            │ (acesso mediado/auditado: APENAS papel pesquisa
         ▼    (metadados + storage_ref + content_sha256) │  após desbloqueio #95/D2/D3 e sob TTL curto)
  [API v1 / Event Store] ────────────────────────────────┘
         │
         ├──► Stream operacional/auditoria: metadados técnicos (coordenador / admin)
         ├──► Projeção pesquisa: metadados minimizados + leitura mediada do snapshot_store (pesquisador)
         └──► Projeção pública (TV / turista / agência): PROIBIDO (nenhum acesso a mídia)
```

### 2.1 Fronteiras obrigatórias de armazenamento

| Store / Camada | O que armazena | O que é **proibido** armazenar aqui | Quem acessa |
|---|---|---|---|
| **Buffer transitório de stream (Media Gateway)** | Frames em trânsito WebRTC/LL-HLS (RAM / janela efêmera sem gravação) | Snapshots horários, arquivo histórico, logs com frames salvos | Consumidores autorizados de visualização ao vivo (fora deste contrato) |
| **`snapshot_store` dedicado (ex.: bucket privado isolado `jalapao-media-snapshots-*`)** | Somente imagens estáticas horárias já mascaradas/reduzidas (`storage_ref`), criptografadas em repouso (SSE-KMS dedicado), `BlockPublicAccess` 100%, versionamento controlado para auditoria de purga | Buffers de stream/HLS/chunks de vídeo, dados operacionais de `visits`/`place_visits`, PII de reservas, áudios, ativos CLPI brutos | Acesso **exclusivamente mediado via API** por papel `pesquisa` (leitura minimizada) e `admin` (retenção/purga auditada) — sem acesso público direto ou URLs listáveis |
| **Event Store (`API v1`)** | Somente o registro de evento `media_snapshot` com metadados, `storage_ref` opaco e `content_sha256` | Bytes de imagem inline (`base64`, data URI), URLs públicas assinadas perenes, frames de stream | `coordenador`/`admin` (governança), `pesquisador` (projeção minimizada) |
| **Store operacional legado (`PocketBase` `pb_data`)** | Collections atuais preservadas (`places`, `visits`, `place_visits`, `reservations`, `community_approvals`) | Qualquer imagem/stream/snapshot de câmera | Baseline inalterado por este contrato |
| **Cofre Comunitário CLPI (`jalapao-clpi-worm-*`, AUD-5)** | `pontos_mapa_falado.geojson`, áudios de entrevistas, TCLEs, atas CLPI, fundiário | Snapshots horários de fluxo turístico (objetivo e retenção distintos: CLPI é WORM 10 anos; snapshot segue D2) | `lideranca_comunitaria \| coordenador \| admin` |

### 2.2 Regras duras de isolamento de `storage_ref`

1. `storage_ref` deve usar esquema lógico dedicado do `snapshot_store` (ex.:
   `snpstore://<region>/<place_id>/<yyyy>/<mm>/<dd>/<snapshot_ref>.<ext>`),
   vinculado no backend ao bucket/store isolado — **nunca** HTTP(S) público,
   **nunca** endpoint RTSP/WebRTC/LL-HLS (`/live/`, `/hls/`, `.m3u8`, `.ts`,
   `.mp4` de segmento de stream) e **nunca** `pb_data` ou bucket CLPI.
2. O comando `snapshot.capture` **não aceita** payload binário ou `base64`
   (`INLINE_MEDIA_FORBIDDEN`, `422`): o *scheduler* grava no `snapshot_store` e
   envia somente `storage_ref`, `content_sha256`, `byte_size` e metadados.
3. O servidor valida antes de aceitar `snapshot.capture` que o prefixo/destino
   de `storage_ref` resolve para o `snapshot_store` segregado e diverge do
   store/endpoint de stream configurado para aquela `camera_ref`; violação
   rejeita com **`SNAPSHOT_STORE_ISOLATION_VIOLATION` (422)**.

---

## 3. Entidade `media_snapshot` (`entity_id` = `snapshot_ref`)

Recurso criado por `snapshot.capture`; `entity` do envelope de resposta =
`"media_snapshot"`, família na taxonomia = `media_snapshot`
([`events/README.md`](./events/README.md) §2.9). Classe na matriz:
**`pesquisa` com acesso restrito** (e componente potencial de imagem pessoal até
validação do protocolo #95 — `RETENTION_POLICY.md` R8).

| Campo | Tipo | Obrig. | Classe (`ACCESS_MATRIX` §2) | Regra |
|---|---|---|---|---|
| `snapshot_ref` | string (`snp_*`) | sim | `pesquisa` | Identificador opaco único proposto pelo emissor (chave de correlação de evento; sem PII, nunca sequencial previsível) |
| `place_id` | string | sim | `pesquisa` | Atrativo monitorado (`places.id`) |
| `camera_ref` | string | sim | `pesquisa` (pseudonimizado na projeção externa) | Identificador da câmera no inventário ([`DEVICE_INVENTORY.md`](../operations/DEVICE_INVENTORY.md), `type = "camera"`); deve pertencer ao `place_id` |
| `captured_at` | RFC 3339 UTC | sim | `pesquisa` | Instante exato da captura no *scheduler* (UTC) |
| `hourly_slot_utc` | string (`YYYY-MM-DDTHH:00:00Z`) | sim (servidor) | `pesquisa` | Janela horária UTC derivada de `captured_at` (truncamento à hora cheia) |
| `hourly_slot_brt` | string (`YYYY-MM-DDTHH`) | sim (servidor) | `pesquisa` | Janela horária civil em `America/Sao_Paulo` (BRT = UTC-3) derivada de `captured_at` (`TIMEZONE_POLICY.md`) |
| `capture_mode` | enum | sim | `pesquisa` | Fixado em `"scheduled_hourly"` (garante regra de 1 imagem/hora do epic #10) |
| `protocol_version` | string (SemVer) | sim | `pesquisa` | Versão aprovada de `MEDIA_PRIVACY_PROTOCOL.md` (#95) vigente no ato da captura |
| `privacy_profile` | object | sim | `pesquisa` | Evidência técnica de conformidade aplicada pré-persistência (§3.1) |
| `storage_store_kind` | enum | sim | `admin` / `operacional` | Fixado em `"isolated_snapshot_store"` — proíbe stream/operacional/público |
| `storage_ref` | string (`snpstore://...`) | sim | `pesquisa` (mediado) | Ponteiro opaco no `snapshot_store` isolado; jamais URL pública ou de stream |
| `content_sha256` | string (64 hex) | sim | `pesquisa` | Hash SHA-256 do arquivo já mascarado gravado no `snapshot_store` |
| `content_type` | enum | sim | `pesquisa` | `"image/jpeg"` \| `"image/webp"` \| `"image/png"` |
| `byte_size` | integer (>0) | sim | `pesquisa` | Tamanho do artefato mascarado em bytes |
| `retention_class` | enum | sim | `pesquisa` | Classe de retenção vinculada à tabela R8 de `RETENTION_POLICY.md` e à decisão **D2** (ex.: `"r8_scientific_hourly"` após aprovação) |
| `retain_until` | RFC 3339 UTC \| null | sim (servidor) | `pesquisa` | Data/hora limite calculada pelo servidor segundo `retention_class` (decisão D2); `null` somente em modo `synthetic` sem D2 definida |
| `consent_notice_ref` | string | sim | `operacional` | Referência ao aviso/sinalização e base de consentimento vigentes no atrativo (decisão **D3** / protocolo #95) |
| `community_approval_ref` | string \| null | condicional | `operacional` | Obrigatório quando o atrativo tem `requires_community_approval = true` (`AUD-5`, `community_approvals.id` vigente) |
| `state` | enum | sim (servidor) | `pesquisa` | `captured` \| `quarantined` \| `retention_expired` (§4) |
| `quarantine_reason_kind` | enum \| null | condicional | `operacional` | Obrigatório quando `state = "quarantined"`: `mask_defect` \| `framing_drift` \| `unexpected_pii` \| `titular_request_d4` \| `community_revocation` \| `protocol_breach` |
| `expired_at` | RFC 3339 UTC \| null | condicional (servidor) | `pesquisa` | Preenchido em `snapshot.retention_expired` (`server_timestamp` da purga/expiração) |
| `purged_from_store` | boolean | sim (servidor) | `admin` / auditoria | `false` enquanto retido; `true` após confirmação de remoção física do objeto no `snapshot_store` |
| `source` | enum | sim | `operacional` | `payload.source` do envelope = `"sensor"` para captura automática do scheduler; `"hub"` / `"api"` para quarentena, correção ou expiração administrativa |
| `server_timestamp` | RFC 3339 UTC | sim (servidor) | `pesquisa` | Verdade temporal do registro no event store |
| `version` | integer (≥1) | sim (servidor) | `operacional` | Versão otimista do recurso `media_snapshot` |

### 3.1 Subobjeto `privacy_profile` (obrigatório na captura)

```json
"privacy_profile": {
  "mask_applied": true,
  "mask_profile_ref": "msk_plc_synth01_v1",
  "resolution_class": "low_res_anonymized",
  "max_width_px": 1280,
  "max_height_px": 720,
  "audio_present": false,
  "exif_stripped": true,
  "biometric_processing": false
}
```

Regras duras de validação no servidor (`snapshot.capture`):

- `audio_present` deve ser `false` e `biometric_processing` deve ser `false`
  (qualquer outro valor rejeita **`BIOMETRICS_OR_AUDIO_FORBIDDEN` (422)**).
- `exif_stripped` deve ser `true`.
- `mask_applied` deve ser `true` e `mask_profile_ref` deve corresponder ao
  perfil aprovado em `#95` para aquela `camera_ref` (ou exceção explícita
  documentada no próprio protocolo #95 para ângulos exclusivamente paisagísticos
  sem trânsito humano, ainda assim declarando `mask_profile_ref`).
- Resolução (`max_width_px` / `max_height_px` e `resolution_class`) é limitada
  pelo teto definido no protocolo `#95` — captura acima do teto é rejeitada
  (**`PRIVACY_PROFILE_NONCOMPLIANT` (422)**).

**Imutáveis após criação:** `snapshot_ref`, `place_id`, `camera_ref`,
`captured_at`, `hourly_slot_utc`, `hourly_slot_brt`, `storage_ref`,
`content_sha256`, `protocol_version`. O arquivo binário no `snapshot_store`
nunca é editado in-place (apenas removido fisicamente na quarentena/purga ou
expiração de retenção).

---

## 4. Máquina de estados e ciclo de vida

```text
                    snapshot.capture (sensor; slot único/hora)
                                      │
                                      ▼
                                 [captured]
                                  │      │
       snapshot.quarantine        │      │ snapshot.expire_retention
       (defeito máscara / D4 /    │      │ (prazo D2 vencido ou descarte)
        CLPI / protocolo)         ▼      ▼
                           [quarantined] ──► [retention_expired]
                                              (purged_from_store = true)
```

Regras de transição:

1. **Unicidade horária (1 snapshot/hora — epic #10):** a chave natural de
   captura é `(place_id, camera_ref, hourly_slot_utc)`. Já existir um
   `media_snapshot` válido (não `quarantined` por defeito técnico imediato?
   Regra estrita: qualquer `snapshot_ref` já registrado para aquela hora
   conforme política horária) na mesma janela rejeita nova captura com
   **`HOURLY_SLOT_ALREADY_CAPTURED` (409)**, impedindo captura contínua ou
   disfarce de gravação de vídeo via bursts de snapshots.
2. **`captured` (disponível apenas sob protocolo aprovado):** enquanto
   `state = "captured"`, o registro é elegível para consulta minimizada do papel
   `pesquisa` (§6) **exclusivamente** após o desbloqueio institucional do
   protocolo (#95 + D2 + D3).
3. **`captured → quarantined` (`snapshot.quarantine`):** suspende imediatamente
   qualquer leitura por `pesquisador` quando houver suspeita/constatação de
   falha de *privacy mask* (`mask_defect`), desvio de enquadramento
   (`framing_drift`), presença identificável imprevista (`unexpected_pii`),
   solicitação de titular via procedimento D4 (`titular_request_d4`) ou
   revogação comunitária CLPI (`community_revocation`). Para
   `mask_defect`, `framing_drift` ou `protocol_breach`, a mesma aplicação
   transacional também suspende a captura da `camera_ref` conforme
   `device-lifecycle.md`; novas capturas só voltam após correção/revalidação do
   enquadramento/máscara e reativação explícita auditada do dispositivo.
4. **`captured | quarantined → retention_expired` (`snapshot.expire_retention`):**
   executado quando `now_utc >= retain_until` (definido por D2) ou quando uma
   ocorrência em `quarantined` exige descarte antecipado definitivo. O servidor
   só confirma `state = "retention_expired"` após a exclusão física (e
   irrecuperável, respeitando rotação de backups conforme `RETENTION_POLICY.md`
   §5.3) do objeto no `snapshot_store` (`purged_from_store = true`), preservando
   na série imutável apenas os metadados técnicos sem imagem (`storage_ref`
   marcado como purgado).
5. **Proibição de retorno:** `retention_expired` é estado terminal; não existe
   reabertura nem restauração de imagem expirada.

---

## 5. Comandos (`POST /v1/commands`) e adendo à taxonomia

Todos os comandos seguem estritamente o envelope de
[`monitoring-session.md`](./monitoring-session.md) §1–§3 e
[`schema/command-envelope.schema.json`](./schema/command-envelope.schema.json).

### 5.1 Catálogo de comandos e eventos derivados

| Comando (`command`) | Evento aplicado | Quem pode emitir | Finalidade |
|---|---|---|---|
| `snapshot.capture` | `snapshot.captured` | Serviço/scheduler autenticado (`device_id` da câmera/gateway pareado, `source = "sensor"`) | Registra metadados do snapshot horário já gravado no `snapshot_store` isolado |
| `snapshot.quarantine` | `snapshot.quarantined` | `coordenador` \| `admin` (`source ∈ {"hub", "api"}`) | Isola snapshot por defeito de privacidade, D4 ou CLPI; bloqueia leitura de `pesquisa` |
| `snapshot.expire_retention` | `snapshot.retention_expired` | `admin` \| serviço de retenção autorizado (`source ∈ {"api", "hub"}`) | Confirma expiração do prazo D2 / descarte definitivo e remoção do objeto no `snapshot_store` |
| `snapshot.correct` | `snapshot.corrected` | `coordenador` \| `admin` (`source ∈ {"hub", "api"}`) | Correção compensatória de metadados não-imutáveis (`retention_class`, `quarantine_reason_kind`) com `supersedes_event_id` e `reason` |

> **Adendo à taxonomia (`events/README.md` §2.9):** a taxonomia já registrava
> `snapshot.captured` e `snapshot.retention_expired`. Seguindo o padrão dos
> demais contratos (`receipt.md`, `incident-decision-events.md`,
> `closure-workflow.md`), este contrato explicita os comandos correspondentes
> (`snapshot.capture`, `snapshot.expire_retention`) e adiciona
> `snapshot.quarantine` (`snapshot.quarantined`) e `snapshot.correct`
> (`snapshot.corrected`, derivado da regra 1 de `events/README.md` §1).

### 5.2 Regras por comando

#### `snapshot.capture`
- **Pré-condições:**
  1. Gate institucional ativo em ambiente real: protocolo `#95` aprovado,
     decisões `D2` e `D3` registradas, `camera_ref` existente no inventário com
     `type = "camera"`, `state = "active"` e `pairing.status = "paired"`, e
     `place_id` ativo (incluindo CLPI vigente se `requires_community_approval = true`).
     Enquanto `#95` ou `D2`/`D3` estiverem pendentes, ambiente operacional
     rejeita com **`MEDIA_PROTOCOL_NOT_APPROVED` (403 / 422)**.
  2. `device_id` do envelope corresponde à credencial autenticada do gateway/câmera.
  3. `source = "sensor"`; `capture_mode = "scheduled_hourly"`.
  4. `storage_store_kind = "isolated_snapshot_store"` e `storage_ref` válido no
     `snapshot_store` (nunca stream, nunca inline binary).
  5. `privacy_profile` conforme §3.1 (`audio_present=false`,
     `biometric_processing=false`, `exif_stripped=true`, `mask_applied=true`).
  6. Slot `(place_id, camera_ref, hourly_slot_utc)` ainda livre.
  7. A `camera_ref` não está suspensa por quarentena de privacidade pendente de
     revalidação (`mask_defect`, `framing_drift` ou `protocol_breach`); violação
     rejeita **`CAMERA_PRIVACY_REVALIDATION_REQUIRED` (409)**.
- **Conflitos/rejeições:** `MEDIA_PROTOCOL_NOT_APPROVED`,
  `SNAPSHOT_STORE_ISOLATION_VIOLATION`, `INLINE_MEDIA_FORBIDDEN`,
  `BIOMETRICS_OR_AUDIO_FORBIDDEN`, `PRIVACY_PROFILE_NONCOMPLIANT`,
  `HOURLY_SLOT_ALREADY_CAPTURED` (409), `COMMUNITY_APPROVAL_REQUIRED` (409),
  `CAMERA_INACTIVE_OR_UNPAIRED` (409),
  `CAMERA_PRIVACY_REVALIDATION_REQUIRED` (409).

#### `snapshot.quarantine`
- **Pré-condições:** `snapshot_ref` em `state = "captured"`; `base_version`
  correspondente; `reason_kind` válido (§3); ator `coordenador` ou `admin`.
- **Efeito:** move para `quarantined`; revoga imediatamente emissão de URLs
  mediadas/acessos ao `snapshot_store` para `pesquisador`. Quando
  `reason_kind ∈ {mask_defect, framing_drift, protocol_breach}`, a mesma
  aplicação transacional suspende novas capturas da `camera_ref` até correção e
  revalidação explícita do dispositivo.

#### `snapshot.expire_retention`
- **Pré-condições:** `snapshot_ref` em `state ∈ {"captured", "quarantined"}`;
  autorização `admin` (ou job sistêmico auditado vinculado ao papel `admin`
  conforme `ACCESS_MATRIX.md` §3: `admin → administrar retenção`); confirmação
  de que o prazo `retain_until` expirou **ou** existe determinação de descarte
  por quarentena/D4/CLPI; exclusão física no `snapshot_store` verificada antes
  da confirmação.
- **Efeito:** `state → "retention_expired"`, `expired_at = server_timestamp`,
  `purged_from_store = true`.

#### `snapshot.correct`
- **Pré-condições:** `supersedes_event_id` existe; `reason` obrigatório (sem
  PII); `field` ∈ lista corrigível (`retention_class`, `consent_notice_ref`,
  `quarantine_reason_kind`); nunca altera `storage_ref`, `content_sha256`,
  `captured_at`, `camera_ref`, `place_id` ou bytes da imagem.
- **Efeito em `retention_class`:** o servidor recalcula `retain_until` na mesma
  aplicação atômica da correção, usando a classe corrigida e a regra D2 vigente;
  se a nova data já estiver vencida, o snapshot entra na fila obrigatória de
  `snapshot.expire_retention`. Não é permitido corrigir a classe preservando o
  prazo calculado pela classe anterior.

### 5.3 Exemplos inline válidos no `command-envelope.schema.json`

Todos os identificadores e hashes abaixo são **sintéticos**.

#### Exemplo 1 — Request `snapshot.capture` (`source = "sensor"`, loja isolada e máscara aplicada)

```json
{
  "schema_version": "1.0.0",
  "command": "snapshot.capture",
  "idempotency_key": "1c2d3e4f-0501-4aaa-8bbb-cccccccccccc",
  "actor_id": "svc_synth_cam_gw_01",
  "device_id": "cam-synth-ferv-01",
  "occurred_at": "2026-11-26T13:00:05Z",
  "payload": {
    "snapshot_ref": "snp_synth_0001",
    "place_id": "plc_synth01",
    "camera_ref": "cam-synth-ferv-01",
    "captured_at": "2026-11-26T13:00:00Z",
    "capture_mode": "scheduled_hourly",
    "protocol_version": "1.0.0",
    "privacy_profile": {
      "mask_applied": true,
      "mask_profile_ref": "msk_plc_synth01_v1",
      "resolution_class": "low_res_anonymized",
      "max_width_px": 1280,
      "max_height_px": 720,
      "audio_present": false,
      "exif_stripped": true,
      "biometric_processing": false
    },
    "storage_store_kind": "isolated_snapshot_store",
    "storage_ref": "snpstore://sa-east-1/plc_synth01/2026/11/26/snp_synth_0001.jpg",
    "content_sha256": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
    "content_type": "image/jpeg",
    "byte_size": 84210,
    "retention_class": "r8_scientific_hourly",
    "consent_notice_ref": "d3_notice_synth_01",
    "community_approval_ref": "comm_app_synth_01",
    "source": "sensor"
  }
}
```

#### Exemplo 2 — Response `applied` para `snapshot.capture`

```json
{
  "event_id": "1c2d3e4f-0502-4aaa-8bbb-cccccccccccc",
  "status": "applied",
  "server_timestamp": "2026-11-26T13:00:06Z",
  "entity": "media_snapshot",
  "entity_id": "snp_synth_0001",
  "version": 1,
  "error": null
}
```

#### Exemplo 3 — Response `duplicate` (retry F3 com a mesma `idempotency_key`)

```json
{
  "event_id": "1c2d3e4f-0502-4aaa-8bbb-cccccccccccc",
  "status": "duplicate",
  "server_timestamp": "2026-11-26T13:00:06Z",
  "entity": "media_snapshot",
  "entity_id": "snp_synth_0001",
  "version": 1,
  "error": null
}
```

#### Exemplo 4 — Request `snapshot.quarantine` (`coordenador` bloqueia snapshot por desvio de enquadramento)

```json
{
  "schema_version": "1.0.0",
  "command": "snapshot.quarantine",
  "idempotency_key": "1c2d3e4f-0503-4aaa-8bbb-cccccccccccc",
  "actor_id": "act_synth_coord01",
  "device_id": "dev_synth_hub01",
  "occurred_at": "2026-11-26T13:18:00Z",
  "payload": {
    "snapshot_ref": "snp_synth_0001",
    "base_version": 1,
    "quarantine_reason_kind": "framing_drift",
    "reason": "Ventania deslocou angulo da camera alem da zona mascarada aprovada.",
    "source": "hub"
  }
}
```

#### Exemplo 5 — Request `snapshot.expire_retention` (`admin` confirma expurgo físico do `snapshot_store`)

```json
{
  "schema_version": "1.0.0",
  "command": "snapshot.expire_retention",
  "idempotency_key": "1c2d3e4f-0504-4aaa-8bbb-cccccccccccc",
  "actor_id": "act_synth_admin01",
  "device_id": "dev_synth_admin01",
  "occurred_at": "2026-12-26T13:05:00Z",
  "payload": {
    "snapshot_ref": "snp_synth_0001",
    "base_version": 2,
    "expiration_reason": "quarantine_disposal",
    "purged_from_store": true,
    "source": "api"
  }
}
```

#### Exemplo 6 — Response `rejected` (tentativa de persistir snapshot no store de stream)

```json
{
  "event_id": "00000000-0000-4000-8000-000000000000",
  "status": "rejected",
  "server_timestamp": "2026-11-26T14:00:02Z",
  "entity": "media_snapshot",
  "entity_id": "snp_synth_0002",
  "version": 1,
  "error": {
    "code": "SNAPSHOT_STORE_ISOLATION_VIOLATION",
    "message": "Snapshot cientifico nunca pode ser persistido no mesmo store ou endpoint do stream ao vivo.",
    "details": {
      "storage_store_kind": "live_stream_buffer",
      "camera_ref": "cam-synth-ferv-01"
    }
  }
}
```

#### Exemplo 7 — Response `rejected` (tentativa de acesso por papel sem permissão)

```json
{
  "event_id": "00000000-0000-4000-8000-000000000000",
  "status": "rejected",
  "server_timestamp": "2026-11-26T14:10:00Z",
  "entity": "media_snapshot",
  "entity_id": "snp_synth_0001",
  "version": 1,
  "error": {
    "code": "FORBIDDEN_ROLE",
    "message": "Leitura de media_snapshot e restrita ao papel pesquisa (e governanca autorizada); acesso negado para display_tv.",
    "details": {
      "actor_role": "display_tv",
      "matrix_negative_case": "N6"
    }
  }
}
```

---

## 6. Autorização por papel e restrição ao papel `pesquisa` (aceite #121)

Alinhado estritamente à linha **`Mídia/snapshots (futuro #10)`** de
[`../security/ACCESS_MATRIX.md`](../security/ACCESS_MATRIX.md) §3 e aos casos
negativos **N3, N4, N6, N7, N8, N9 e N10** (§4):

| Papel (`ACCESS_MATRIX.md` §1) | Ação na matriz (`Mídia/snapshots`) | Comandos permitidos | Leitura de `media_snapshot` e `snapshot_store` |
|---|---|---|---|
| **`pesquisador`** (papel `pesquisa`) | `R(minimizada)` | Nenhum (somente leitura) | **Papel destinatário principal:** lê metadados minimizados e acessa artefatos já mascarados (`state = "captured"`) mediante solicitação autenticada e auditada, **somente** após aprovação de `#95 + D2 + D3`. `camera_ref` é pseudonimizado no export (`data-dictionary.md` §6); jamais acessa imagens em `quarantined`, stream bruto ou `snapshot_store` sem mediação |
| `coordenador` | `R(ter, política)` | `snapshot.quarantine`, `snapshot.correct` | Governança territorial e auditoria de conformidade conforme política aprovada (#95); não consome como base de decisão automática nem exporta fora do rito de pesquisa |
| `admin` | `administrar retenção` | `snapshot.expire_retention`, `snapshot.quarantine`, `snapshot.correct` | Administração de ciclo de vida, retenção e expurgo físico (`purged_from_store`); acesso ao conteúdo binário bloqueado por padrão (somente hash/metadados técnicos e auditoria de retenção — N8) |
| `operador` | `capturar sob consentimento` | Apenas captura mediada pelo protocolo quando o desenho de campo (#95/D3) prever acionamento em campo; no modo automático, apenas `svc/sensor` pareado emite `snapshot.capture` | **Nenhum acesso** ao acervo histórico de `snapshot_store` nem a exportações de pesquisa |
| `turista` | `consultar própria (direito)` | Nenhum | **Nenhum acesso** operacional ou de pesquisa. Eventual exercício de direito do titular (LGPD art. 18 — acesso/eliminação sobre captura em faixa horária específica) segue exclusivamente o procedimento institucional **D4** (`RETENTION_POLICY.md` §6) mediado pelo encarregado/coordenação — nunca endpoint público nem enumeração (N7, N9) |
| `gerente` | `—` (proibido) | Nenhum (`FORBIDDEN_ROLE` 403) | **PROIBIDO** — não lê snapshots de pesquisa nem metadados do `snapshot_store` |
| `agencia_guia` | `—` (proibido) | Nenhum (`FORBIDDEN_ROLE` 403) | **PROIBIDO** (N3) |
| `display_tv` | `—` (proibido) | Nenhum (`FORBIDDEN_ROLE` 403) | **PROIBIDO** (N6) — snapshots científicos jamais aparecem em TV/kiosk ou PWA público |

### 6.1 Garantias de entrega ao papel `pesquisa`

1. **Canal dedicado e auditado:** leitura pelo papel `pesquisador` ocorre
   exclusivamente via endpoints de pesquisa autenticados (§7), com registro em
   log de auditoria (`actor_id`, `snapshot_ref`, `purpose`, `server_timestamp` —
   `THREAT_MODEL.md` §3.5-R).
2. **Sem URL pública nem acesso direto ao bucket:** o `snapshot_store` possui
   `BlockPublicAccess` 100%; quando o acesso à imagem mascarada for liberado
   pós-`#95`, a API entrega via *proxy* autenticado ou URL assinada efêmera
   (TTL máximo curto, ex. `PT5M`, vinculada ao pedido auditado) — jamais URL
   estática reutilizável.
3. **Separação de finalidade:** `pesquisador` lê apenas snapshots de `places`
   ativos com `state = "captured"` (nunca `quarantined` nem `retention_expired`)
   e sem dados `pii` operacionais (`N4`).

---

## 7. Consultas de resultado e reconciliação F3/F4

Conformes à regra 2 de [`events/README.md`](./events/README.md) §1 e
[`monitoring-session.md`](./monitoring-session.md) §7:

| Consulta prevista | Uso | Quem acessa |
|---|---|---|
| `GET /v1/commands/{idempotency_key}` | Retry em memória (F3) pelo *scheduler*/emissor — retorna confirmação original | Emissor (`actor_id + device_id`), `coordenador`, `admin` |
| `GET /v1/media_snapshots?place_id={p}&camera_ref={c}&hourly_slot_utc={slot}` | Reconciliação pós-restart (F4) pela chave natural do slot horário — evita recaptura ou duplicidade na mesma hora | Emissor (`camera_ref` própria), `coordenador`, `admin` |
| `GET /v1/media_snapshots/{snapshot_ref}` | Metadados e estado corrente (`version`, `state`, `retain_until`, `purged_from_store`) | `coordenador`, `admin` |
| `GET /v1/research/media_snapshots?place_id={p}&from={utc}&to={utc}` | Listagem minimizada para `pesquisa` (`snapshot_ref` pseudonimizado, `place_id`, `camera_ref` pseudonimizado, `hourly_slot_brt`, `protocol_version`, `privacy_profile.resolution_class`) — **retorna `403/503 MEDIA_PROTOCOL_NOT_APPROVED` enquanto `#95 + D2 + D3` estiverem bloqueados** | `pesquisador`, `coordenador` (conforme §6) |
| `GET /v1/research/media_snapshots/{snapshot_ref}/artifact` | Download/entrega mediada e auditada da imagem já mascarada no `snapshot_store` — **bloqueado até `#95 + D2 + D3`** | `pesquisador` (somente `state = "captured"`) |

---

## 8. Qualidade, dicionário e dataset sintético

1. **[`data-dictionary.md`](./data-dictionary.md) (§6 e §7.1):** confirma a regra
   de que `media_snapshot` permanece fora das visões de pesquisa enquanto o
   protocolo `#95` + D2/D3 não forem aprovados; quando destravado por revisão
   futura do dicionário, apenas os metadados minimizados e o artefato com
   *privacy mask* entram na visão dedicada de pesquisa (`camera_ref` e
   `snapshot_ref` pseudonimizados, zero `actor_id`/`device_id`/`reason`
   operacional, zero dado pessoal).
2. **[`data-quality.md`](./data-quality.md):** métricas futuras aplicáveis após
   desbloqueio incluem completude de captura por janela operacional configurada
   (ex.: snapshots válidos / horas abertas esperadas), taxa de quarentena por
   defeito de máscara (`mask_defect`, `framing_drift`) e aderência de expurgo
   (`purged_from_store = true` após `retain_until`).
3. **[`synthetic-dataset.md`](./synthetic-dataset.md) (§5.10):** o contrato
   deste documento é 100% compatível com a regra `blocked_off` daquela spec —
   em cenários sintéticos com flag explícita `--enable-blocked`, apenas os
   metadados de `snapshot.captured` e `snapshot.retention_expired` circulam,
   sem binários.

---

## 9. Lacunas pendentes e decisões humanas vinculadas

Este contrato **não antecipa nem resolve** nenhuma decisão institucional ou de
campo:

| Pendência | Origem | O que define quando aprovada | Efeito neste contrato |
|---|---|---|---|
| **Protocolo de privacidade de mídia** (`docs/security/MEDIA_PRIVACY_PROTOCOL.md`) | Issue [#95](https://github.com/rafaloct/jalapao-monitor-v2/issues/95) (tarefa 10.1) | Regras concretas de enquadramento, *privacy masks*, resolução máxima, sinalização, acesso e proibição de biometria | Preenche `protocol_version`, `mask_profile_ref` e tetos de `privacy_profile` |
| **ADR da arquitetura de mídia** (`docs/adr/0005-media-pipeline.md`) | Issue [#96](https://github.com/rafaloct/jalapao-monitor-v2/issues/96) (tarefa 10.2) | Topologia câmera → gateway → WebRTC/LL-HLS, scheduler separado, custos e banda do Jalapão | Fixa o meio concreto de `snapshot_store` e `media_gateway` |
| **Decisão D2 (Retenção de mídia)** | `ACCESS_MATRIX.md` §8, `RETENTION_POLICY.md` R8 | Prazo definitivo de guarda do snapshot científico e técnica de expurgo | Fixa `retention_class` e cálculo de `retain_until` |
| **Decisão D3 (Consentimento e avisos)** | `ACCESS_MATRIX.md` §8, `RETENTION_POLICY.md` §7 | Base legal, sinalização física/digital ao turista e condições de coleta | Preenche `consent_notice_ref` e libera captura |
| **Decisão D4 (Direitos do titular)** | `ACCESS_MATRIX.md` §8, `RETENTION_POLICY.md` §6 | Canal, verificação de identidade e prazo de resposta | Regula o fluxo excepcional de `turista` + `quarantine_reason_kind = "titular_request_d4"` |
| **Hardware, instalação em campo e aprovação CLPI local** | Epic [#10](https://github.com/rafaloct/jalapao-monitor-v2/issues/10) (`#manual`) | Aquisição/instalação de câmera física e autorização comunitária específica | Pré-requisito para sair de `BLOCKED` |

---

## 10. Fora de escopo e plano de validação

### 10.1 Fora de escopo

- Redação do protocolo de privacidade de mídia
  (`docs/security/MEDIA_PRIVACY_PROTOCOL.md`, issue #95) ou da ADR de mídia
  (`docs/adr/0005-media-pipeline.md`, issue #96).
- Implementação de API v1 (`/v1/commands`, `/v1/media_snapshots`,
  `/v1/research/media_snapshots`), *media gateway*, *scheduler*, buckets S3 ou
  alteração de código em `lib/`, `hub/` ou `ops/pocketbase/`.
- Ativação de câmera física, armazenamento de imagens reais ou alteração da
  matriz de acesso aprovada (`docs/security/ACCESS_MATRIX.md`).
- Cartografia/DRP — domínio separado (`AGENTS.md`).

### 10.2 Plano de validação e conferência de aceite (#121)

1. **Critérios de aceite da issue #121:**
   - **Metadata completo (`atrativo`, `timestamp`, `câmera`, `protocolo/versão`):**
     coberto no §3 (`place_id`, `captured_at` / `hourly_slot_utc` /
     `hourly_slot_brt` / `server_timestamp`, `camera_ref`, `protocol_version` +
     `privacy_profile`).
   - **Snapshot nunca no mesmo store do stream:** coberto no §1, §1.2-1, §2
     (arquitetura e tabela de fronteiras §2.1, invariantes de `storage_ref`
     §2.2, rejeição `SNAPSHOT_STORE_ISOLATION_VIOLATION` no Exemplo 6).
   - **Acesso restrito ao papel `pesquisa` conforme matriz:** coberto no §6
     (tabela completa alinhada a `ACCESS_MATRIX.md` §3 linha `Mídia/snapshots`,
     casos negativos N3/N4/N6/N7/N8/N9, entrega mediada §6.1, endpoints §7 e
     rejeição `FORBIDDEN_ROLE` no Exemplo 7).
2. **Validação sintática do envelope:** todos os 7 exemplos JSON inline do §5.3
   validam contra `docs/contracts/schema/command-envelope.schema.json` (JSON
   Schema Draft 2020-12).
3. **Revisão documental:** links locais resolvidos no checkout, zero erro de
   whitespace (`git diff --check`), nenhum segredo ou PII real, alteração
   estritamente dentro de `docs/contracts/media-snapshot.md` (além da marcação
   da fila no protocolo do loop).
