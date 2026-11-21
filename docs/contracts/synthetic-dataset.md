# Spec — dataset sintético de campo para staging

- **Status:** `PROPOSED` — recorte do epic
  [#15](https://github.com/rafaloct/jalapao-monitor-v2/issues/15) (tarefa 15.2
  da [decomposição](../proposals/EPIC_DECOMPOSITION.md)). Aguarda revisão na
  [#114](https://github.com/rafaloct/jalapao-monitor-v2/issues/114).
- **Escopo:** o **gerador de eventos canônicos sintéticos** (`synthgen`) e o
  **pacote de dataset** que ele emite — atlas de atrativos/dispositivos/
  atores sintéticos, modelo de demanda (volumes e padrões dia/hora
  plausíveis do Jalapão), fatias geradoras por tipo de evento da taxonomia,
  variantes de defeito parametrizadas, formato de saída determinístico e
  regras de higiene. Monitoramento turístico apenas — cartografia/DRP é
  domínio separado.
- **Depende de:** taxonomia de tipos [`events/README.md`](./events/README.md)
  (#97 — `DEPENDS_ON` declarado na #114), envelope e sessão em
  [`monitoring-session.md`](./monitoring-session.md) (#23), contratos
  [`queue-visit.md`](./queue-visit.md) (#98),
  [`payment-print-events.md`](./payment-print-events.md) (#86),
  [`receipt.md`](./receipt.md) (#85) e
  [`environmental-indicators.md`](./environmental-indicators.md) (#94),
  qualidade [`data-quality.md`](./data-quality.md) (#99), dicionário
  [`data-dictionary.md`](./data-dictionary.md) (#100), formato de pacote de
  [`research-export.md`](./research-export.md) (#101), etapa E1 de
  [`../operations/PILOT_PLAN.md`](../operations/PILOT_PLAN.md) (#113) e
  [`../TIMEZONE_POLICY.md`](../TIMEZONE_POLICY.md). Nenhuma API implementada
  — este documento é especificação do gerador e do artefato, não do store.
- **Consumidores previstos:** etapa E1 do plano de piloto (dataset exercita
  o sistema em staging descartável), scaffold da API v1 (#116 — o pacote
  `commands.jsonl` é a carga de fumaça canônica), `data_quality_report`
  (série de entrada com resultados esperados declarados) e
  `research-export.md` (export sintético valida consumidores do pacote).
- **Exemplos:** identificadores **sintéticos** — prefixos `*_sint*`/`*_synth*`
  obrigatórios em todo o documento e no artefato (§8).

## 1. Princípios

1. **Sintético por desenho, sempre marcado.** Nenhum registro do dataset
   deriva de pessoa, operação ou campo real. Todo identificador carrega
   marca sintética (`grp_sint…`, `plc_sint…`, `dev-tab-sint-01`), todo o
   pacote declara `dataset_state: "synthetic"` (mesmo enum do inventário,
   [`../operations/DEVICE_INVENTORY.md`](../operations/DEVICE_INVENTORY.md)
   §6) e o destino é **staging descartável** — nunca produção.
2. **Determinístico e reproduzível.** A saída é função de
   `(seed, scenario.json, versões declaradas)`: mesmos insumos → mesmo
   `dataset_hash` byte a byte (§7). Nenhuma fonte de entropia real, relógio
   real, locale ou rede participa da geração.
3. **Canônico na forma, legado só como projeção.** A saída primária é o
   stream de comandos no envelope aprovado
   ([`schema/command-envelope.schema.json`](./schema/command-envelope.schema.json)),
   ordenado pelo tempo simulado. A
   projeção `legacy-pocketbase` (`visits`, `place_visits`, `reservations`)
   é uma visão derivada opcional marcada `input_mode=legacy` (data-quality
   §7) — nunca a fonte.
4. **Tempo civil BRT, armazenamento UTC.** O modelo de demanda é definido
   sobre dias e horas civis `America/Sao_Paulo`; o gerador converte para
   UTC ao emitir `occurred_at`/`server_timestamp` (meia-noite BRT = 03:00
   UTC — TIMEZONE_POLICY). O `server_timestamp` simulado é autoritativo na
   saída, exatamente como na série real.
5. **Volumes são parâmetros documentados, não medidas.** Os números do §4
   são plausibilidade de operação declarada (forma, não fato de campo — o
   teste de 2026-03-25 não deixou observações estruturadas, BACKLOG `TODO`).
   Calibração é trabalho do shadow E3; os parâmetros vivem versionados no
   `scenario.json`, nunca embutidos no gerador.
6. **Qualidade por construção + defeito por variante.** O dataset `golden`
   passa em todas as métricas absolutas (`integ.* = 0`, `comp.envelope_* =
   100`). Defeitos nunca são misturados silenciosamente: cada desvio
   (duplicatas, rejeições, correções, lag, clock skew) é uma **variante
   nomeada** com o finding esperado declarado (§6).
7. **Cobertura total da taxonomia.** Toda fatia geradora emite os eventos
   da família registrada em `events/README.md` §2 — inclusive os tipos sem
   contrato detalhado, que usam o **payload mínimo da taxonomia** marcado
   `provisional`, e o tipo `BLOCKED`, cuja fatia existe desligada por
   padrão e só liga por decisão humana explícita (§5.10).
8. **Dado insuficiente e ausência são declarados.** Assim como em
   data-quality §1.2, fatia desligada, tipo bloqueado ou projeção não
   gerada constam no manifesto (`coverage`) — nenhuma cobertura é
   presumida por omissão.
9. **Limite operacional ≠ capacidade ambiental.** `capacity_snapshot` e
   `operational_limit` sintéticos são parâmetros administrativos do
   cenário; nenhum volume gerado representa avaliação ambiental
   (AGENTS.md; `environmental-indicators.md` §10).

## 2. O pacote `synth_dataset` — formato e manifesto

O artefato emitido é um diretório versionado, no mesmo padrão de pacote do
export de pesquisa (`research-export.md` §5–§7): dados em JSONL/JSON,
manifesto obrigatório, hashes SHA-256 verificáveis com ferramenta padrão.

### 2.1 Layout

```text
synth-dataset-<variante>-<seed>/
├── manifest.json            # obrigatório — §2.2
├── scenario.json            # parâmetros resolvidos da geração (§7)
├── atlas.json               # places/devices/actors/indicator_refs sintéticos (§3)
├── commands.jsonl           # stream de requests POST /v1/commands (§2.3)
├── expected/
│   ├── applied-events.jsonl # respostas esperadas (status, event_id, server_timestamp)
│   └── final-state.json     # snapshot das entidades ao fim da janela
└── projections/
    └── legacy-pocketbase.jsonl  # opcional — visão visits/place_visits/reservations
```

- **JSONL:** UTF-8, `LF`, um envelope por linha, chaves ordenadas — mesmo
  estilo do export (research-export §5).
- **`expected/` é contrato de teste**, não verdade do servidor: permite
  comparar a aplicação da API v1 (#116) com a saída esperada do gerador —
  `status`, `entity`, `entity_id` e ordenação são comparáveis; `event_id` e
  `server_timestamp` reais vêm do servidor.
- **`projections/legacy-pocketbase.jsonl`** existe só quando
  `scenario.projections.legacy=true` — linhas `visits`/`place_visits`/
  `reservations` no shape observado
  ([`../POCKETBASE_SCHEMA.md`](../POCKETBASE_SCHEMA.md)), todas com
  `tablet_id` sintético. Serve ao `input_mode=legacy` do E1 enquanto a API
  v1 não existe.

### 2.2 `manifest.json` — `synth_manifest`

Campos (modelo do `export_manifest`, research-export §6, adaptado):

| Campo | Tipo | Regra |
|---|---|---|
| `manifest_version` | SemVer | Versão do formato do manifesto |
| `dataset` | string | `"jalapao_synth_field"` |
| `dataset_state` | enum | Fixo `"synthetic"` — marca de higiene (§8) |
| `variant` | string | Nome da variante (§6) — `golden`, `offline-burst`, … |
| `spec_version` | SemVer | Versão **desta** spec aplicada |
| `generator` | object | `{name: "synthgen", version}` — produtor declarado (lineage) |
| `seed` | integer | Semente do PRNG (§7) |
| `scenario_hash` | string | SHA-256 do `scenario.json` resolvido |
| `window` | object | `{from, to}` UTC + `civil_tz: "America/Sao_Paulo"` + `civil_dates[]` cobertos |
| `taxonomy_version` | SemVer | Versão da taxonomia consumida (registro de compatibilidade) |
| `schema_versions` | array | `schema_version` dos contratos emitidos, por família |
| `coverage` | object | §5 — contagem de comandos por família + estado de cada fatia (`generated\|provisional\|blocked_off\|skipped`) |
| `expected_findings` | array | Variantes de defeito: `{metric_key, severity, message}` que o `data_quality_report` **deve** produzir sobre este pacote (§6) |
| `files` | array | `{path, rows, bytes, sha256}` ordenado por `path` |
| `dataset_hash` | string | SHA-256 da concatenação `sha256 + "  " + path + "\n"` — formato `sha256sum` (research-export §7) |

O manifesto não se auto-hasheia; a prova do dataset é `dataset_hash`.

### 2.3 `commands.jsonl` — o stream de ingestão

Uma linha = um request `POST /v1/commands` completo
(`monitoring-session.md` §1):

```json
{"schema_version":"1.0.0","command":"queue.enter","idempotency_key":"7f3a1c2e-sint-4001-8000-000000000001","actor_id":"usr-op-sint-01","device_id":"dev-tab-sint-01","occurred_at":"2026-07-14T12:31:20Z","payload":{"group_ref":"grp_sint0001","place_id":"plc_sint_ferv01","session_id":"ses_sint0001","pax_qty":4,"group_label":"F-001","origin_city":"Palmas-TO","capacity_snapshot":12,"source":"app_tablet"}}
```

Regras do stream:

1. **Ordem primária = `occurred_at` simulado crescente.** É a ordem de
   produção no campo. Variante `offline-burst` (§6) reordena blocos para
   simular rajada de sync — a reordenação é declarada em `scenario.json`
   (`ingest_shuffle`) e visível no manifesto.
2. **`idempotency_key` é UUID v4 derivado da seed** (namespace `sint`), nunca
   aleatoriedade viva; a variante `duplicates` repete chaves propositalmente.
3. **`actor_id` + `device_id`** vêm do `atlas.json` e devem coincidir com
   credenciais sintéticas de transporte no carregamento — divergência é
   `403` pelo envelope, não caso gerado.
4. **`server_timestamp` esperado** = `occurred_at + ingest_lag_simulado`
   (default `PT2S` online; variante `offline-burst` aplica o lag
   parametrizado). O esperado vai em `expected/applied-events.jsonl`; o
   servidor real substitui pelo próprio timestamp na carga.
5. **Comandos de suporte não-tipados** (`receipt.*`, `indicator.define`,
   `limit.define`, `session.*`) entram no mesmo stream na posição temporal
   correta — integridade referencial exige que `linked_ref`, `session_id`,
   `indicator_ref` e `decision_ref` resolvam na série (`integ.ref_orfa`).

## 3. Atlas sintético — cenário `atlas-core`

Conjunto mínimo que exercita as 10 fatias com o mesmo recorte lógico do
piloto (PILOT_PLAN §2: um fervedouro + um contador) **ampliado** por um
empreendimento com cobrança — necessário para `payment_event`/`print_event`
— e por atores de coordenação — necessários para `decision_log` e
verificação de observações. `atlas-core` é o atlas padrão do E1.

### 3.1 Places

| `place_id` | Tipo lógico | Papel no dataset | `coverage_class` |
|---|---|---|---|
| `plc_sint_ferv01` | `fervedouro` (fila) | Fluxo `queue.*` + `visit.*` com `group_ref`; `simultaneous_water=12`; voucher `kind=queue`; cobrança de entrada (payment/print) | `continuous` |
| `plc_sint_cach01` | `cachoeira` (contador) | Fluxo `visit.arrive`→`enter`→`exit` sem fila; trilha com `trail_condition`; cobrança de entrada | `intermittent` |
| `plc_sint_rest01` | `restaurante` | `payment.*`/`print.*` de consumo (almoço); sem `visit` — permanência de mesa não é fluxo turístico monitorado; `waste_accumulation` | `continuous` |

Regras do atlas:

- Nomes exibidos são sintéticos e descritivos
  (`"Fervedouro Sintético Ipê"`, `"Cachoeira Sintética Buriti"`,
  `"Restaurante Sintético Pequi"`) — nenhum atrativo real é rebatizado nem
  copiado; a semelhança com o território é de **padrão operacional**, não
  de identidade.
- Ao carregar em staging, duas opções declaradas: (a) registrar os
  `plc_sint_*` como places sintéticos no ambiente descartável, ou (b)
  `place_map` em `scenario.json` mapeando cada `plc_sint_*` a um `place`
  existente no staging (ex.: os 4 migrados `status=active`). O mapeamento
  usado fica no `scenario.json` publicado — nunca implícito.
- Reservas de pousada/restaurante **não** geram evento canônico — a
  taxonomia §5 registra a ausência de `reservation_event` como
  divergência. A projeção legada pode emitir linhas `reservations` para o
  `input_mode=legacy`; no stream canônico o restaurante existe via
  `payment`/`print` apenas.

### 3.2 Devices e actors

| Ref sintética | Tipo | Ator/papel | Place |
|---|---|---|---|
| `dev-tab-sint-01` | tablet | `usr-op-sint-01` (operador) | `plc_sint_ferv01` |
| `dev-tab-sint-02` | tablet | `usr-op-sint-02` (operador) | `plc_sint_cach01` |
| `dev-tab-sint-03` | tablet | `usr-op-sint-03` (operador) | `plc_sint_rest01` |
| `dev-prn-sint-01` | thermal_printer | mediado por `dev-tab-sint-01` | `plc_sint_ferv01` |
| `dev-prn-sint-03` | thermal_printer | mediado por `dev-tab-sint-03` | `plc_sint_rest01` |
| — | — | `usr-coord-sint-01` (coordenador) | território — `decision.*`, `limit.define`, `observation` verify |
| — | — | `usr-ger-sint-01` (gerente local) | declarações `manager_declaration` |

- Um tablet por atrativo (regra multi-tablet do AGENTS.md): nenhuma
  variante gera dois `device_id` no mesmo `place_id` — a duplicidade do
  legado é testada só pela projeção `legacy-pocketbase` quando
  explicitamente pedida, nunca no stream canônico.
- Dispositivos sem credencial (`printer`, `qr_reader`) aparecem só como
  `printer_ref`/`peripheral_ref` — coerente com `device-heartbeat.md` §2 e
  com o inventário sintético (DEVICE_INVENTORY §6.2).
- Heartbeat/`fleet_alert` **não** são tipos da taxonomia (telemetria do
  plano de autenticação, `device-heartbeat.md` §1.1) — fora do stream; o
  atlas declara os devices para amarrar `device_id`/`printer_ref`.

### 3.3 `operating_calendar` sintético

Insumo de referência declarado no `atlas.json` (mesmo estatuto de
data-quality §3.1 — referência, não dado gerado):

| Place | Dias operáveis | Janela civil (BRT) | Observação |
|---|---|---|---|
| `plc_sint_ferv01` | ter–dom | 08:00–17:00 | fecha seg — padrão comum de atrativo com manutenção semanal |
| `plc_sint_cach01` | todos | 08:00–16:30 | última entrada 16:30 (descida da trilha com luz) |
| `plc_sint_rest01` | qua–seg | 10:30–15:30 | almoço |

Sessões sintéticas abrem ~30 min antes da janela e fecham ~30–60 min depois
— `session.open`/`session.close` em `shift` `morning`/`full_day`.

## 4. Modelo de demanda — volumes e padrões dia/hora

Parâmetros-plausíveis **declarados** (princípio 5): a tabela é o contrato
do gerador, e cada valor vive em `scenario.json` para calibração posterior.

### 4.1 Janela e sazonalidade

- **Janela padrão do `golden`:** 14 dias civis BRT em **julho** (alta
  temporada da seca) — mesmo comprimento mínimo do shadow (PILOT_PLAN §3)
  e denominador suficiente para `place_period` (`min_n` de
  `comp.cobertura_dia`).
- **`season_factor` por mês** (multiplicador de chegadas, parâmetro):
  jun–set `1.0` (jul = pico `1.15`); out, nov, abr, mai `0.5`; dez–mar
  `0.25` (chuvas, estradas de terra). O `golden` usa julho;
  `season_factor` só importa em janelas multi-mês.
- **Dia da semana** (multiplicador sobre o dia-base): sex `1.2`, sáb
  `1.4`, dom `1.3`, feriado `1.6`; seg–qui `1.0` (e fechamento por
  calendário zera o dia).
- **Dia de chuva** (`weather_factor=0.35`): 1 dia na janela do `golden` —
  calibrável; dispara a cascata `decision_log` §5.9 quando o gestor
  declara `access_condition=interrupted`.

### 4.2 Perfil horário de chegada (BRT)

Distribuição das chegadas ao longo da janela operável — forma fixa do
modelo, escala pelo volume do dia:

| Faixa BRT | fervedouro | cachoeira | restaurante |
|---|---|---|---|
| 08:00–09:00 | 10% | 12% | — |
| 09:00–10:30 | 28% | 22% | 5% |
| 10:30–12:00 | 22% | 18% | 35% |
| 12:00–13:30 | 15% | 12% | 40% |
| 13:30–15:00 | 17% | 18% | 20% |
| 15:00–16:30 | 8% | 16% | — |
| 16:30–17:00 | ~0 (só saídas) | 2% | — |

Razão documentada: vans de agências saem dos polos (Palmas/Ponte
Alta/Mateiros) cedo e concentram chegadas 09:00–10:30; segunda onda
pós-almoço 13:30–15:00; estradas de terra esvaziam o fim da tarde.

### 4.3 Composição de grupos e pax

| Parâmetro | Valor | Nota |
|---|---|---|
| `pax_qty` independente | 2 (40%) · 3–4 (35%) · 5–6 (15%) · 7–8 (10%) | casal/família |
| `pax_qty` agência | 8–14 (van) | 25% dos grupos no fervedouro, ~55% dos pax |
| `origin_city` | Palmas-TO 30% · interior TO (Mateiros, São Félix do Tocantins, Ponte Alta do Tocantins, Taquaruçu) 15% · capitais/centros (São Paulo-SP, Brasília-DF, Goiânia-GO, Belo Horizonte-MG, Rio de Janeiro-RJ, Curitiba-PR, Campinas-SP) 45% · internacional 5% · ausente 5% | lista fechada de municípios/UF — dado de pesquisa já minimizável (dicionário §3.2); os 5% ausentes alimentam `comp.origin_city` |
| `group_label` | sequencial por place+dia (`F-001`…) ou `Grupo <árvore>` do léxico §8 | proibido nome de pessoa |

### 4.4 Durações de referência

| Duração | Distribuição (parâmetro) | Consequência exercitada |
|---|---|---|
| Espera na fila (fervedouro) | p50 20min · p95 90min (log-normal σ calibrável); satura quando simultâneos ≥ `simultaneous_water` | M5 do piloto; `queue.call` atrasado gera fila real |
| Permanência na água | normal μ=20min σ=4min, corte em `cycle_minutes=30` | `visit.enter`→`exit`; rodízio do limite |
| Permanência cachoeira | normal μ=75min σ=30min | `visit.enter`→`exit` |
| Permanência restaurante | não gerada (sem `visit` no tipo) | — |
| Lag de ingestão online | `PT2S` ± `PT1S` | `server_timestamp` esperado |
| Jitter de relógio do cliente | ±`PT30S` | nunca afeta ordenação autoritativa |

### 4.5 Volumes nominais por dia operável (alta temporada, dia-base)

| Place | Chegadas/dia | Pax/dia | Eventos canônicos/dia (ordem) |
|---|---|---|---|
| `plc_sint_ferv01` | 18–30 grupos | 70–130 | ~140–260 (`queue.*` + `visit.*` + `receipt`/`payment`/`print` + voucher) |
| `plc_sint_cach01` | 12–22 grupos | 45–95 | ~50–100 (`visit.*` + pagamento de entrada) |
| `plc_sint_rest01` | 15–30 mesas | 45–90 | ~60–130 (`payment`/`print`/`receipt`) |
| território | — | — | 1–5 (`observation.*` por cadência; `incident`/`decision` raros) |

Escala do `golden` (14 dias, multiplicadores §4.1 aplicados): **≈1.500–3.000
comandos**, ≈700–1.400 pax-dia acumulados no território — volume de
estágio realista sem inflar o staging descartável.

## 5. Cobertura da taxonomia — fatias geradoras (aceite)

Cada linha é uma **fatia** do gerador (ligável/desligável por
`scenario.slices.*`). `Estado` herda o status da taxonomia §2: fatias de
tipos sem contrato detalhado emitem o **payload mínimo registrado** e são
marcadas `provisional` no manifesto; a fatia do tipo `BLOCKED` é
`blocked_off` por padrão.

| # | Tipo / família | Comandos emitidos | Fatia (onde ocorre) | Estado |
|---|---|---|---|---|
| — | `monitoring_session` | `session.open`, `session.close`, `session.correct` (raro) | todo place/dia operável | `generated` — contrato #23 |
| 1 | `queue_event` | `queue.enter`, `queue.call`, `queue.leave` (desistência `desistencia`/`no_show`), `queue.correct` (raro) | `plc_sint_ferv01` | `generated` — contrato #98 |
| 2 | `arrival/entry/exit` (`visit.*`) | `visit.arrive`, `visit.enter`, `visit.exit` (parciais), `visit.correct` (raro) | ferv (com `group_ref`) + cach (sem) | `generated` — contrato #98 |
| 3 | `voucher_event` | `voucher.issue`, `voucher.redeem`, `voucher.revoke` → `issued`/`redeemed`/`revoked`; `expired` por ciclo de vida (tempo) | QR da fila do fervedouro (`kind=queue`, `linked_ref=grp_*`) | `provisional` — GAP #5 (mínimo taxonomia §2.3) |
| 4 | `payment_event` | `payment.authorize`, `payment.settle`, `payment.refund`, `payment.void`, `payment.correct` (raros) | entrada dos atrativos + consumo do restaurante | `generated` — contrato #86 |
| 5 | `print_event` | `print.request`, `print.complete`, `print.fail`, `print.correct`; `receipt.reprint` gera `print.reprinted` | senhas de fila + recibos | `generated` — contrato #86 + #85 |
| 6 | `incident_event` | `incident.report`, `incident.acknowledge`, `incident.close`, `incident.correct` (raro) → `reported`/`acknowledged`/`closed`/`corrected` | ~0,1/place-dia — 1–2 por janela | `provisional` — contrato 9.2 pendente (mínimo taxonomia §2.6) |
| 7 | `environmental_observation` | `indicator.define` (setup), `observation.record`, `observation.correct` (raro) | indicadores §5.7 por `cadence` | `generated` — contrato #94 |
| 8 | `agency_arrival` | `agency_arrival.register`, `agency_arrival.check_in`, `agency_arrival.correct` (raro) → `registered`/`checked_in`/`corrected` | grupos de agência do fervedouro/cachoeira | `provisional` — GAP #5 (mínimo taxonomia §2.8) |
| 9 | `media_snapshot` | `snapshot.capture` → `captured`; `retention_expired` por ciclo de vida (metadados apenas) | fatia existe, **`enabled=false`** | `blocked_off` — §5.10 |
| 10 | `decision_log` | `decision.record`→`recorded`, `decision.supersede`→`superseded` | 1–3 por janela (§5.8) | `provisional` — contrato 9.2 pendente (mínimo taxonomia §2.10) |

Comandos de suporte fora das 10 famílias — necessários à integridade
referencial, contados à parte no `coverage`: `receipt.issue/void/correct`
(documentos de `print`/`payment`), `indicator.define/retire`,
`limit.define` (teto referenciado por `decision_ref`), `session.*`.

### 5.1 Fila do fervedouro (fluxo completo)

`queue.enter` (com `group_label` sequencial + `origin_city` na taxa
declarada) → `queue.call` quando a projeção simulada de simultâneos libera
vaga dentro de `simultaneous_water` → `visit.enter` na sequência (o
cliente pode emitir os dois num toque — `queue-visit.md` §1.3) →
`visit.exit` após a permanência. Splits legados viram `pax_qty` parciais:
~15% dos grupos têm `queue.call`/`visit.enter`/`visit.exit` parcial.
Desistência: `queue.leave` ~6% (`desistencia` 4%, `no_show` 2%). Cortesia
não gera `payment` (receipt §10); entrada paga gera
`payment.authorize`+`settle` imediato no `queue.enter`.

### 5.2 Contador (cachoeira)

`visit.arrive` (com área de espera ~30% dos grupos) ou `visit.enter`
direto; `visit.exit` total ou parcial (~10%); `origin_city` na mesma taxa.
Sem `queue.*` — atrativo sem fila (`QUEUE_NOT_ENABLED` se tentado —
rejeição só existe na variante `rejections`).

### 5.3 Pagamento e impressão

- **Métodos:** catálogo sintético em `atlas.json`
  (`method_ref`: `pix_sint`, `card_sint`, `cash_sint`) — mix `pix 55% /
  card 30% / cash 15%`; `channel`: `walk_in 70% / agency 25% / online 5%`.
- **Valores:** entrada atrativo `R$30–50/pax`, almoço `R$45–80/pax`
  (`amount_cents` derivado de `pax_qty` × preço do cenário).
- **Ciclo:** 90% `authorize`+`settle` imediato (mesmo comando, contrato
  §5.2); 8% settle diferido; ~1% `payment.refund` total/parcial; ~0,5%
  `payment.void` antes de settle.
- **Impressão:** toda `receipt.issue` (senha `document_kind=queue_ticket`
  com `ticket_label` sequencial, e `receipt` de pagamento com
  `payment_ref`) dispara `print.request` → `print.completed` ~98% /
  `print.failed` ~1,5% (seguido de `receipt.reprint` → `print.reprinted`,
  `reprint_count` auditado); `printer_ref` do atlas.

### 5.4 Voucher (provisional — GAP)

`voucher.issued` junto ao `queue.enter` (`kind=queue`,
`voucher_ref=vch_sint*`, `linked_ref=group_ref`) para ~60% dos grupos do
fervedouro; `voucher.redeemed` na chamada; `voucher.expired` para os que
desistem. Payload = mínimo da taxonomia §2.3 — **não** inventa campos do
contrato futuro.

### 5.5 Agency arrival (provisional — GAP)

Agências sintéticas `agy_sint_*` (catálogo de 4, `agency_ref` opaco
pseudonimizado): `agency_arrival.registered` na chegada da van
(`pax_qty` 8–14, `origin_city` da sede sintética) →
`agency_arrival.checked_in` quando o grupo entra na fila/visita
(`linked_ref` opcional). Os mesmos grupos alimentam §5.1/§5.2 — a fatia é
a **fonte** dos grupos `agency`, não evento isolado.

### 5.6 Incidents (provisional — 9.2 pendente)

Frequência ~0,1/place-dia: `category` maioria `operation`/`environment`,
`severity` `low`/`medium` (`high` raro, `critical` só em variante de
borda); `description` vem do **léxico fechado** §8 (nunca texto
gerado livre). Ciclo completo: `reported → acknowledged → closed` com
`verified_by`/`closed_by` do atlas quando distintos do emissor.

### 5.7 Observações ambientais

Indicadores do catálogo-semente (`environmental-indicators.md` §2),
definidos no setup (`indicator.define` por `usr-coord-sint-01`):

| `place` | `key` | `cadence` | Valor típico |
|---|---|---|---|
| `plc_sint_ferv01` | `water_clarity` | `PT24H` | NTU 1–6 (measured, turbidímetro sintético `ins_sint_*`) |
| `plc_sint_ferv01` | `access_condition` | `P7D` | `normal`; `interrupted` no dia de chuva (§5.9) |
| `plc_sint_cach01` | `trail_condition` | `P14D` | `open`/`restricted` |
| `plc_sint_cach01` | `trail_erosion` | `P30D` | `low` |
| `plc_sint_rest01` | `waste_accumulation` | `P7D` | `none`/`low` |

`observation.record` na cadência (com ~10% de atraso de registro → alimenta
`comp.cadencia_indicador` sem violar `fail`); `responsible` =
`responsible_role` do atlas, nunca pessoa; instrumentos medidos vs.
declarados sempre distinguíveis (taxonomia §2.7 — obrigatório).

### 5.8 Decisions

`decision.recorded` pelo coordenador (`scope=place` salvo indicado):

1. **Setup da janela:** `kind=limit_change` → `limit.define` de
   `simultaneous_water=12` no fervedouro com `decision_ref` (o limite
   nasce de decisão humana registrada — `environmental-indicators.md`
   §5/§10-S3, nunca de fluxo).
2. **Dia de chuva:** `kind=temporary_closure` do atrativo afetado + cascata
   §5.9.
3. **`decision.superseded`** na reabertura seguinte.

`rationale` vem do léxico fechado §8 (`pii`-adjacente por classe — mesmo
tratamento de `incident.description`).

### 5.9 Cascata do dia de chuva (coerência cruzada)

Um dia civil com `weather_factor=0.35` demonstra que as fatias contam a
mesma história: `decision.recorded` (`temporary_closure`, `effective_from`
= o dia) → `access_condition=interrupted` via `observation.recorded` →
chegadas reduzidas ao fator → `session.open/close` curtos → fila curta,
permanências normais. Nenhum evento contradiz outro — `integ.*` segue `0`.

### 5.10 Media snapshot (`BLOCKED` — fatia desligada por padrão)

O tipo permanece `BLOCKED` na taxonomia (protocolo de mídia 10.1 +
decisões D2/D3 pendentes). A fatia **existe** para completar a cobertura
declarada, com regras duras:

- `enabled=false` no `scenario.json` padrão; `coverage` do manifesto
  registra `media_snapshot: "blocked_off"`.
- Só liga por flag explícita `--enable-blocked` (decisão humana — mesmo
  espírito do go/no-go do piloto), e mesmo assim emite **somente
  metadados** do payload mínimo §2.9 (`snapshot.captured` com
  `camera_ref`/`storage_ref`/`retention_class` sintéticos e
  `snapshot.retention_expired` no prazo): nenhum binário, nenhuma imagem,
  `source=sensor`.
- Ligá-la não significa implementar o tipo — é fumaça de schema para o
  consumidor da série; o `BLOCKED` real se resolve na revisão da #10, não
  nesta spec.

## 6. Variantes — defeitos parametrizados com finding esperado

Cada variante é um pacote próprio (`variant` no manifesto) derivado do
mesmo `atlas-core`. O defeito é declarado e o `data_quality_report`
esperado vai em `expected_findings` — é assim que o relatório é testado
contra um defeito conhecido.

| Variante | Desvio parametrizado | Findings esperados |
|---|---|---|
| `golden` | nenhum — baseline sã | `integ.* = 0`; `comp.envelope_* = 100`; `prov.actor_device = 100`; warns apenas dos `insufficient_data` naturais de janela |
| `duplicates` | 3% dos comandos reenviados com a mesma `idempotency_key` (retry F3) | `uniq.resposta_duplicada ≈ 3%` (abaixo do warn 5 — prova o caminho) |
| `rejections` | ~2% `rejected` misturados: `PAX_EXCEEDS_WAITING`, `GROUP_NOT_WAITING`, `SESSION_NOT_OPEN` | `prov.taxa_rejeicao ≈ 2%` com breakdown por `error.code` |
| `corrections` | ~2% `applied` depois `*.corrected` (pax errado, `origin_city` omitida corrigida) | `prov.taxa_correcao ≈ 2%` |
| `offline-burst` | tablet `dev-tab-sint-02` 4h sem cobertura: bloco de comandos com `occurred_at` antigo entregue em rajada (`ingest_shuffle`) | `time.ingest_lag_p95` alto mas sob o fail; ordenação autoritativa preservada |
| `clock-skew` | `occurred_at` de `dev-tab-sint-03` adiantado `PT8M` | `time.relogio_adiantado > 1%` warn — diagnóstico de relógio |
| `open-session` | um `session.open` sem `session.close` no último dia | `comp.session_fechada < 100` com a sessão pendurada identificável |
| `legacy-window` | pacote só com `projections/legacy-pocketbase.jsonl` | `input_mode=legacy`: métricas canônicas `not_computable` declaradas (data-quality §7) |

## 7. Determinismo e reprodutibilidade

1. **PRNG declarado:** PCG64 (ou SplitMix64) com `seed` do manifesto; toda
   amostragem passa por ele — nenhum `random` global, `Date.now`, UUID
   aleatório vivo ou hash não-semeado.
2. **`scenario.json` resolvido** publicado no pacote: todos os parâmetros
   do §3–§6 com valores finais (incluindo defaults), `place_map`,
   `slices.*`, `ingest_shuffle`, versões de contrato por família. Mudança
   de parâmetro = novo `scenario_hash` e novo `dataset_hash` — diffs de
   geração são revisáveis.
3. **Relógio simulado:** o gerador percorre os dias civis BRT em ordem,
   convertendo a UTC na emissão; `server_timestamp` esperado deriva de
   `occurred_at + lag` parametrizado — nunca do relógio do host.
4. **Ordenação estável:** empates de `occurred_at` resolvem por
   `(place_id, seq)` — saída byte-estável entre execuções e plataformas.
5. **Verificação:** `sha256sum -c` sobre `files[]` reproduz
   `dataset_hash`; rodar o gerador com o mesmo `seed`+`scenario` deve
   produzir pacote idêntico (aceite da #114: "executa localmente e
   produz saída determinística" quando o script existir).

## 8. Higiene — PII, segredos e marcação sintética

1. **Marca obrigatória:** todo `*_ref`, `place_id`, `device_id`,
   `actor_id`, `session_id`, `event_id` esperado e todo nome de dataset/
   arquivo carrega `sint`/`synth` no identificador — toda linha de
   `commands.jsonl` contém pelo menos uma ref marcada, e o pacote
   autodeclara `dataset_state: "synthetic"` no manifesto.
2. **Léxico fechado de texto livre:** `group_label`, `incident.description`,
   `decision.rationale`, `void_reason` e `ticket_label` saem de listas
   fixas declaradas em `scenario.lexicon` (`"F-001"`, `"Grupo Ipê"`,
   `"trilha escorregadia após chuva"`, `"limite ajustado após reunião de
   gestão"`). O gerador **nunca** produz texto livre fora do léxico →
   `min.texto_livre_pii = 0` por construção (data-quality §3.6).
3. **Proibidos no pacote:** nomes de pessoa, telefones, e-mails, CPF,
   documentos, endereços, credenciais reais, tokens, IPs, URLs de
   produção e qualquer dado do teste de campo 2026-03-25. `origin_city`
   usa somente a lista de municípios/UF do §4.3 (dado de pesquisa já
   previsto no dicionário, nunca endereço ou nome).
4. **Refs opacos:** `agency_ref`, `voucher_ref`, `camera_ref` derivados da
   seed — nenhum aponta para entidade real; `payment` nunca carrega dado
   de cartão/conta (contrato §2).
5. **Destino:** staging descartável (PILOT_PLAN §3, E0–E2). Carregar em
   produção é proibido por construção: o pacote se autodeclara
   `dataset_state=synthetic` e o loader deve recusar `place_id` sem marca
   `sint` quando apontado a produção (regra do loader, registrada aqui
   para a implementação).

## 9. Uso no piloto (E1) e ciclo de vida

- **Entrada E1:** este pacote + `place_map` para os places de staging +
  loader (`#116` quando a API existir; antes disso, a projeção
  `legacy-pocketbase` alimenta a avaliação `input_mode=legacy`).
- **Reset:** staging é descartável — antes/depois da carga, o drill de
  restore (#110, `tooling/ci/restore_check.sh`) devolve o ambiente ao
  estado conhecido; o dataset nunca se mistura com os places migrados
  sem `place_map` explícito.
- **Avaliação:** `data_quality_report` sobre a série carregada deve
  reproduzir os `expected_findings` do manifesto (E1: "sem nenhuma métrica
  absoluta em `fail`" para o `golden`).
- **Export sintético:** o mesmo pacote alimenta o export de pesquisa
  (research-export — "o dataset sintético publica no mesmo formato para
  validar consumidores"): minimização do dicionário aplicada sobre dados
  já sintéticos testa o pipeline sem tocar em PII.

## 10. Conferência cruzada do aceite

| Critério da #114 | Onde se cumpre |
|---|---|
| Dataset exercita **todos os tipos** da taxonomia | §5 — matriz cobre as 10 famílias + `monitoring_session`; os 3 tipos sem contrato detalhado usam o mínimo registrado marcado `provisional`; o tipo `BLOCKED` tem fatia `blocked_off` declarada (§5.10) |
| Volumes/padrões **documentados** e sintéticos | §3–§4 — atlas, calendário, perfis horários BRT, volumes/dia, composição de grupos e durações como parâmetros declarados; §8 — higiene e marcação |
| Nunca dados reais | §1.1, §8 — nenhum insumo de campo real existe nem é usado; identificadores obrigatoriamente `sint` |
| Se script incluído: execução local determinística | §7 — seed + PRNG declarado + `scenario.json` publicado + `dataset_hash` reproduzível; o script é opcional na issue e **não** faz parte desta entrega (§12) |

## 11. Gaps e divergências registradas

| Item | Situação | Encaminhamento |
|---|---|---|
| `media_snapshot` | `BLOCKED` (protocolo 10.1 + D2/D3) | Fatia `blocked_off` por padrão, só metadados quando habilitada por flag explícita — §5.10 |
| `voucher_event`, `agency_arrival` | `GAP` da taxonomia (epic #5 fechada sem decomposição) | Fatias `provisional` sobre o payload mínimo registrado — §5.4/§5.5; contrato completo exige decisão humana |
| `incident_event`, `decision_log` | Contrato 9.2 ainda não existe | Fatias `provisional` sobre o mínimo §2.6/§2.10 — §5.6/§5.8 |
| Reservas (pousada/restaurante) | Sem tipo canônico — divergência registrada na taxonomia §5 | Atlas não inventa `reservation_event`; projeção legada cobre `reservations` — §3.1 |
| Volumes §4 | Parâmetros plausíveis, não medidos — teste de 2026-03-25 sem observações estruturadas | Calibração é insumo do shadow E3 (PILOT_PLAN §4: limiares `*(proposta)*`) |
| Loader/API v1 | Scaffold ausente (issue #116, pendente) | Pacote é artefato offline; a carga em staging é passo posterior ao scaffold |
| Heartbeat de frota | Telemetria do plano de autenticação, fora dos 10 tipos | `device_id`/`printer_ref` amarrados pelo atlas; geração de batidas não pertence a esta spec — §3.2 |

## 12. Fora de escopo

- Implementação do `synthgen`, loader e qualquer código — esta entrega é a
  spec; `tooling/` opcional da issue não é exercitado neste ciclo.
- Store de eventos, API v1, endpoints ou migrations (issue #116 própria).
- Dados reais, dados do teste 2026-03-25, produção, hardware de campo e
  qualquer carga fora de staging descartável — `#manual`.
- Contratos detalhados dos tipos `provisional`/`BLOCKED` — sequência da
  fila e decisões humanas próprias.
- Cartografia/DRP — domínio separado.

## 13. Plano de validação

1. Revisão documental: links locais resolvidos; nenhum artefato executável
   novo — mudança exclusivamente documental em
   `docs/contracts/synthetic-dataset.md`.
2. Cobertura do aceite: §5 lista as 10 famílias + `monitoring_session` com
   estado declarado (`generated`/`provisional`/`blocked_off`) — nenhum tipo
   omitido; §10 cruza cada critério da #114 com a seção que o cumpre.
3. Consistência cruzada: famílias de verbos conferem com
   `events/README.md` §2; comandos/entidades citados existem nos contratos
   #23/#85/#86/#94/#98; `metric_key` de §6 existem em `data-quality.md` §3;
   janelas civis seguem TIMEZONE_POLICY (BRT → UTC); enum `dataset_state`
   segue o inventário #108.
