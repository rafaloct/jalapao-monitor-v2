# Taxonomia canônica de eventos da plataforma

- **Status:** `PROPOSED` — registro dos tipos canônicos de evento do
  [epic #11](https://github.com/rafaloct/jalapao-monitor-v2/issues/11).
  Aguarda revisão na
  [#97](https://github.com/rafaloct/jalapao-monitor-v2/issues/97). Este
  documento é especificação e ponto de referência para os contratos
  detalhados; a existência do scaffold abaixo **não** aprova esta taxonomia
  nem os contratos por tipo.
- **Estado de implementação (verificado em 2026-12-18, `main` `8c12c63`):**
  o scaffold da API v1 existe em [`api/`](../../../api/README.md)
  (FastAPI + PostgreSQL, #116): `POST /v1/commands` valida o envelope,
  persiste na série imutável `events` com dedup por
  `actor_id + device_id + idempotency_key`, responde
  `applied | duplicate | rejected` e exige autenticação em todo comando
  (`api/app/auth.py`, fail-closed). Os 72 exemplos sintéticos de
  [`../examples/`](../examples/) (30 requests, 42 responses) são validados
  contra o envelope por `api/tests/test_contract_examples.py`. Limites
  atuais, sem inflar estado: é scaffold, não o caminho de escrita do campo
  (app/Hub seguem no PocketBase); pré-condições e conflitos por família
  (ex.: os `rejected` de recibo/pagamento/impressão/decisão dos exemplos)
  ainda **não** são impostos como máquina de estados no serviço; projeções
  por audiência, exportação de pesquisa e provisionamento final de
  identidade seguem tarefas próprias. Nada aqui afirma ativação em
  produção ou validação em campo.
- **Escopo:** monitoramento turístico apenas — cartografia/DRP é domínio
  separado (ADR 0001 §1, decisão D-I) e não tem eventos nesta taxonomia.
- **Depende de:** ADR 0001 aprovada (ata na #2), matriz de acesso aprovada
  (ata na #13) e envelope/contrato de
  [`monitoring-session.md`](../monitoring-session.md) (#23, concluída).
- **Origem:** decomposição
  [`docs/proposals/EPIC_DECOMPOSITION.md`](../../proposals/EPIC_DECOMPOSITION.md)
  §8, tarefa 11.1 — promovida à fila pela J-1.

## 1. Envelope e campos comuns

Todo evento canônico nasce de um comando no envelope aprovado —
[`../schema/command-envelope.schema.json`](../schema/command-envelope.schema.json)
(JSON Schema Draft 2020-12). Esta taxonomia **não redefine** o envelope; fixa
o significado dos campos comuns e o que cada tipo precisa declarar no
contrato detalhado.

| Campo comum | Onde vive | Regra para todos os tipos |
|---|---|---|
| `schema_version` | request | SemVer do contrato **do tipo** (cada contrato detalhado versiona o próprio payload); major incompatível é rejeitado |
| `command` | request | `<entidade>.<verbo>`; o evento aplicado usa o verbo no particípio (`session.open` → `session.opened`) |
| `idempotency_key` | request | UUID v4 gerado pelo cliente antes do primeiro envio; dedup por `actor_id + device_id + key` |
| `actor_id` | request | **Actor**: identidade autenticada; papel conferido contra a matriz #13 |
| `device_id` | request | **Device**: dispositivo pareado (matriz §5); `actor_id + device_id` é a proveniência mínima obrigatória |
| `occurred_at` | request | Tempo do cliente, informativo — a verdade temporal é `server_timestamp` |
| `payload.source` | payload | **Source**: canal de emissão — enum `app_tablet \| hub \| api \| import \| sensor \| public_token`; obrigatório quando o mesmo tipo pode ser emitido por mais de um canal |
| `event_id` | response | Âncora única e imutável do evento; referência de auditoria e de correção |
| `server_timestamp` | response | Timestamp autoritativo (UTC) |
| `entity` / `entity_id` / `version` | response | Recurso afetado + versão otimista |
| `status` | response | `applied \| duplicate \| rejected` — semântica em `monitoring-session.md` §3 |

Regras herdadas do envelope para **todo** tipo, sem exceção:

1. **Série imutável + correção compensatória.** Nenhum evento é apagado nem
   editado; correção é evento `<entidade>.corrected` com
   `supersedes_event_id` (padrão `session.correct`, `monitoring-session.md`
   §6). Estorno/cancelamento também é evento, nunca `DELETE`.
2. **Chave natural consultável.** O contrato detalhado declara a consulta
   `GET` que permite reconciliação pós-restart (F4); sem ela o tipo não é
   recuperável (`monitoring-session.md` §7).
3. **Classe de dados declarada.** Cada tipo indica a classe da matriz #13
   (`publico`/`operacional`/`pii`/`pesquisa`/`admin`) e a projeção pública
   permitida. `pii` nunca entra em projeção pública nem em exportação de
   pesquisa sem minimização (matriz §2).
4. **Projeções por audiência.** O envelope completo (`actor_id`,
   `device_id`, `idempotency_key`, motivos de correção) só circula no stream
   **operacional**; público e pesquisa recebem projeções
   (`monitoring-session.md` §8).
5. **Identificadores opacos.** Referências entre eventos usam `*_ref`
   opacos; nenhum identificador de fluxo carrega PII.

## 2. Registro dos tipos

Legenda de status: `CONTRATADO` já tem spec aprovada; `EM USO (legado)` o app
Flutter/PocketBase atual já produz dados equivalentes (baseline a preservar);
`PROPOSED` registrado aqui — o contrato detalhado pode já existir como
documento, mas segue `PROPOSED` até revisão/aprovação do mantenedor;
`GAP` domínio previsto sem epic/tarefa de contrato; `BLOCKED` depende de
decisão humana/protocolo antes de qualquer ativação.

| # | Tipo | Epic dono | Status | Contrato detalhado |
|---|---|---|---|---|
| — | `monitoring_session` | #11 | `CONTRATADO` (#23) | [`monitoring-session.md`](../monitoring-session.md) — recipiente ao qual os demais eventos se associam via `session_id` |
| 1 | `queue_event` | #11 | `PROPOSED` | [`queue-visit.md`](../queue-visit.md) (tarefa 11.2) |
| 2 | `arrival`/`entry`/`exit` | #11 | `PROPOSED` | [`queue-visit.md`](../queue-visit.md) (tarefa 11.2) |
| 3 | `voucher_event` | #7 | `GAP` (base em #5 fechada) | [`public-voucher-query.md`](../public-voucher-query.md) (7.3) cobre consulta; ciclo de vida pendente — §5 |
| 4 | `payment_event` | #6 | `PROPOSED` | [`payment-print-events.md`](../payment-print-events.md) (6.2) |
| 5 | `print_event` | #6 | `PROPOSED` | [`payment-print-events.md`](../payment-print-events.md) (6.2) |
| 6 | `incident_event` | #9 | `PROPOSED` | [`incident-decision-events.md`](../incident-decision-events.md) (9.2) |
| 7 | `environmental_observation` | #9 | `PROPOSED` | [`environmental-indicators.md`](../environmental-indicators.md) (9.1) + [`incident-decision-events.md`](../incident-decision-events.md) (9.2) |
| 8 | `agency_arrival` | #11 | `GAP` (domínio em #5 fechada) | sem tarefa — §5 |
| 9 | `media_snapshot` | #10 | `BLOCKED` (protocolo 10.1 + D3) | [`media-snapshot.md`](../media-snapshot.md) (10.3, `PROPOSED` gated) |
| 10 | `decision_log` | #9 | `PROPOSED` | [`incident-decision-events.md`](../incident-decision-events.md) (9.2) |

Os nomes de eventos abaixo são **propostas de família** — os verbos exatos são
fixados no contrato detalhado de cada tipo.

### 2.1 `queue_event` — fila do atrativo (fervedouro)

- **Epic dono:** #11; domínio da operação de fila: #4 (fechado — fluxo existe
  no app legado como `visits.status` = `fila`).
- **Eventos (família):** `queue.entered`, `queue.called`, `queue.left`,
  `queue.corrected`.
- **Payload mínimo:** `place_id`, `session_id`, `group_ref`, `pax_qty`,
  `source`.
- **Classe de dados:** `operacional`; projeção pública = posição/tamanho
  agregado da fila (sem `group_ref`).

### 2.2 `arrival`/`entry`/`exit` — fluxo de visita

Família `visit.*` que cobre os dois fluxos do app atual: contador de
atrativos (chegada ≈ entrada) e fervedouro (chegada → entrada na água →
saída, distintos).

- **Epic dono:** #11; domínio: #4 (fechado — legado `place_visits` com
  `arrival_time`/`entry_time`/`exit_time` e status
  `queued|visiting|exited`; `visits` com `agua|concluido`).
- **Eventos (família):** `visit.arrived`, `visit.entered`, `visit.exited`,
  `visit.corrected`.
- **Payload mínimo:** `place_id`, `session_id`, `visit_ref`, `pax_qty`;
  opcionais `group_ref` (vínculo com `queue_event`), `origin_city`
  (minimizável para pesquisa), `source`.
- **Classe de dados:** `operacional`; `origin_city` agrega em `pesquisa`;
  projeção pública = ocupação agregada.

### 2.3 `voucher_event` — voucher/QR do turista

- **Epic dono:** #7 (consumo público, tarefa 7.3). **GAP:** o contrato de
  emissão/ciclo de vida pertencia à epic #5, fechada sem decomposição
  (registro §14.4 da decomposição). O mínimo necessário é proposto aqui e em
  7.3; escopo completo exige decisão humana — §5.
- **Eventos (família):** `voucher.issued`, `voucher.redeemed`,
  `voucher.expired`, `voucher.revoked`, `voucher.corrected`.
- **Payload mínimo:** `voucher_ref` (opaco, rotativo — anti-enumeração N9 da
  matriz), `place_id`, `kind` (`queue|reservation|entry`),
  `linked_ref` (fila, visita ou reserva associada), `source`.
- **Classe de dados:** `operacional`; projeção `turista` = somente `self`
  (status/posição do próprio voucher, matriz linha QR/voucher e T7).

### 2.4 `payment_event` — pagamento

- **Epic dono:** #6 (tarefa 6.2; métodos configuráveis em 6.5). Sem gateway
  real nem emissão fiscal — são decisões contábeis/homologação fora de
  escopo.
- **Eventos (família):** `payment.authorized`, `payment.settled`,
  `payment.refunded`, `payment.voided`, `payment.corrected`.
- **Payload mínimo:** `payment_ref`, `place_id`, `amount_cents`, `currency`
  (`BRL`), `method_ref` (catálogo por empreendimento), `channel`,
  `linked_ref`, `source`.
- **Classe de dados:** `operacional`; estorno é `payment.refunded` +
  histórico, nunca remoção.

### 2.5 `print_event` — impressão térmica

- **Epic dono:** #6 (tarefa 6.2; interface `PrinterAdapter` em 6.3). Aceite
  do epic: toda impressão nasce de transação confirmada e tem ID auditável —
  inclusive senha de fila sem venda.
- **Eventos (família):** `print.requested`, `print.completed`,
  `print.failed`, `print.reprinted`, `print.corrected`.
- **Payload mínimo:** `printer_ref`, `document_kind`
  (`receipt|queue_ticket|voucher`), `linked_ref` (transação de origem),
  `reprint_count`, `status`, `source` (o `device_id` do envelope já identifica
  o tablet; `printer_ref` identifica a impressora).
- **Classe de dados:** `operacional`; reimpressão é sempre auditada
  (`reprint_count` incrementado).

### 2.6 `incident_event` — ocorrência/incidente

- **Epic dono:** #9 (tarefa 9.2; "ocorrências" do empreendimento também em
  #8). Rastreabilidade completa ator → decisão.
- **Eventos (família):** `incident.reported`, `incident.acknowledged`,
  `incident.closed`, `incident.corrected`.
- **Payload mínimo:** `place_id`, `category`
  (`safety|environment|operation|security`), `severity`
  (`low|medium|high|critical`), `description`, `state`, `source`;
  `verified_by`/`closed_by` quando distintos do `actor_id`.
- **Classe de dados:** `operacional`; `description` é texto livre —
  **tratar como `pii`-adjacente** até minimização declarada (mesma regra de
  `reservations.notes`, matriz §2).

### 2.7 `environmental_observation` — observação ambiental

- **Epic dono:** #9 (indicadores em 9.1; eventos em 9.2).
- **Eventos (família):** `observation.recorded`, `observation.corrected`.
- **Payload mínimo:** `place_id`, `indicator` (nome da métrica), `value`,
  `unit`, `instrument`/`method`, `valid_from`, `valid_until`, `responsible`
  (quem informa), `source` — **obrigatório** distinguir instrumento medido de
  declaração.
- **Classe de dados:** `operacional`/`pesquisa`.
- **Salvaguarda (epic #9, AGENTS.md):** nenhum campo permite leitura
  automática como capacidade de carga — **limite operacional ≠ capacidade
  ambiental**; conversão exige `decision_log` humano (2.10).

### 2.8 `agency_arrival` — chegada de agência/guia

- **Epic dono:** #11 (registro canônico). **GAP:** o domínio de
  agências/guias e check-in era da epic #5, fechada sem decomposição; não
  existe tarefa de contrato detalhado — §5.
- **Eventos (família):** `agency_arrival.registered`,
  `agency_arrival.checked_in`, `agency_arrival.corrected`.
- **Payload mínimo:** `place_id`, `agency_ref` (opaco/pseudonimizado),
  `pax_qty`, opcionais `reservation_ref`, `origin_city`, `source`
  (`public_token` quando o check-in parte do QR da agência).
- **Classe de dados:** `operacional`; PII de hóspedes fica fora do evento —
  pertence ao registro de reserva, não ao fluxo.

### 2.9 `media_snapshot` — snapshot científico

- **Epic dono:** #10 (contrato em 10.3).
- **Status `BLOCKED`:** depende do protocolo de privacidade de mídia
  (10.1 → `docs/security/MEDIA_PRIVACY_PROTOCOL.md`) e das decisões
  institucionais D2 (retenção) e D3 (consentimento) antes de qualquer
  detalhamento executável — câmera/armazenamento real continuam `#manual`.
- **Eventos (família):** `snapshot.captured`, `snapshot.retention_expired`.
- **Payload mínimo:** `place_id`, `camera_ref`, `captured_at`,
  `protocol_version`, `storage_ref`, `retention_class`, `source` (`sensor`).
- **Classe de dados:** `pesquisa` com acesso restrito; **persistência
  separada do stream** (que não tem histórico) e proibição de
  biometria/reconhecimento facial (epic #10).

### 2.10 `decision_log` — decisão humana registrada

- **Epic dono:** #9 (tarefa 9.2). Governança: quem informa, quem verifica,
  quem decide e quem visualiza.
- **Eventos (família):** `decision.recorded`, `decision.superseded`.
- **Payload mínimo:** `scope` (`place|territory`), `kind`
  (`temporary_closure|reopening|limit_change|policy|incident_resolution`),
  `rationale`, `effective_from`, `effective_until` (opcional),
  `informed_by`/`verified_by` quando distintos do `actor_id` (que é quem
  decide), `supersedes_decision_ref` (opcional), `source`.
- **Classe de dados:** `operacional`; `rationale` pode ser `pii`-adjacente
  (texto livre) — projeção pública recebe apenas `kind` + vigência.

## 3. Conferência cruzada com os epics #6–#10 (validação)

| Epic | Exigência do epic (síntese) | Tipo(s) que cobre(m) |
|---|---|---|
| #6 | recibo com ID auditável; pagamento e QR; reimpressão auditada; cancelamento/estorno com histórico; fechamento deriva de transações confirmadas | `payment_event` (2.4), `print_event` (2.5 — `reprint_count`, `linked_ref`) |
| #7 | consulta do próprio voucher/posição por token; intensidade de fluxo e espera pública | `voucher_event` projeção `self` (2.3); projeções públicas de `queue_event`/`visit.*` (2.1, 2.2) |
| #8 | receita por canal/pagamento; no-show, origem, permanência, picos; ocorrências | `payment_event` (2.4); `visit.*` (2.2), `agency_arrival` (2.8); `incident_event` (2.6). Catálogo de indicadores (8.1) consome esta taxonomia |
| #9 | limite operacional com fonte; indicadores ambientais; incidentes; decisão com responsável e justificativa; salvaguarda anti-automação | `environmental_observation` (2.7), `incident_event` (2.6), `decision_log` (2.10) |
| #10 | 1 snapshot/hora com metadata e protocolo; persistência separada do stream; privacidade por desenho | `media_snapshot` (2.9 — `BLOCKED` até 10.1/D3) |
| #11 | timestamps server-side, actor/device/source, idempotency, audit trail, schema version, correções preservando original | todos — campos comuns e regras do §1 |

## 4. Regras transversais

- **Nomes:** comando `<entidade>.<verbo>` → evento aplicado
  `<entidade>.<verbo-particípio>`; correção `<entidade>.corrected`. Tipos
  compostos mantêm `snake_case` (`environmental_observation`,
  `agency_arrival`).
- **Versionamento:** cada contrato detalhado declara seu `schema_version`
  SemVer; esta taxonomia é o registro de tipos, não o versionado dos
  payloads.
- **`session_id`:** eventos produzidos dentro de uma sessão de monitoramento
  carregam `session_id` no payload — é o vínculo que permite completude por
  sessão na spec de qualidade (11.3).
- **Qualidade e dicionário:** métricas computáveis por tipo (11.3) e classes
  de anonimização (11.4) derivam das declarações deste registro; nenhum tipo
  novo entra sem epic dono, classe de dados e chave natural.
- **Hooks de consistência:** permanência negativa, saída sem entrada, sequência
  impossível — regras determinísticas sobre estes tipos (12.3), não desta
  taxonomia.

## 5. Gaps e divergências registradas

| Gap | Situação | Encaminhamento |
|---|---|---|
| Ciclo de vida completo de `voucher_event` | Epic #5 fechada sem decomposição; mínimo em 7.3 + este registro | Decisão humana: reabrir #5 ou formalizar mínimo em #11/#7 |
| Contrato detalhado de `agency_arrival` | Mesmo gap de #5; nenhuma tarefa 5.x existe na decomposição | Idem — registrar na revisão desta taxonomia |
| Reservas do legado (`reservations`: pousada/restaurante) | **Divergência:** a lista de 10 tipos do epic #11 não inclui um tipo de reserva; check-in/out aparece só via `agency_arrival`/`voucher_event` | Divergência registrada nesta entrega; se o mantenedor quiser `reservation_event` canônico, decidir na revisão da #97 — não inventado aqui |
| Implementação de qualquer tipo | Scaffold da API v1 existe (`api/`, #116) com envelope, série imutável, idempotência e auth fail-closed; máquina de estados/conflitos por família, projeções e exportação não impostos | Recortes por família com teste próprio (um PR por família, serviço compartilhado serializado); ativação/produção segue gate humano (#13/#14) |

## 6. Fora de escopo

- Aprovar esta taxonomia ou os contratos detalhados por tipo — revisão do
  mantenedor; este registro só alinha o estado descrito ao código da `main`.
- Implementação de API, store de eventos, views ou qualquer código fora de
  `docs/contracts/events/README.md`.
- Alteração das collections PocketBase atuais (`visits`, `place_visits`,
  `reservations`) — legado preservado; o mapeamento legado→canônico é
  trabalho de migração com escopo próprio.
- Cartografia/DRP — domínio separado.

## 7. Plano de validação

1. Cobertura: os 10 tipos da #97 + `monitoring_session` (já contratado)
   registrados com epic dono, status e payload mínimo — §2.
2. Campos comuns: actor/device/source, idempotency e `schema_version`
   declarados no §1 por referência ao envelope aprovado
   `command-envelope.schema.json` — sem redefinição.
3. Conferência cruzada epic a epic — §3.
4. Revisão documental: links locais resolvidos, nenhum artefato executável
   novo, zero alteração funcional (mudança exclusivamente documental).
5. Exemplos executáveis: `api/tests/test_contract_examples.py` valida os
   exemplos de `../examples/` contra o envelope — evidência de consistência
   documental, não de máquina de estados nem de produção.
