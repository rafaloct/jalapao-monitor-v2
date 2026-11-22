# Contrato de Governança CLPI e Cofre Comunitário Segregado (AUD-5)

- **Status:** Implementado (`AUD-5` — backend PocketBase + domínio Hub + estrutura de cofre alinhada à `AWS-2`)
- **Versão da política:** `2026-11-22-aud5-v1` (`data/community_vault/vault_policy_v1.json`)
- **Base normativa verificada:** `docs/research/NORMAS-VERIFICADAS-JALAPAO.md`
  - **Convenção nº 169 da OIT** (Decreto Federal nº 10.088/2019): Consulta Livre, Prévia e Informada (CLPI).
  - **Lei Federal nº 15.180/2025**, art. 2º, VIII e art. 3º, II: participação ativa de povos e comunidades tradicionais na gestão do turismo comunitário em UCs.
  - **LGPD (Lei nº 13.709/2018)**, art. 6º (III/VII) e art. 11: minimização, segurança e proteção reforçada de dados sensíveis de comunidades tradicionais.
  - **IN SECTUR-TO nº 002/2022** (DOE-TO nº 6.091, 19/05/2022), art. 2º, parágrafo único: **isenção expressa de CADASTUR** para as Associações Quilombolas de Mumbuca, Rio Novo, Carrapato, Boa Esperança e Prata e para condutores locais.

---

## 1. Endurecimento do funil de consentimento (`pending -> active`)

Nenhum atrativo pode transitar de `pending` (ou `approved`/`rejected`/`archived`) para `active` sem registro formal de deliberação comunitária (CLPI). O bloqueio é imposto simultaneamente no **PocketBase** (`1795400000_aud5_clpi_and_community_segregation.js`) e na **camada de domínio do Hub** (`hub/src/lib/clpi-governance.ts`).

### 1.1 Requisitos cumulativos para `pending -> active`

1. **Autenticação e papel autorizado:** `@request.auth.id != ""` com papel `lideranca_comunitaria`, `coordenador`, `gestor` ou `admin`.
2. **Registro imutável em `community_approvals`:**
   - `decision = "approved"`
   - `association_id` pertencente ao catálogo territorial (`community_associations`), incluindo `ascofagaita` e `povoado_do_prata`
   - `minutes_ref` (referência da ata/deliberação comunitária, ex.: `ATA-ASCOFAGAITA-2026-04`)
   - `representative_role` (cargo institucional da liderança, sem coleta de CPF)
   - `public_projection_allowed = true`
   - `decided_at` em UTC
3. **Ausência de veto e de bloqueio de privacidade:**
   - `community_approval_status != "rejected"`
   - `public_layer_visibility` não pode ser `blocked_private_residence` nem `restricted_community`
4. **Vínculo em `places`:**
   - `community_approval_status = "approved"`
   - `community_association_id`, `community_approved_by`, `community_approved_at` e `community_approval_record_id` preenchidos
5. **Proteção contra bypass na criação (`POST /places`):**
   - Criação de novos registros em campo continua permitida apenas com `status = "pending"`.
   - Criação direta com `status = "active"` via API exige exatamente os mesmos requisitos CLPI.
6. **Dispensa de CADASTUR (IN SECTUR-TO nº 002/2022, art. 2º, P.Ú.):**
   - `cadastur_number` é opcional e **nunca** bloqueante para associações quilombolas/comunitárias (`cadastur_exempt = true`).

### 1.2 Associações territoriais catalogadas

| `slug` | Associação | Município | `cadastur_exempt` |
|---|---|---|---|
| `ascofagaita` | ASCOFAGAITA — Região do Formiga | Mateiros | `true` |
| `povoado_do_prata` | Associação Quilombola do Povoado do Prata | São Félix do Tocantins | `true` |
| `quilombo_mumbuca` | Associação Comunitária — Povoado Mumbuca | Mateiros | `true` |
| `quilombo_rio_novo` | Associação Quilombola do Rio Novo | Mateiros | `true` |
| `quilombo_carrapato` | Associação Quilombola do Carrapato | Mateiros | `true` |
| `quilombo_boa_esperanca` | Associação Quilombola de Boa Esperança | Mateiros | `true` |

---

## 2. Segregação de dados comunitários da camada pública

### 2.1 Fronteira absoluta entre camadas

| Camada | Conteúdo permitido | Acesso público / Hub / CSV |
|---|---|---|
| **Camada Pública Operacional** (`places`, `visits`, `place_visits`, `reservations`, exports CSV) | Somente atrativos `status = "active"`, `public_layer_visibility = "public_approved"`, códigos efêmeros `G-###`, ocupação e metadados de governança sem PII. | Permitido (somente leitura filtrada) |
| **Cofre Comunitário Segregado** (`community_vault_manifest` + bucket S3 WORM) | `pontos_mapa_falado.geojson` bruto, áudios de entrevistas, TCLEs assinados, atas CLPI completas, marcos/limites fundiários (FCP/INCRA), residências privadas e áreas sagradas. | **PROIBIDO** (`public_export_allowed = false`, leitura restrita a `lideranca_comunitaria \| coordenador \| admin`) |

### 2.2 Regras de sanitização de `pontos_mapa_falado.geojson`

Implementadas em `hub/src/lib/community-vault.ts` (`sanitizeCommunityGeoJsonForPublicLayer`):

- **Categorias bloqueadas na projeção pública:** `residencia_privada`, `area_sagrada`, `limite_fundiario_fcp`, `limite_fundiario_incra`, `coleta_restrita`.
- **Categorias permitidas apenas com CLPI aprovado + `place_id` ativo:** `atrativo_turistico_autorizado`, `ponto_apoio_comunitario`, `prainha_autorizada`, `trilha_autorizada`.
- **Propriedades removidas integralmente antes de qualquer projeção pública:** `audio_ref`, `audio_url`, `tcle_ref`, `tcle_id`, `interviewee_name`, `informant_name`, `cpf`, `rg`, `phone`, `contact_phone`, `residence_owner`, `owner_personal_id`, `incra_code`, `fcp_process`, `car_private_id`, `private_notes`.

---

## 3. Alinhamento ao bucket S3 Object Lock WORM (handoff para AWS-2)

A estrutura definida em `data/community_vault/vault_policy_v1.json` e `data/community_vault/manifest.schema.json` estabelece o contrato que a tarefa `AWS-2` provisionará em `sa-east-1`:

- **Região:** `sa-east-1` (residência de dados no Brasil — LGPD / Lei nº 14.129/2021).
- **Bucket:** prefixo `jalapao-clpi-worm` (ex.: `jalapao-clpi-worm-sa-east-1`), com `BlockPublicAccess` 100% ativo e versionamento habilitado.
- **Object Lock (WORM):** modo `COMPLIANCE`, retenção padrão de `3650` dias (10 anos) para lastro probatório FCP/INCRA e trilha CLPI.
- **Criptografia:** `SSE-KMS` com chave dedicada (`alias/jalapao-clpi-community-vault`).
- **Layout de chaves S3:**
  - `{association_id}/geojson/{version}/pontos_mapa_falado.geojson`
  - `{association_id}/audios/{year}/{asset_id}.{ext}`
  - `{association_id}/tcles/{year}/{asset_id}.pdf`
  - `{association_id}/atas-clpi/{year}/{asset_id}.pdf`
  - `{association_id}/fundiario/{year}/{asset_id}.{ext}`
  - `{association_id}/manifests/{year}/{manifest_id}.json`
- **Integridade:** cada ativo indexado em `community_vault_manifest` carrega `sha256` (64 hex), `storage_uri`, `worm_retention_mode`, `worm_retain_until` (UTC) e `public_export_allowed = false`.

---

## 4. Invariantes preservados

- Collections operacionais existentes (`visits`, `place_visits`, `reservations`, `normative_capacities`, `manual_adjustment_events`) e contratos de eventos permanecem intocados.
- Nenhum dado comunitário real, áudio, TCLE ou GeoJSON bruto é versionado no Git (`data/community_vault/.gitignore`).
- A trava ecológica do Hub (`AUD-4`) continua bloqueando redirecionamento para atrativos com CLPI pendente, rejeitado ou bloqueados na camada pública.
