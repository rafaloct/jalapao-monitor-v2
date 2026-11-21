# Dicionário de dados + regras de anonimização para pesquisa

- **Status:** `PROPOSED` — recorte do epic
  [#11](https://github.com/rafaloct/jalapao-monitor-v2/issues/11) (tarefa 11.4
  da [decomposição](../proposals/EPIC_DECOMPOSITION.md)). Aguarda revisão na
  [#100](https://github.com/rafaloct/jalapao-monitor-v2/issues/100).
- **Escopo:** o **dicionário campo a campo** dos dados da plataforma —
  baseline PocketBase observado (§3), envelope e entidades canônicas já
  contratadas (§4–§5) e tipos registrados sem contrato detalhado (§6) — e as
  **regras de anonimização/pseudonimização** que produzem as visões de
  pesquisa (§1, §7). Monitoramento turístico apenas — cartografia/DRP é
  domínio separado.
- **Depende de:** classes de dados da matriz aprovada (ata na #13,
  [`../security/ACCESS_MATRIX.md`](../security/ACCESS_MATRIX.md) §2), política
  de retenção [`../security/RETENTION_POLICY.md`](../security/RETENTION_POLICY.md)
  (`DRAFT` — regras M1–M7 e linhas R1–R11), taxonomia de tipos
  [`events/README.md`](./events/README.md) (#97), schema observado em
  [`../POCKETBASE_SCHEMA.md`](../POCKETBASE_SCHEMA.md) e
  [`../TIMEZONE_POLICY.md`](../TIMEZONE_POLICY.md) (janelas civis BRT).
- **Consumidores previstos:** `research-export.md` (11.5 — o manifesto
  declara `dict_version` e as transformações aplicadas), `ai-data-gate.md`
  (12.1 — o gate só libera baseline sobre dados já minimizados por estas
  regras) e `synthetic-dataset.md` (15.2 — o gerador sintético respeita as
  classes e proibições declaradas aqui).
- **Convenção:** este documento **classifica e rege** os campos; não re-define
  tipos nem contratos. Em divergência entre este dicionário e o contrato
  detalhado de um tipo, prevalece o contrato — registrar a divergência na
  revisão da #100, nunca corrigi-la em silêncio.

## 1. Técnicas de transformação para pesquisa

Toda linha do dicionário declara a **classe** da matriz §2 e a **transformação
para a visão `pesquisa`**, uma das:

| Técnica | Definição |
|---|---|
| `manter` | Entra sem transformação — conteúdo `publico` ou dado já nascido minimizado (`pesquisa`) |
| `agregar` | Entra somente como estatística por `place_id` × período: contagem, soma, quartis, taxa, série temporal agregada — nunca como registro individual |
| `generalizar` | Entra com granularidade reduzida quando a célula < `k_min`: município → UF/região; instante → dia civil/faixa horária; valor exato → faixa declarada |
| `pseudonimizar` | Identificador/referência substituído por chave opaca **estável dentro do recorte exportado** (permite join interno do export); o mapa de resolução não é entregue e não é derivável da chave |
| `suprimir` | Nunca entra na visão `pesquisa` — nem bruto, nem transformado |
| `texto livre` | `pii`-adjacente (matriz §2: campo livre **pode conter** nome/telefone): suprimido por padrão; só entra após minimização declarada **e** varredura do detector versionado `pii_detector` com resultado limpo (spec de qualidade §3.6, [`data-quality.md`](./data-quality.md)) |

Regras transversais:

1. **A regra central da matriz §2 governa tudo:** `pii` nunca entra em
   exportação `pesquisa` sem minimização — neste dicionário, todo campo
   `pii` tem transformação explícita (§7.1) e nenhuma é `manter`.
2. **Pseudonimização por desenho (M4):** `*_ref` opacos (`group_ref`,
   `visit_ref`, `payment_ref`…) já são pseudônimos naturais — entram na
   visão `pesquisa` **somente** quando o vínculo interno do export exige
   chave (então `pseudonimizar`); quando o join não é necessário,
   `suprimir`. A chave pseudônima é derivada por export (sal do manifesto
   11.5); a resolução à identidade operacional permanece no backend.
3. **Anonimização é irreversível (M5, LGPD art. 12):** `generalizar` e
   `agregar` não admitem desfazimento na visão entregue; o limiar de célula
   mínima `k_min` é **lacuna D1** (RETENTION §3-R7/M5) — candidato
   organizado `k_min ≥ 5` para deliberação, nunca assumido como aprovado.
4. **Proibida reidentificação:** é vedado cruzar a visão `pesquisa` com
   fontes externas ou com o mapa operacional para reidentificar pessoa;
   export não carrega identificador que aponte para fora do próprio
   recorte (ex.: `receipt_number`, `device_id` real).
5. **Tempo em BRT civil:** agregações civis (`place_day`, `origin` por dia)
   usam dia civil `America/Sao_Paulo` convertido a UTC — meia-noite BRT =
   03:00 UTC ([`../TIMEZONE_POLICY.md`](../TIMEZONE_POLICY.md)); a
   transformação `generalizar` de instante ancora sempre no dia civil BRT.
6. **Classes que não entram:** `admin` (segredos, tokens, auditoria com
   material de credencial) é sempre `suprimir`; projeções `publico` não são
   dado de pesquisa (já nascem públicas — `public-place-content.md` §13).

## 2. O que é "visão de pesquisa"

Recorte lógico entregue ao papel `pesquisador` (matriz §3: `E(ter)` sobre
`D:pesquisa` minimizada) e à coordenação para estudo. Uma visão:

- contém somente campos cuja transformação é diferente de `suprimir`;
- nunca contém campo `pii` bruto nem `pii`-adjacente sem minimização
  declarada + detector limpo (regra `texto livre` acima);
- declara `dict_version` (SemVer deste documento) e `k_min` aplicado —
  insumos do manifesto de export (11.5);
- honra caso negativo **N4** da matriz: pesquisador nunca exporta PII
  operacional.

O formato do export, o manifesto e o lineage são da tarefa seguinte
(11.5) — aqui ficam os dados e as transformações que ele aplica.

## 3. Dicionário — baseline PocketBase (schema observado)

Campos conforme [`../POCKETBASE_SCHEMA.md`](../POCKETBASE_SCHEMA.md)
(auditado; collections sem `created`/`updated` autodate). Colunas:
`Classe` da matriz §2 e `Pesquisa` = transformação da visão (§1).

### 3.1 `places` — cadastro de atrativos

| Campo | Tipo | Classe | Pesquisa | Regra de minimização / nota |
|---|---|---|---|---|
| `id` | string | `publico` | `manter` | Identidade do atrativo já é pública (catálogo §2 matriz); chave de join do export |
| `name` | string | `publico` | `manter` | Catálogo público |
| `type` | select | `publico` | `manter` | Enum do schema |
| `latitude`/`longitude` | number | `publico` | `manter` | Atrativo cadastrado é localização pública conhecida (catálogo de atrativos) |
| `capacity_total` | number | `publico` | `manter` | Re-etiquetado **"limite de visitação"** na projeção pública (public-place-content §17; divergência registrada em environmental-indicators §11) |
| `owner_name` | string | `pii` | `suprimir` | Pessoa física proprietária/contato (RETENTION R4): nunca entra; em uso operacional legítimo é dado institucional do cadastro |
| `contact_phone` | string | `pii` | `suprimir` | Telefone do empreendimento/contato (R4): nunca entra |
| `status` | enum | `operacional` | `suprimir` | Ciclo de aprovação é governança interna, não dado de pesquisa |
| `description` | string | `publico` | `manter` | Descrição pública do atrativo; texto **editorial** (não livre de campo) — se virar livre, rebaixa a `texto livre` |
| `operating_hours` | string | `publico` | `manter` | Horário público |
| `photo_ids` | json | `publico` | `suprimir` | Mídia/imagem fora da visão de dados — depende do protocolo de mídia (epic #10, `media_snapshot` `BLOCKED`) |
| `created_by_tablet_id` | string | `operacional` | `suprimir` | Proveniência de dispositivo — pseudônimo interno; join de pesquisa não o exige |
| `created_at_v2` | datetime | `operacional` | `agregar` | Entra só como período de cadastro agregado |
| `approved_by_user_id` | string | `operacional` | `suprimir` | Ator aprovador — refs de ator não entram em pesquisa (data-quality §6) |
| `approved_at` | datetime | `operacional` | `suprimir` | Idem — trilha de aprovação interna |

### 3.2 `visits` — legado fervedouro (DashboardScreen)

| Campo | Tipo | Classe | Pesquisa | Regra de minimização / nota |
|---|---|---|---|---|
| `id` | string | `operacional` | `pseudonimizar` | Chave de vínculo interno quando o export carrega linha de grupo; `suprimir` em visão só-agregada |
| `group_id` | string | `operacional` | `pseudonimizar` | Idem — pseudônimo por desenho (M4) |
| `atrativo` | string | `publico` | `manter` | Nome do local → resolver a `place_id` na projeção legado→canônico |
| `tablet_id` | string | `operacional` | `suprimir` | Proveniência de dispositivo (pseudônimo interno) — não é dado de pesquisa |
| `pax_qty` | number | `operacional` | `agregar` | Não identifica pessoa — entra como total/média/distribuição por atrativo×período |
| `status` | string | `operacional` | `agregar` | Estados `fila/agua/concluido` viram taxas (desistência, conclusão) |
| `arrival_time`/`entry_time`/`exit_time` | datetime | `operacional` | `agregar` | Viram durações de espera/permanência e ocupação por faixa; granular individual só com `generalizar` a dia civil BRT + `k_min` |
| `capacity_limit` | number | `operacional` | `agregar` | Snapshot do limite operacional vigente — informativo; **nunca** capacidade ambiental (AGENTS.md; environmental §10) |
| `group_name` | string | `pii` | `suprimir` | Campo livre com nome de grupo/pessoa (matriz §2; RETENTION R5) — candidato a descontinuação na origem (M2) |
| `origin_city` | string | `pesquisa` | `generalizar` | Dado primário da pesquisa: município quando a célula ≥ `k_min`; UF/região abaixo dele |

### 3.3 `place_visits` — contador e reservas-checkin (v2)

| Campo | Tipo | Classe | Pesquisa | Regra de minimização / nota |
|---|---|---|---|---|
| `id` | string | `operacional` | `pseudonimizar` | Como `visits.id` |
| `place_id` | string | `publico` | `manter` | Referência a `places.id` (texto, sem relation) |
| `pax_qty` | number | `operacional` | `agregar` | Como `visits.pax_qty` |
| `arrival_time`/`entry_time`/`exit_time` | datetime | `operacional` | `agregar` | Como `visits.*` |
| `duration_minutes` | number | `operacional` | `agregar` | Derivável dos tempos; entra agregado |
| `status` | string | `operacional` | `agregar` | `visiting/exited/queued` |
| `tablet_id` | string | `operacional` | `suprimir` | Proveniência de dispositivo |
| `notes` | string | `pii`-adjacente | `suprimir` | Texto livre (matriz §2; M3) — supressão default; entrada excepcional só com minimização declarada + `pii_detector` limpo |
| `group_name` | string | `pii` | `suprimir` | Como `visits.group_name` (R5) |
| `origin_city` | string | `pesquisa` | `generalizar` | Como `visits.origin_city` |

### 3.4 `reservations` — pousada/restaurante

| Campo | Tipo | Classe | Pesquisa | Regra de minimização / nota |
|---|---|---|---|---|
| `id` | string | `operacional` | `pseudonimizar` | Vínculo interno do export |
| `place_id` | string | `publico` | `manter` | |
| `pax_qty` | number | `operacional` | `agregar` | |
| `guest_name` | string | `pii` | `suprimir` | Nome do responsável da reserva (matriz §2; RETENTION R3 — janela de conciliação + eliminação por sobrescrita) |
| `contact_phone` | string | `pii` | `suprimir` | Telefone do hóspede (R3) — caso negativo N3/N4 |
| `scheduled_time`/`arrival_time`/`exit_time` | datetime | `operacional` | `agregar` | Viram taxa de no-show, antecedência de reserva e permanência — `reservations.status` alimenta a métrica |
| `status` | string | `operacional` | `agregar` | `reserva/no_local/concluida/cancelada` — taxa de no-show é métrica de pesquisa (8.1) |
| `notes` | string | `pii`-adjacente | `suprimir` | Texto livre (matriz §2; M3) |
| `tablet_id` | string | `operacional` | `suprimir` | Proveniência de dispositivo |
| `is_estimated` | boolean | `operacional` | `agregar` | % de horários estimados — qualidade do dado, não identidade |
| `origin_city` | string | `pesquisa` | `generalizar` | Como `visits.origin_city` |

### 3.5 `users` e `_superusers` — contas

| Campo | Tipo | Classe | Pesquisa | Regra de minimização / nota |
|---|---|---|---|---|
| `users.id` | string | `operacional` | `suprimir` | Já é o `actor_id`/`approved_by_user_id` pseudônimo dos eventos — refs de ator não entram em pesquisa |
| `users.email` | string | `pii` | `suprimir` | Identificador de conta pessoal (RETENTION R6) |
| `users.name` | string | `pii` | `suprimir` | Nome de equipe/gestor (R6) |
| `users.avatar` | file | `pii` | `suprimir` | Imagem pode identificar pessoa — mídia depende do protocolo #10 |
| `users.role` | enum | `operacional` | `agregar` | Entra só como distribuição de papéis, se um dia justificada — nunca por pessoa |
| senha/token/sessão de `users` | — | `admin` | `suprimir` | Credenciais nunca entram em nenhuma visão (matriz §2 `admin`; N8) |
| `_superusers` (tudo) | — | `admin` | `suprimir` | Conta técnica — fora de qualquer export |

### 3.6 Collections órfãs do snapshot

| Collection | Classe | Pesquisa | Regra |
|---|---|---|---|
| `fluxo_turistico` (legado v1) | `operacional` (presumida) | `suprimir` | Sem consumidor nem inventário de campos — fora de pesquisa até inventário e classificação próprios (remoção é decisão humana, POCKETBASE_SCHEMA §órfãs) |
| `Visitsas` (typo) | — | `suprimir` | Vazia/órfã; migration condicional remove — nada a exportar |

## 4. Dicionário — envelope canônico e sessão

Campos comuns de todo comando/evento ([`monitoring-session.md`](./monitoring-session.md)
§1–§3; [`events/README.md`](./events/README.md) §1). A série canônica ainda
não tem store — a classificação rege o contrato e o export futuro.

| Campo | Onde vive | Classe | Pesquisa | Regra |
|---|---|---|---|---|
| `schema_version` | request | `operacional` | `manter` | Metadado de linhagem — o manifesto declara versões consumidas |
| `command` | request | `operacional` | `agregar` | Entra como contagem por tipo de evento |
| `idempotency_key` | request | `operacional` | `suprimir` | Chave de dedup interna — sem valor de pesquisa |
| `actor_id` | request | `operacional` | `suprimir` | Pseudônimo de ator (M4) — refs de ator não entram (matriz §2; data-quality §6) |
| `device_id` | request | `operacional` | `suprimir` | Idem — pseudônimo de dispositivo |
| `occurred_at` | request | `operacional` | `agregar` | Relógio de cliente — só em métricas de tempestividade agregadas |
| `payload.source` | payload | `operacional` | `manter` | Canal de emissão — metadado de proveniência sem pessoa |
| `event_id` | response | `operacional` | `pseudonimizar` | Âncora de linhagem interna do export; suprimido em visão só-agregada |
| `server_timestamp` | response | `operacional` | `agregar` | Tempo autoritativo — entra como dia civil BRT/faixa agregada |
| `entity` | response | `operacional` | `manter` | Tipo do recurso |
| `entity_id` | response | `operacional` | `pseudonimizar` | Idem `event_id` |
| `version` | response | `operacional` | `suprimir` | Controle otimista interno |
| `status`/`error` | response | `operacional` | `agregar`/`suprimir` | `status` vira taxa de rejeição/duplicidade; `error.details` pode citar campo — nunca valor |

### 4.1 `monitoring_session` — sessão de coleta

| Campo | Classe | Pesquisa | Regra |
|---|---|---|---|
| `session_id` | `operacional` | `pseudonimizar` | Chave de vínculo interno do export |
| `place_id` | `publico` | `manter` | |
| `actor_id`/`device_id` | `operacional` | `suprimir` | Proveniência — não é dado de pesquisa |
| `shift` | `operacional` | `agregar` | Turno declarado (`morning`…) — entra como recorte agregado |
| `opened_at`/`closed_at` | `operacional` | `agregar` | Cobertura operacional por dia civil |
| `state` | `operacional` | `agregar` | % de sessões fechadas — completude (data-quality §3.1) |
| `corrected` (`supersedes_event_id`, `field`, `value`, `reason`) | `operacional` | `suprimir` | `reason` é texto livre `pii`-adjacente; a trilha de correção é auditoria interna — pesquisa vê o **estado corrigido**, não o motivo |

## 5. Dicionário — entidades canônicas contratadas

Classes e campos conforme os contratos citados; transformação para a
visão `pesquisa` na coluna `Pesquisa`.

### 5.1 `queue_entry` — fila do atrativo ([`queue-visit.md`](./queue-visit.md) §2.1)

| Campo | Classe | Pesquisa | Regra |
|---|---|---|---|
| `group_ref` | `operacional` | `pseudonimizar` | Chave natural opaca — join interno do export |
| `place_id` | `publico` | `manter` | |
| `session_id` | `operacional` | `pseudonimizar` | Vínculo de completude |
| `pax_qty` + `pax_waiting`/`pax_called`/`pax_entered`/`pax_left` | `operacional` | `agregar` | Totais e taxa de desistência por atrativo×período |
| `state` | `operacional` | `agregar` | |
| `group_label` | `pii`-adjacente | `suprimir` | Rótulo livre — proibido nome de turista já na origem (mesma regra de `ticket_label`, receipt §2) |
| `origin_city` | `pesquisa` | `generalizar` | Como `visits.origin_city` |
| `arrived_at`/`called_at` | `operacional` | `agregar` | Duração de espera agregada |

### 5.2 `visit` — permanência ([`queue-visit.md`](./queue-visit.md) §2.2)

| Campo | Classe | Pesquisa | Regra |
|---|---|---|---|
| `visit_ref` | `operacional` | `pseudonimizar` | |
| `place_id` | `publico` | `manter` | |
| `session_id`/`group_ref` | `operacional` | `pseudonimizar` | Vínculos internos do export |
| `pax_qty` + contadores | `operacional` | `agregar` | Ocupação, permanência, pico por faixa horária |
| `state` | `operacional` | `agregar` | |
| `group_label` | `pii`-adjacente | `suprimir` | Idem `queue_entry.group_label` |
| `origin_city` | `pesquisa` | `generalizar` | |
| `capacity_snapshot` | `operacional` | `agregar` | Informativo — nunca capacidade ambiental |
| `arrived_at`/`entered_at`/`exited_at` | `operacional` | `agregar` | Durações e séries agregadas |

### 5.3 `receipt` — documento operacional não-fiscal ([`receipt.md`](./receipt.md) §2)

| Campo | Classe | Pesquisa | Regra |
|---|---|---|---|
| `receipt_id` | `operacional` | `pseudonimizar` | |
| `receipt_number` | `operacional` | `suprimir` | Numeração humana aponta para operação real — não entra |
| `document_kind` | `operacional` | `agregar` | Mix senha × recibo |
| `state` | `operacional` | `agregar` | Taxa de void |
| `place_id`/`session_id` | `publico`/`operacional` | `manter`/`pseudonimizar` | |
| `linked_ref` | `operacional` | `pseudonimizar` | Vínculo à transação de origem |
| `ticket_label` | `operacional` | `suprimir` | Gerado pelo sistema, sem nome de turista por contrato — ainda assim é identificador de senha: não é dado de pesquisa |
| `pax_qty` | `operacional` | `agregar` | |
| `channel` | `operacional` | `agregar` | Mix de canais (`walk_in/agency/online/courtesy`) |
| `payment.*` (sub-objeto) | `operacional` | `agregar` | Somente `amount_cents`/`currency`/`method_ref` agregados — `payment_ref` pseudonimizado; dados sensíveis de pagamento nunca existem no contrato |
| `verify_code` | `operacional` | `suprimir` | Anti-fraude — não é pesquisa |
| `reprint_count` | `operacional` | `agregar` | |
| `issued_at`/`issued_at_brt` | `operacional` | `agregar`/`suprimir` | `issued_at` agrega em BRT civil; a forma renderizada é derivada e não entra |
| `voided_at`/`void_reason` | `operacional`/`pii`-adjacente | `agregar`/`suprimir` | `void_reason` é texto livre |

### 5.4 `payment` — pagamento ([`payment-print-events.md`](./payment-print-events.md) §2)

| Campo | Classe | Pesquisa | Regra |
|---|---|---|---|
| `payment_ref` | `operacional` | `pseudonimizar` | |
| `place_id`/`session_id`/`linked_ref` | `publico`/`operacional` | `manter`/`pseudonimizar` | |
| `method_ref` | `operacional` | `agregar` | Mix de métodos do catálogo — nunca dados de cartão/conta (contrato §2) |
| `amount_cents`/`refunded_amount_cents`/`currency` | `operacional` | `agregar` | Receita e estorno agregados por atrativo×período |
| `channel` | `operacional` | `agregar` | |
| `state` | `operacional` | `agregar` | Taxa de resolução |
| `authorized_at`/`settled_at`/`refunded_at`/`voided_at` | `operacional` | `agregar` | |

### 5.5 `print_job` — impressão térmica ([`payment-print-events.md`](./payment-print-events.md) §3)

| Campo | Classe | Pesquisa | Regra |
|---|---|---|---|
| `print_ref` | `operacional` | `suprimir` | Job interno — sem valor de pesquisa |
| `document_kind`/`state`/`error_kind`/`reprint_count` | `operacional` | `agregar` | Saúde operacional de impressão agregada |
| `linked_ref`/`session_id` | `operacional` | `pseudonimizar` | |
| `printer_ref` | `operacional` | `suprimir` | Periférico — proveniência interna |
| `detail` | `pii`-adjacente | `suprimir` | Texto livre do adapter |
| `requested_at`/`finished_at` | `operacional` | `agregar` | |

### 5.6 `environmental_indicator` — catálogo ([`environmental-indicators.md`](./environmental-indicators.md) §2)

| Campo | Classe | Pesquisa | Regra |
|---|---|---|---|
| `indicator_id`/`key`/`scope`/`place_id`/`domain`/`label`/`unit`/`scale`/`value_kind`/`instrument`/`responsible_role`/`verification`/`validity`/`cadence`/`state` | `operacional`/`pesquisa` | `manter` | Catálogo de métricas é metodologia — `responsible_role` é **papel**, nunca pessoa |
| `instrument_ref` | `pii`-adjacente | `suprimir` | Modelo/nº de laudo livre |
| `visibility` | `operacional` | `suprimir` | Controle de exposição interno |
| `notes` | `pii`-adjacente | `suprimir` | |

### 5.7 `environmental_observation` — observação ([`environmental-indicators.md`](./environmental-indicators.md) §4)

| Campo | Classe | Pesquisa | Regra |
|---|---|---|---|
| `observation_id` | `operacional` | `pseudonimizar` | |
| `indicator_ref`/`place_id`/`session_id` | `operacional`/`publico` | `manter`/`pseudonimizar` | |
| `value`/`unit`/`value_kind`/`instrument` | `pesquisa` | `manter` | **O dado de pesquisa** — sempre com `value_kind` (medido × declarado), obrigatório pela taxonomia §2.7 |
| `instrument_ref` | `pii`-adjacente | `suprimir` | |
| `responsible_role` | `operacional` | `manter` | Papel declarante — sem pessoa |
| `responsible_ref` | `pii`-adjacente | `suprimir` | Ref a órgão/laudo/pessoa institucional — pseudonimizar só se o estudo justificar a instituição (decisão na revisão) |
| `observed_at`/`valid_from`/`valid_until` | `operacional`/`pesquisa` | `manter` | Vigência da observação é dado do estudo |
| `verification_status` | `operacional` | `manter` | Nível de verificação é metadado de qualidade |
| `verified_by` | `operacional` | `suprimir` | Ref de ator |
| `evidence_ref` | `operacional` | `pseudonimizar` | Ref a laudo/ata — nunca mídia (contrato §4) |
| `notes` | `pii`-adjacente | `suprimir` | |
| `source` | `operacional` | `manter` | Canal de emissão |

### 5.8 `operational_limit` — limite operacional ([`environmental-indicators.md`](./environmental-indicators.md) §5)

| Campo | Classe | Pesquisa | Regra |
|---|---|---|---|
| `limit_id`/`place_id`/`kind`/`value`/`unit`/`source_kind`/`state`/`effective_from`/`effective_until` | `operacional`/`pesquisa` | `manter` | Limite declarado com fonte e vigência — insumo do estudo de governança; rótulo de exposição **"limite de visitação"** |
| `basis_ref` | `operacional` | `manter` | Instrumento legal/estudo — referência pública por desenho (portaria, DOI) |
| `decision_ref`/`informed_by` | `operacional` | `pseudonimizar` | Vínculo à decisão/insumos |
| `responsible` | `operacional` | `suprimir` | `actor_id` do decisor — trilha institucional interna |
| `notes` | `pii`-adjacente | `suprimir` | |

### 5.9 `device` e credenciais ([`device-lifecycle.md`](./device-lifecycle.md))

| Campo | Classe | Pesquisa | Regra |
|---|---|---|---|
| `device_id` | `operacional` | `suprimir` | Pseudônimo de dispositivo — não é dado de pesquisa |
| `type`/`role`/`state`/`place_id`/`site`/`owner` | `operacional`/`admin` | `agregar`/`suprimir` | `type`/`place_id` podem agregar (frota por atrativo); `site`/`owner` institucionais ficam fora |
| `label` | `operacional` | `suprimir` | Nome de exibição livre |
| `make_model`/`serial`/`os_version`/`app_version` | `admin` | `suprimir`/`agregar` | Identificação patrimonial nunca entra; versões só como distribuição agregada |
| `pairing_status`/`pair_generation`/`token_ref`/`paired_at`/`revoked_at` | `admin` | `suprimir` | Ciclo de credencial — nunca em visão de pesquisa |
| `pairing_code` (todo), tokens, `token_rotation_seq`, auditoria §12 | `admin` | `suprimir` | Material de credencial e trilha de segurança — absolutos (matriz `admin`; N8) |
| `notes` | `pii`-adjacente | `suprimir` | |

### 5.10 Conteúdo público do atrativo ([`public-place-content.md`](./public-place-content.md))

`public_place_profile`, `place_content` e `place_notice` são **projeções
`publico`** — pesquisa não consome este contrato ("conteúdo público não é
dado de pesquisa", §13 de lá). Registram-se aqui só as regras que já valem
na origem: campos declarados `publico`/`operacional`, lista de exclusão PII
(§15-P2) e texto livre que só projeta `verified` — a classificação
completa é a do próprio contrato, não duplicada aqui.

## 6. Tipos registrados sem contrato detalhado (taxonomia §2)

Aplicação da regra default enquanto o contrato detalhado não existe —
quando o contrato nascer, esta tabela é revisada campo a campo:

| Tipo | Status | Classe (taxonomia) | Regra de pesquisa provisória |
|---|---|---|---|
| `voucher_event` | `GAP` (#5) | `operacional` | `voucher_ref`/`linked_ref` → `pseudonimizar`; `kind`/`place_id`/estados → `agregar`/`manter`; nenhum dado de turista além do escopo `self` — anti-enumeração N9 |
| `agency_arrival` | `GAP` (#5) | `operacional` | `agency_ref` → `pseudonimizar` (já nasce pseudonimizado); `pax_qty`/tempos → `agregar`; PII de hóspedes **fora do evento** por desenho (taxonomia §2.8) — `reservation_ref`/`origin_city` como 5.x |
| `incident_event` | `PROPOSED` (9.2) | `operacional` | `description`/`notes` → `suprimir` (`pii`-adjacente); categoria/severidade/estados/tempos → `agregar`; `verified_by`/`closed_by`/`actor_id` → `suprimir` |
| `decision_log` | `PROPOSED` (9.2) | `operacional` | `rationale` → `suprimir` (`pii`-adjacente); `kind`/escopo/vigência → `manter`/`agregar`; `informed_by`/`verified_by`/`supersedes_decision_ref` → `pseudonimizar`/`suprimir` |
| `media_snapshot` | `BLOCKED` (10.1 + D2/D3) | `pesquisa` restrito | **Nada entra em visão de pesquisa** até protocolo de privacidade aprovado — metadados (`camera_ref`, `captured_at`, `retention_class`) seguiriam `pseudonimizar`/`manter`, mas permanecem bloqueados |

## 7. Visões de pesquisa e conferência de cobertura

### 7.1 Checklist de minimização — todo `pii` tem regra (aceite #100)

| Campo `pii` (origem) | Regra |
|---|---|
| `reservations.guest_name` | `suprimir` — nunca entra (R3; N3/N4) |
| `reservations.contact_phone` | `suprimir` — nunca entra (R3; N3/N4) |
| `places.owner_name` | `suprimir` — nunca entra (R4) |
| `places.contact_phone` | `suprimir` — nunca entra (R4) |
| `visits.group_name` | `suprimir` — nunca entra (R5); candidato a descontinuação na origem (M2) |
| `place_visits.group_name` | `suprimir` — idem (R5/M2) |
| `users.email`/`users.name`/`users.avatar` | `suprimir` — conta pessoal (R6) |
| `reservations.notes`, `place_visits.notes`, `queue_entry.group_label`, `visit.group_label`, `receipt.void_reason`, `print_job.detail`, `environmental_indicator.notes`/`instrument_ref`, `environmental_observation.notes`/`instrument_ref`/`responsible_ref`, `operational_limit.notes`, `device.label`/`notes`, `incident.description`, `decision_log.rationale`, `session.correct.reason` | `pii`-adjacentes → `suprimir` por padrão; entrada excepcional só com minimização declarada + `pii_detector` limpo (M3; data-quality §3.6) |
| Campos `pesquisa` que carregam pessoa (`origin_city`) | `generalizar` sob `k_min` (M5) — nunca individual |
| `media_snapshot` (pessoa em imagem) | `BLOCKED` — sem entrada até protocolo #10/D2/D3 |

Resultado: **nenhum campo `pii` usa `manter`** — todos `suprimir`,
`generalizar` ou bloqueio explícito.

### 7.2 Visões de pesquisa declaradas

| Visão | Conteúdo | Fonte |
|---|---|---|
| `research.flow_place_day` | `pax` totais/percentis, durações de espera/permanência, taxas de desistência e conclusão, ocupação por faixa — por `place_id` × dia civil BRT | `visits`/`place_visits` (legado, `input_mode=legacy`) e `queue_entry`/`visit` canônicos |
| `research.origin` | Matriz origem × atrativo agregada — município ≥ `k_min`, UF/região abaixo | `origin_city` de `visits`, `place_visits`, `reservations`, `queue_entry`, `visit` |
| `research.reservation` | Taxa de no-show, antecedência, permanência — agregado por atrativo×período | `reservations` (sem `guest_name`/`contact_phone`/`notes`) |
| `research.environment` | Série de observações com `value`/`unit`/`value_kind`/`instrument`/`verification_status` — por indicador×atrativo×vigência | `environmental_observation` × catálogo `environmental_indicator` |
| `research.limits` | Limites operacionais declarados com fonte/vigência | `operational_limit` — rótulo "limite de visitação" |
| `research.revenue` | Receita/estorno agregados por canal e método de catálogo | `payment`, `receipt` (refs suprimidos/pseudonimizados) |
| `research.sessions` | Cobertura operacional agregada (sessões/dia civil, completude) | `monitoring_session` + relatório `data_quality_report` (projeção `pesquisa` já sem refs de ator — data-quality §6) |

Exclusões estruturais de toda visão: `actor_id`, `device_id`, `tablet_id`,
`idempotency_key`, refs de auditoria/correção, credenciais, qualquer campo
`admin`, projeções `publico` (não são pesquisa) e `media_snapshot`
(bloqueado).

### 7.3 Cobertura contra `ACCESS_MATRIX.md` §2 (aceite #100)

| Classe da matriz §2 | Exemplos citados na matriz | Onde neste dicionário | Regra |
|---|---|---|---|
| `publico` — nome do local, tipo, capacidade, ocupação/status agregado, horário | `places.name/type/capacity_total/operating_hours`, status de fila agregado | §3.1 (`manter`; `capacity_total` re-etiquetado), §5.10, §7.2 agregados | Público entra direto — nunca é PII por definição |
| `operacional` — eventos de fluxo, tempos, pax, notas operacionais | `visits`, `place_visits`, `reservations` (sem contato) | §3.2–§3.4 campo a campo; canônicos §4–§5 | `agregar`/`pseudonimizar`/`suprimir` conforme linha — nunca registro individual com identificador real |
| `pii` — identificadores de pessoa | `reservations.guest_name`, `reservations.contact_phone`, `places.owner_name`, `places.contact_phone`, `visits.group_name`, `place_visits.group_name`, `reservations.notes` (e demais livres) | §3.1–§3.5 + checklist §7.1 | **Todos** com regra de minimização — `suprimir` ou `generalizar`; nenhum `manter` |
| `pesquisa` — dados para estudo, preferencialmente agregados/anonimizados | `origin_city`, séries temporais agregadas | §3.2–§3.4 (`generalizar`), §5.7, §7.2 | `k_min` é lacuna D1 — candidato ≥5 registrado, nunca assumido aprovado |
| `admin` — credenciais, tokens, regras, backups | secrets, tokens de sessão, exports completos | §3.5, §5.9 | `suprimir` absoluto — credencial e auditoria nunca entram |

Campos do schema observado **fora** dos exemplos da matriz também estão
classificados (§3): `places.latitude/longitude/description/status/
photo_ids/created_*`/`approved_*`, `place_visits.duration_minutes`,
`reservations.scheduled_time/is_estimated`, `users.avatar/role` — nenhum
campo do schema ficou sem `Classe` + `Pesquisa`.

## 8. Relação com outros documentos

| Documento | Relação |
|---|---|
| [`../security/ACCESS_MATRIX.md`](../security/ACCESS_MATRIX.md) | Fonte das classes (§2) — cobertura conferida em §7.3 |
| [`../security/RETENTION_POLICY.md`](../security/RETENTION_POLICY.md) | Regras M1–M7 e linhas R1–R11: este dicionário operacionaliza a minimização; retenção/eliminação é de lá; tensão série imutável × eliminação (§5.2 de lá) resolve-se aqui por "PII fora do payload de evento" + supressão na projeção |
| [`events/README.md`](./events/README.md) | Classes por tipo e regra de identificadores opacos — §6 deste doc cobre os tipos sem contrato |
| [`monitoring-session.md`](./monitoring-session.md) | Envelope e projeção `pesquisa` (§8 de lá) — implementada pelas técnicas §1 |
| [`queue-visit.md`](./queue-visit.md), [`receipt.md`](./receipt.md), [`payment-print-events.md`](./payment-print-events.md), [`environmental-indicators.md`](./environmental-indicators.md), [`device-lifecycle.md`](./device-lifecycle.md), [`public-place-content.md`](./public-place-content.md) | Fonte dos campos classificados em §5 |
| [`data-quality.md`](./data-quality.md) | `min.texto_livre_pii`/`pii_detector` — instrumento da regra `texto livre`; relatório já tem projeção `pesquisa` sem refs |
| [`../POCKETBASE_SCHEMA.md`](../POCKETBASE_SCHEMA.md) | Fonte dos campos classificados em §3 |
| `research-export.md` (11.5, próxima da fila) | Consumidor: manifesto declara `dict_version`, `k_min`, transformações e sal da pseudonimização |
| `ai-data-gate.md` (12.1) | O gate de IA só opera sobre dados já minimizados por este dicionário |
| `MEDIA_PRIVACY_PROTOCOL.md` (#95, tarefa 10.1) | Decide D3 e destrava `media_snapshot` — até lá, §6 mantém bloqueio |

## 9. Fora de escopo

- Implementação do export, das visões ou de qualquer código — este documento
  é especificação; o formato/manifesto é a tarefa 11.5.
- Alteração de collections PocketBase, regras de acesso ou do app — baseline
  preservado; a projeção legado→canônico é registro, não migração.
- Decisões institucionais D1–D4 (RETENTION §7), D6/D7 e o limiar `k_min` —
  lacunas marcadas, não decididas.
- Dados reais de campo: o dicionário classifica campos, não examina
  registros nem valida conteúdo existente.
- Migração legado→canônico de dados (mapping de `queue-visit.md` §7 é
  referência de leitura).
- Catálogo de indicadores do empreendimento (8.1) e detalhamento dos tipos
  `PROPOSED`/`GAP` de §6 — contratos próprios.
- Cartografia/DRP — domínio separado.

## 10. Plano de validação

1. Cobertura do aceite #100: checklist §7.1 enumera **todo** campo `pii` e
   `pii`-adjacente com regra de minimização — nenhum `manter`; conferência
   §7.3 cobre as 5 classes da matriz §2 com os exemplos citados.
2. Completude: todo campo das collections observadas
   (`POCKETBASE_SCHEMA.md`) classificado em §3 — incluindo os fora dos
   exemplos da matriz; todo campo de entidade contratada classificado em
   §5 ou coberto pela regra default de §6.
3. Consistência: transformações compatíveis com projeções já declaradas
   (`monitoring-session.md` §8, `queue-visit.md` §8, `data-quality.md` §6,
   `public-place-content.md` §13/P2) — nenhuma divergência nova
   identificada nesta entrega.
4. Revisão doc: links locais resolvidos; nenhum artefato executável;
   zero alteração funcional (mudança exclusivamente documental).
