# Contrato — Registro de práticas de sustentabilidade (`sustainability_practices`)

- **Status:** `PROPOSED` — recorte do epic [#8](https://github.com/rafaloct/jalapao-monitor-v2/issues/8) (tarefa 8.2 da [decomposição](../proposals/EPIC_DECOMPOSITION.md), Issue [#93](https://github.com/rafaloct/jalapao-monitor-v2/issues/93)).
- **Escopo:** especificação do registro auditável de **práticas de sustentabilidade** dos empreendimentos turísticos — ciclo de vida (`declarada` / `documentada` / `verificada` / `expirada` / `revogada`), fonte, validade, evidência e **regra estrita anti-score-opaco**. Cobre monitoramento turístico apenas; cartografia/DRP é domínio separado (`AGENTS.md`).
- **Depende de:**
  - [Matriz de Acesso](../security/ACCESS_MATRIX.md) (ata na [#13](https://github.com/rafaloct/jalapao-monitor-v2/issues/13) — papéis `gerente`, `coordenador`, `pesquisador`, `turista`, `admin`)
  - [Política de Timezone](../TIMEZONE_POLICY.md) (datas de validade civis em BRT = `America/Sao_Paulo`, armazenamento em UTC)
  - [Envelope de comandos](./monitoring-session.md) (#23) e [taxonomia de eventos](./events/README.md) (#97) para trilha imutável e correções
  - [Indicadores do empreendimento](./enterprise-indicators.md) (#117) e [indicadores ambientais](./environmental-indicators.md) (#94)
- **Nota:** nenhuma API ou collection PocketBase é implementada neste documento — trata-se de especificação para revisão.

---

## 1. Princípios e regra anti-score-opaco

1. **Nenhuma métrica composta sem insumos auditáveis (anti-score-opaco).** É **proibido** gerar nota única, selo composto, estrelas, percentual global ou ranking sintético de sustentabilidade (ex.: *"Selo Verde 87%"* ou *"Nota A"*) sem que **todos** os itens individuais que o compõem estejam explicitamente listados com seu estado (`declarada`, `documentada`, `verificada`, `expirada`, `revogada`), fonte, data de atualização e validade.
2. **Proibição de soma heterogênea disfarçada.** Práticas **autodeclaradas** (`declarada`) jamais podem ser exibidas ou agregadas como se fossem **verificadas** (`verificada`). Qualquer consolidação pública ou gerencial deve exibir separadamente as contagens por nível de verificação (ex.: `3 verificadas · 2 documentadas · 1 declarada`).
3. **Sem aprovação tácita ou permanente.** Toda prática possui prazo de validade (`valid_until`); expirado o prazo, o estado cai automaticamente para `expirada` — nunca permanece `verificada` por inércia.
4. **Zero PII na evidência e na projeção pública.** Documentos, protocolos ou links de evidência não podem expor nomes pessoais, CPFs, telefones ou endereços residenciais (alinhado a `ACCESS_MATRIX.md` §2).
5. **Série imutável e retificação auditável.** Registros não são apagados silenciosamente (`DELETE` proibido); alterações ou invalidações geram novo evento ligado ao registro anterior (`supersedes_event_id`).

---

## 2. Estados da prática e transições autorizadas

Cada prática vinculada a um empreendimento/atrativo (`place_id` / `enterprise_id`) possui exatamente um estado vigente derivado da série de eventos:

| Estado | Significado | Exige evidência? | Quem pode emitir | Exibição pública permitida |
|---|---|---|---|---|
| **`declarada`** | O empreendimento informou que adota a prática | Não (apenas descrição padronizada + data) | `gerente` (`emp`), `coordenador` (`ter`), `admin` | Somente com rótulo explícito *"autodeclarada pela gestão (não verificada)"* |
| **`documentada`** | A prática possui documento/comprovante anexado ou referenciado (licença, certificado, nota fiscal, ata, foto sem PII) | **Sim** (`evidence_ref` + `evidence_kind` + `source_label`) | `gerente` (`emp`), `coordenador` (`ter`), `admin` | Rótulo *"documentada pela gestão (aguardando verificação)"* |
| **`verificada`** | Instância competente conferiu a evidência/inspeção e validou a vigência | **Sim** (`evidence_ref` + `verifier_role` + `verification_method` + `valid_until`) | **`coordenador`** (`ter`) ou **`admin`** (proibido auto-verificação pelo `gerente`) | Rótulo *"verificada por [órgão/coordenação] até MM/AAAA"* |
| **`expirada`** | Passou de `valid_until` sem renovação verificada | — | Derivado automaticamente pelo servidor (âncora BRT/UTC) | Não conta como ativa; opcionalmente *"validade expirada em MM/AAAA"* |
| **`revogada`** | Prática retirada pelo empreendimento ou invalidada após auditoria/descumprimento | Sim (`revocation_reason_code`) | `gerente` (retirada própria), `coordenador`, `admin` | Não exibida como ativa na vitrine pública |

### 2.1 Invariantes de transição

- **Separação de funções:** o mesmo `actor_id` que registrou `declarada` ou `documentada` pelo empreendimento **não pode** promover a prática para `verificada`.
- **Rebaixamento automático por validade:** se `server_timestamp > valid_until`, a projeção vigente devolve `expirada` mesmo antes de novo comando humano.
- **Correção compensatória:** erros de preenchimento usam evento de correção (`practice.corrected`) preservando histórico e proveniência.

---

## 3. Modelo de registro e campos obrigatórios

Cada item `sustainability_practice_record` tem taxonomia controlada (sem texto livre solto como fonte principal de verdade):

| Campo | Tipo | Classe (`ACCESS_MATRIX`) | Regra |
|---|---|---|---|
| `practice_record_id` | string opaco | `operacional` | ID imutável do vínculo empreendimento × prática |
| `enterprise_id` / `place_id` | string opaco | `publico` | Escopo do empreendimento/atrativo |
| `practice_code` | enum / catálogo | `publico` | Código de catálogo versionado (ex.: `waste_sorting`, `solar_energy`, `effluent_treatment`, `local_hiring`, `trail_erosion_control`, `accessibility_adaptation`, `environmental_briefing`) |
| `status` | enum | `publico` | `declarada \| documentada \| verificada \| expirada \| revogada` |
| `source_role` | enum | `publico` | Papel emissor (`gerente \| coordenador \| admin`) |
| `source_label` | string | `publico` | Identificação institucional da fonte (ex.: `"Gestão do empreendimento"`, `"Coordenação UFT/SEPLAN"`, `"Naturatins"`) — sem nome pessoal |
| `evidence_kind` | enum \| null | `operacional` | `license \| certificate \| invoice \| inspection_report \| photo_public_safe \| institutional_record \| none` |
| `evidence_ref` | string \| null | `operacional` | Referência opaca ao documento no cofre/repositório autorizado (nunca URL com token ou PII); obrigatório para `documentada` e `verificada` |
| `verification_method` | enum \| null | `publico` | `document_review \| field_visit \| official_registry` — obrigatório quando `status = verificada` |
| `declared_at` | RFC 3339 UTC | `publico` | Timestamp autoritativo do registro inicial (`server_timestamp`) |
| `verified_at` | RFC 3339 UTC \| null | `publico` | Timestamp da verificação independente |
| `valid_until` | RFC 3339 UTC | `publico` | Fim de vigência calculado sobre fim do dia civil BRT (`TIMEZONE_POLICY.md`) |
| `actor_id` / `device_id` | string | `operacional` | Proveniência do envelope de comando; nunca exposta a `turista`/`pesquisa` |

---

## 4. Comandos e ciclo de vida (alinhado ao envelope #23)

Qualquer futura API v1 que implemente este contrato deve reutilizar o envelope `POST /v1/commands` (`idempotency_key`, `schema_version`, `actor_id`, `device_id`, `occurred_at`):

1. `sustainability.declare`: registra prática no estado `declarada` (ou `documentada` se já vier com `evidence_kind` + `evidence_ref` válidos).
2. `sustainability.attach_evidence`: anexa referência de evidência e promove `declarada → documentada`.
3. `sustainability.verify`: exclusivo `coordenador` / `admin`; valida `evidence_ref`, define `verification_method` e `valid_until`, promove `documentada → verificada`.
4. `sustainability.revoke`: move qualquer estado ativo para `revogada` com motivo codificado.
5. `sustainability.correct`: retifica metadados apontando `supersedes_event_id`.

---

## 5. Projeções permitidas e proibidas (por audiência)

| Audiência | O que recebe | O que é proibido |
|---|---|---|
| **`turista` / público** (`public_place_profile`) | Lista auditável por prática contendo: `practice_code`, rótulo legível, `status` (`declarada`/`documentada`/`verificada`), `source_label`, `valid_until` em BRT | `evidence_ref` bruto, documentos internos, `actor_id`, `device_id`, qualquer score numérico opaco ou ranking sem lista de insumos |
| **`gerente`** (`emp`) | Histórico completo do próprio empreendimento, motivos de rejeição/revogação e datas de vencimento próximas | Ver/editar práticas de outro empreendimento; aprovar/verificar a própria prática |
| **`coordenador`** (`ter`) | Visão territorial para triagem de `documentada → verificada`, alertas de vencimento e trilha de correções | Scores compostos opacos sem desagregação |
| **`pesquisador`** (`pesquisa`) | Séries agregadas por tipo de prática, município e nível de verificação | PII, documentos privados ou identificadores de pessoa |

---

## 6. Critérios de aceite para futura implementação

- [ ] Nenhuma rota pública ou gerencial calcula ou exibe score composto sem retornar os itens auditáveis individuais, seus estados e prazos de validade.
- [ ] Tentativa de auto-verificação pelo mesmo `actor_id` ou pelo papel `gerente` é rejeitada com erro de autorização (`403`).
- [ ] Prática com `valid_until` vencido em horário de Brasília (`America/Sao_Paulo`) deixa de ser projetada como `verificada` automaticamente.
- [ ] Ausência de práticas cadastradas é exibida como *"Nenhuma prática registrada"* (nunca como *"0% sustentável"*).
