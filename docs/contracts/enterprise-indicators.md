# Catálogo — indicadores do empreendimento

- **Status:** `PROPOSED` — recorte do epic
  [#8](https://github.com/rafaloct/jalapao-monitor-v2/issues/8) (tarefa 8.1 da
  [decomposição](../proposals/EPIC_DECOMPOSITION.md)). Aguarda revisão na
  [#117](https://github.com/rafaloct/jalapao-monitor-v2/issues/117).
- **Escopo:** o **catálogo de indicadores operacionais do empreendimento** —
  definição, fórmula determinística, fonte de eventos canônicos (ou `GAP`
  declarado), granularidade, unidade, comportamento em modo legado
  (`input_mode=legacy|mixed`), classe de dados e projeções por audiência para
  as sete famílias previstas: **movimento do dia**, **receita/canal**,
  **no-show**, **origem**, **permanência**, **picos** e **equipe/turnos**.
  Monitoramento turístico apenas — cartografia/DRP é domínio separado; este
  catálogo não transforma o sistema em ERP generalista (epic #8).
- **Depende de:** taxonomia canônica de eventos
  [`events/README.md`](./events/README.md) (#97 — `DEPENDS_ON` declarado na
  #117), envelope aprovado em [`monitoring-session.md`](./monitoring-session.md)
  (#23), contratos [`queue-visit.md`](./queue-visit.md) (#98),
  [`payment-print-events.md`](./payment-print-events.md) (#86),
  [`receipt.md`](./receipt.md) (#85), [`daily-close.md`](./daily-close.md)
  (#88), [`payment-methods-config.md`](./payment-methods-config.md) (#89),
  [`environmental-indicators.md`](./environmental-indicators.md) (#94),
  [`data-quality.md`](./data-quality.md) (#99),
  [`data-dictionary.md`](./data-dictionary.md) (#100),
  [`device-lifecycle.md`](./device-lifecycle.md) (#106), matriz de acesso
  aprovada [`../security/ACCESS_MATRIX.md`](../security/ACCESS_MATRIX.md)
  (#13) e [`../TIMEZONE_POLICY.md`](../TIMEZONE_POLICY.md). Nenhuma API
  implementada — este documento é especificação.
- **Consumidores previstos:** painel gerencial do Hub (`gerente` /
  `coordenador`, futuro scaffold #116), conciliação em
  [`daily-close.md`](./daily-close.md), visões de
  [`research-export.md`](./research-export.md) e futuro fechamento de caixa
  unificado do empreendimento (bloqueado na decomposição §5 até decisão de ERP
  + API v1).
- **Exemplos:** payloads inline — identificadores **sintéticos** (escopo
  permitido da #117 restringe esta entrega a este arquivo).

---

## 1. Princípios e invariantes

1. **Indicador é projeção derivada, nunca evento de escrita.** Todo indicador
   nasce deterministicamente da série imutável de eventos `applied` com
   `server_timestamp` na janela declarada (envelope
   [`monitoring-session.md`](./monitoring-session.md) §1–§3). Comandos
   `rejected` nunca entram; `duplicate` é deduplicado; correções
   `*.corrected` (`supersedes_event_id`) substituem o valor lógico do evento
   corrigido na projeção.
2. **Ausência estrutural é `not_computable`, nunca zero silencioso.** Quando
   uma métrica depende de tipo em `GAP` na taxonomia (`agency_arrival`,
   `voucher_event`, `reservation_event`) ou de coleção inexistente em
   `input_mode=legacy`, o resultado é `status = "not_computable"` com
   `value = null`. Abaixo do denominador mínimo `min_n`, o resultado é
   `status = "insufficient_data"` (mesma regra de
   [`data-quality.md`](./data-quality.md) §1.2).
3. **Tempo civil em `America/Sao_Paulo`, armazenamento UTC.** Dias civis
   (`place_day`, `enterprise_day`) e faixas horárias (`place_hour`) seguem
   `America/Sao_Paulo` (BRT = UTC-3 o ano todo; meia-noite BRT = `03:00:00Z`
   — [`../TIMEZONE_POLICY.md`](../TIMEZONE_POLICY.md)), sempre sobre o
   `server_timestamp` autoritativo (nunca `occurred_at` do relógio do cliente).
4. **Limite operacional ≠ capacidade ambiental.** Indicadores de utilização de
   teto (`peak.operational_limit_utilization_pct`,
   `peak.daily_quota_utilization_pct`) confrontam fluxo contra `operational_limit`
   ([`environmental-indicators.md`](./environmental-indicators.md) §5) ou
   `normative_capacities` ([`../POCKETBASE_SCHEMA.md`](../POCKETBASE_SCHEMA.md)
   AUD-2). Nunca equivalem a capacidade de carga ou capacidade ambiental e
   jamais usam esse rótulo em projeção pública (`AGENTS.md`).
5. **Receita operacional não é escrita fiscal nem ERP.** Indicadores `rev.*`
   somam `amount_cents` declarados em `payment_event` / `receipt` (moeda
   `BRL`); não substituem NF-e/NFC-e, conciliação bancária ou sistema
   contábil (`receipt.md` §1, `payment-print-events.md` D5).
6. **Minimização de PII e não-vigilância individual.** Campos `pii` e
   `pii`-adjacentes (`guest_name`, `contact_phone`, `group_label`, `notes`,
   `reason`) nunca integram indicadores. `origin_city` segue `generalizar` sob
   `k_min` (lacuna institucional D1 em
   [`../security/RETENTION_POLICY.md`](../security/RETENTION_POLICY.md);
   candidato `k_min >= 5`). Indicadores de equipe medem **cobertura operacional
   de estações e turnos**, nunca ranking punitivo individual — até porque, no
   modelo aprovado ([`device-lifecycle.md`](./device-lifecycle.md) §1), o
   `operador` autentica pela estação (`device_token`), cujo `actor_id` é o
   principal do tablet pareado.
7. **Escopo `place` × `enterprise` (gap organizacional explícito).** Na
   arquitetura especificada até aqui (`payment-methods-config.md` §1/D1),
   `place_id` é a unidade operacional base (`atr`), enquanto `emp`
   (empreendimento do `gerente` em
   [`../security/ACCESS_MATRIX.md`](../security/ACCESS_MATRIX.md) §3) agrega
   o conjunto de `place_id`s sob gestão do mesmo titular. Como não existe ainda
   entidade `enterprise` versionada nos contratos, rollups `enterprise_*`
   assumem a relação `enterprise_id -> place_id[]` do cadastro futuro (gap G6,
   §7.2).

---

## 2. Granularidades, agregação e estrutura do catálogo

### 2.1 Escalões de granularidade (`grain`)

| `grain` | Chave do recorte | Janela / fuso | Regra de rollup |
|---|---|---|---|
| `place_hour` | `place_id` × hora civil BRT (`YYYY-MM-DDTHH`) | 60 min BRT convertidos a UTC | Base para picos horários e perfis intradiários |
| `place_shift` | `place_id` × dia civil BRT × `shift` | Sessões `monitoring_session` do `shift` na data BRT | Exige `monitoring_session.shift`; `not_computable` no legado |
| `place_day` | `place_id` × dia civil BRT (`YYYY-MM-DD`) | `[03:00:00Z, +24h)` UTC | Alinhado a `daily_close.totals` (`daily-close.md` §4) |
| `place_period` | `place_id` × intervalo `[from, to)` UTC ou dias BRT | Intervalo declarado | Percentuais e médias agregam **numeradores e denominadores** (nunca média simples de percentuais diários) |
| `enterprise_day` / `enterprise_period` | `enterprise_id` (`place_id[]`) × dia BRT ou período | Soma sobre `place_id`s do empreendimento | Respeita escopo `emp` do `gerente` |
| `territory_period` | Todos `place_id`s ativos × período | Rollup territorial | Exclusivo `coordenador`, `pesquisador` (`pesquisa`) e `admin` |

### 2.2 Convenções da tabela de indicadores

Cada indicador do §3 declara:

- **`key`**: identificador estável (`<família>.<nome>`).
- **Definição e fórmula**: expressão determinística sobre campos de eventos
  canônicos, com unidade (`pax`, `grupos`, `BRL_cents`, `%`, `min`, `sessoes`,
  `estacoes`, `eventos/h`).
- **Fonte canônica (`events/README.md`)**: tipo(s) e verbo(s) exatos da
  taxonomia ou **`GAP`** explicitamente declarado.
- **Granularidades / Quebras**: escalões válidos e dimensões de corte
  (`channel`, `method_ref`, `origin_city`, `shift`, etc.).
- **Classe / Audiências (`ACCESS_MATRIX.md`)**: classe dominante e quem pode
  ler.
- **Modo legado (`input_mode=legacy`)**: mapeamento sobre `visits`,
  `place_visits`, `reservations`, `normative_capacities` (PocketBase atual) ou
  `not_computable`.

---

## 3. Catálogo de indicadores por família

### 3.1 Movimento do dia (`mov.*`)

Mede demanda recebida, admissões efetivas, saídas e composição básica de fluxo.
Consistente com os contadores de `daily_close.totals` (`queue` e `visits`).

| `key` | Definição | Fórmula determinística | Unid. | Fonte canônica | Granularidades / quebras | `min_n` | Legado (`input_mode=legacy`) |
|---|---|---|---|---|---|---|---|
| `mov.pax_arrived` | Total de pessoas que chegaram ao atrativo (fila ou chegada direta/espera) | $\sum \text{pax\_qty}(\text{queue.entered}) + \sum \text{pax\_qty}(\text{visit.arrived}) + \sum \text{pax\_qty}(\text{visit.entered sem } \text{visit.arrived} \text{ nem } \text{queue.entered} \text{ prévios})$ | `pax` | `queue_event` (`queue.entered`, `queue.corrected`), `visit.*` (`visit.arrived`, `visit.entered`, `visit.corrected`) | `place_hour`, `place_shift`, `place_day`, `place_period`, `enterprise_*`, `territory_*` | 1 | `visits` (`arrival_time` na janela) + `place_visits` (`arrival_time` na janela) |
| `mov.pax_entered` | Total de pessoas que iniciaram permanência efetiva no recurso (água, trilha, atrativo) | $\sum \text{pax\_qty}(\text{visit.entered})$ aplicados na janela (com valor corrigido por `visit.corrected`) | `pax` | `visit.*` (`visit.entered`, `visit.corrected`) | `place_hour`, `place_shift`, `place_day`, `place_period`, `enterprise_*`, `territory_*` | 1 | `visits` (`entry_time != null` na janela) + `place_visits` (`entry_time ?? arrival_time` na janela quando `status != 'queued'`) |
| `mov.pax_exited_resource` | Total de pessoas com saída efetiva do recurso registrada | $\sum \min(\text{pax\_qty}, \text{pax\_visiting}_{\text{antes}})$ sobre `visit.exited` aplicados na janela (exclui desistências na área de espera onde `entered_at IS NULL`, `queue-visit.md` §3.2) | `pax` | `visit.*` (`visit.exited`, `visit.corrected`) | `place_hour`, `place_shift`, `place_day`, `place_period`, `enterprise_*` | 1 | `visits` (`status='concluido'`, `exit_time` na janela) + `place_visits` (`status='exited'`, `entry_time != null`, `exit_time` na janela) |
| `mov.queue_left_pax` | Total de pessoas que deixaram a fila sem entrar no recurso, quebrado por motivo | $\sum \text{pax\_qty}(\text{queue.left})$ agrupado por `reason` $\in \{\text{desistencia}, \text{no\_show}, \text{operator\_removed}\}$ | `pax` | `queue_event` (`queue.left`, `queue.corrected`) | `place_shift`, `place_day`, `place_period`, `enterprise_*`; quebra `reason` | 1 | `not_computable` — `removeFromQueue` apaga o registro no legado (`queue-visit.md` D1) |
| `mov.groups_count` | Número de grupos/atendimentos distintos iniciados | $\text{count\_distinct}(\text{group\_ref} \text{ criados em } \text{queue.entered}) + \text{count\_distinct}(\text{visit\_ref} \text{ criados em } \text{visit.arrived/entered} \text{ com } \text{group\_ref}=\text{null})$ | `grupos` | `queue_event` (`queue.entered`), `visit.*` (`visit.arrived`, `visit.entered`) | `place_shift`, `place_day`, `place_period`, `enterprise_*` | 1 | `count_distinct(visits.group_id)` + `count(place_visits.id)` |
| `mov.courtesy_pax` | Visitantes admitidos em regime de cortesia (sem pagamento) | $\sum \text{pax\_qty}(\text{receipt.issued} \text{ com } \text{channel}=\text{"courtesy"} \land \text{state}=\text{"issued"})$ | `pax` | `receipt` (`receipt.issued`, `receipt.voided` — adendo `receipt.md` §10) | `place_day`, `place_period`, `enterprise_*` | 1 | `not_computable` (sem coleção de recibos no PocketBase) |
| `mov.agency_pax` | **(`GAP`)** Visitantes originados por chegada/check-in formal de agência ou guia | Alvo: $\sum \text{pax\_qty}(\text{agency\_arrival.checked\_in})$. Proxy parcial operacional (somente com cobrança): $\sum \text{pax\_qty}(\text{receipt.issued} \text{ com } \text{channel}=\text{"agency"} \land \text{state}=\text{"issued"})$ | `pax` | **`GAP`**: `agency_arrival` (`GAP` em `events/README.md` §2.8/§5); proxy parcial em `receipt` (`receipt.issued`) | `place_day`, `place_period`, `enterprise_*` | 1 | `not_computable` (sem identificação de agência no legado) |
| `mov.net_occupancy_end` | Saldo instantâneo de pessoas ainda presentes no atrativo ao fim do corte (`visiting` + `waiting`) | $\sum_{\text{visit aberta no cursor}} \text{pax\_visiting} + \sum_{\text{visit aberta}} \text{pax\_pending} + \sum_{\text{queue aberta}} (\text{pax\_waiting} + \text{pax\_called})$ | `pax` | `visit.*` (`visit.arrived/entered/exited`), `queue_event` (`queue.entered/left`) | `place_hour`, `place_day` (fim do corte) | 1 | Soma `pax_qty` de `visits`/`place_visits` em `status ∈ {fila, agua, visiting, queued}` no corte |

> **Nota sobre `mov.pax_arrived` vs `mov.pax_entered`:** Em atrativos com fila
> (`fervedouro`), `mov.pax_arrived` inclui quem desistiu antes da água; a
> diferença `mov.pax_arrived - mov.pax_entered - mov.queue_left_pax` ao fim
> do dia corresponde ao saldo não resolvido (`unresolved_queue` no fechamento,
> `daily-close.md` §5).

---

### 3.2 Receita e canal (`rev.*`)

Mede faturamento operacional declarado recebido, estornos, pendências de
autorização, mix por canal e por método de pagamento configurado
([`payment-methods-config.md`](./payment-methods-config.md)). **Todas as
métricas desta família são `not_computable` em `input_mode=legacy`** (PocketBase
atual não possui `payment_event` nem `receipt`).

| `key` | Definição | Fórmula determinística | Unid. | Fonte canônica | Granularidades / quebras | `min_n` | Legado (`input_mode=legacy`) |
|---|---|---|---|---|---|---|---|
| `rev.gross_settled_cents` | Receita operacional bruta confirmada na janela | $\sum \text{amount\_cents}(\text{payment.settled})$ aplicados na janela (com `payment.corrected`) | `BRL_cents` | `payment_event` (`payment.settled`, `payment.corrected`) | `place_shift`, `place_day`, `place_period`, `enterprise_*`; quebras `channel`, `method_ref` (`payment_method.kind`) | 1 | `not_computable` |
| `rev.refunded_cents` | Total de estornos operacionais registrados na janela (parciais e totais) | $\sum \text{amount\_cents}(\text{payment.refunded})$ aplicados na janela | `BRL_cents` | `payment_event` (`payment.refunded`) | `place_day`, `place_period`, `enterprise_*`; quebras `channel`, `method_ref` | 1 | `not_computable` |
| `rev.net_operational_cents` | Receita operacional líquida (confirmado menos estornos aplicados na janela) | `rev.gross_settled_cents - rev.refunded_cents` | `BRL_cents` | `payment_event` (`payment.settled`, `payment.refunded`, `payment.corrected`) | `place_shift`, `place_day`, `place_period`, `enterprise_*`; quebras `channel`, `method_ref` | 1 | `not_computable` |
| `rev.refund_rate_pct` | Parcela da receita bruta estornada no período | $\frac{\text{rev.refunded\_cents}}{\text{rev.gross\_settled\_cents}} \times 100$ (para `period` ≥ 7 dias; em dia único, sinalizar se estorno refere cobrança de dia anterior) | `%` | `payment_event` (`payment.settled`, `payment.refunded`) | `place_period`, `enterprise_period`, `territory_period` | 10 pagamentos | `not_computable` |
| `rev.authorized_pending_cents` | Saldo autorizado ainda não liquidado (`state = authorized`) ao fim da janela | $\sum \text{amount\_cents}$ de entidades `payment` em `state = "authorized"` no cursor final | `BRL_cents` | `payment_event` (`payment.authorized`, `payment.settled`, `payment.voided`) | `place_day`, `enterprise_day`; quebra `method_ref` | 1 | `not_computable` |
| `rev.voided_count` | Quantidade e valor de autorizações anuladas antes da liquidação | $\text{count}(\text{payment.voided})$ e $\sum \text{amount\_cents}$ correspondentes | `transacoes` / `BRL_cents` | `payment_event` (`payment.voided`) | `place_day`, `place_period`, `enterprise_*` | 1 | `not_computable` |
| `rev.channel_share_pct` | Participação percentual da receita líquida (e de transações/pax pagos) por canal (`walk_in`, `agency`, `online`) | $\frac{\text{rev.net\_operational\_cents}(\text{channel}=c)}{\text{rev.net\_operational\_cents}(\text{total})} \times 100$ (em transações pagas e cortesias, usa `receipt.issued` `state=issued` por `channel ∈ {walk_in, agency, online, courtesy}`) | `%` | `payment_event` (`payment.settled`, `payment.refunded`) + `receipt` (`receipt.issued`, `receipt.voided` para incluir `courtesy`) | `place_day`, `place_period`, `enterprise_*`, `territory_period` | 10 transações | `not_computable` |
| `rev.method_mix_pct` | Participação percentual por método de pagamento configurado (`method_ref` / `payment_method.kind`) | $\frac{\text{rev.net\_operational\_cents}(\text{method\_ref}=m)}{\text{rev.net\_operational\_cents}(\text{total})} \times 100$ | `%` | `payment_event` (`payment.settled`, `payment.refunded`, `payment.corrected`) + catálogo `payment_method` (`payment_method.defined`) | `place_day`, `place_period`, `enterprise_*` | 10 transações | `not_computable` |
| `rev.avg_ticket_per_pax_cents` | Valor operacional líquido médio por visitante com cobrança | $\frac{\text{rev.net\_operational\_cents}}{\sum \text{pax\_qty de } \text{receipt.issued}(\text{state}=\text{"issued"} \land \text{payment} \neq \text{null})}$ (ou junção via `linked_ref` → `queue_entry`/`visit` quando recibo não emitido) | `BRL_cents/pax` | `payment_event` + `receipt` (`receipt.issued`, `receipt.voided`) / `queue_event` / `visit.*` | `place_day`, `place_period`, `enterprise_*`, `territory_period`; quebra `channel` | 10 pax pagantes | `not_computable` |
| `rev.cash_divergence_cents` | Diferença declarada entre dinheiro físico contado e soma derivada do sistema | $\sum (\text{observed\_cents} - \text{expected\_cents})$ de `close_divergence` (`kind = "cash_total"`) no período | `BRL_cents` | `daily_close` / `close_divergence` (`close.divergence_recorded` — adendo `daily-close.md` D5) | `place_day`, `place_period`, `enterprise_*` | 1 fechamento | `not_computable` |

---

### 3.3 No-show e desistência (`noshow.*`)

Separa explicitamente o **no-show de fila** (já coberto pelos eventos
canônicos `queue.*` em [`queue-visit.md`](./queue-visit.md) §4.3) do **no-show
de reservas, agências e vouchers** (que dependem de tipos ainda em `GAP` na
taxonomia [`events/README.md`](./events/README.md) §5).

| `key` | Definição | Fórmula determinística | Unid. | Fonte canônica | Granularidades | `min_n` | Legado (`input_mode=legacy`) |
|---|---|---|---|---|---|---|---|
| `noshow.queue_no_show_rate_pct` | % de pessoas chamadas da fila que não compareceram para entrar no recurso | $\frac{\sum \text{pax\_qty}(\text{queue.left com } \text{reason}=\text{"no\_show"})}{\sum \text{pax\_qty}(\text{queue.called})} \times 100$ (em `queue_entry` resolvidas até o corte) | `%` | `queue_event` (`queue.called`, `queue.left`, `queue.corrected`) | `place_shift`, `place_day`, `place_period`, `enterprise_*`, `territory_period` | 10 pax chamados | `not_computable` — `removeFromQueue` apaga o registro no legado (`queue-visit.md` D1) |
| `noshow.queue_abandonment_rate_pct` | % de pessoas que entraram na fila e saíram antes da admissão efetiva (desistência + no-show) | $\frac{\sum \text{pax\_qty}(\text{queue.left com } \text{reason} \in \{\text{"desistencia"}, \text{"no\_show"}\})}{\sum \text{pax\_qty}(\text{queue.entered})} \times 100$ | `%` | `queue_event` (`queue.entered`, `queue.left`, `queue.corrected`) | `place_shift`, `place_day`, `place_period`, `enterprise_*`, `territory_period` | 10 pax na fila | `not_computable` (mesmo motivo D1) |
| `noshow.waiting_area_drop_rate_pct` | % de visitantes no fluxo contador que chegaram à área de espera (`visit.arrived`) e saíram sem entrar no recurso | $\frac{\sum \text{pax\_qty}(\text{visit.exited onde } \text{entered\_at}=\text{null})}{\sum \text{pax\_qty}(\text{visit.arrived})} \times 100$ | `%` | `visit.*` (`visit.arrived`, `visit.exited`, `visit.corrected`) | `place_day`, `place_period`, `enterprise_*` | 10 pax em espera | Aproximável em `place_visits`: $\text{status}=\text{'exited'} \land \text{entry\_time}=\text{null}$ / total `place_visits` com `arrival_time` |
| `noshow.reservation_rate_pct` | **(`GAP`)** % de passageiros com reserva agendada para a janela que não realizaram check-in dentro da tolerância | Alvo (quando `reservation_event` existir): $\frac{\sum \text{pax\_qty}(\text{reserva expirada / não comparecida})}{\sum \text{pax\_qty}(\text{agendadas na janela})} \times 100$ | `%` | **`GAP`**: `reservation_event` ausente na taxonomia (`events/README.md` §5 — divergência registrada) | `place_day`, `place_period`, `enterprise_*`, `territory_period` | 10 pax reservados | **Computável (ressalva legado)** via `reservations`: $\frac{\sum \text{pax\_qty}(\text{status}=\text{'reserva'} \text{ após fim da janela/tolerância})}{\sum \text{pax\_qty}(\text{scheduled\_time na janela})}$ (`data-dictionary.md` §3.4/§7.2) |
| `noshow.agency_rate_pct` | **(`GAP`)** % de passageiros pré-registrados por agência/guia sem check-in efetivado | Alvo: $\frac{\sum \text{pax\_qty}(\text{agency\_arrival.registered sem } \text{checked\_in})}{\sum \text{pax\_qty}(\text{agency\_arrival.registered})} \times 100$ | `%` | **`GAP`**: `agency_arrival` (`GAP` em `events/README.md` §2.8/§5) | `place_day`, `place_period`, `enterprise_*` | 10 pax de agência | `not_computable` |
| `noshow.voucher_expiration_rate_pct` | **(`GAP`)** % de vouchers pré-emitidos (`kind=reservation`) que expiraram sem resgate | Alvo: $\frac{\text{count}(\text{voucher.expired com } \text{kind}=\text{"reservation"})}{\text{count}(\text{voucher.issued com } \text{kind}=\text{"reservation"})} \times 100$ | `%` | **`GAP`**: `voucher_event` (`GAP` em `events/README.md` §2.3/§5) | `place_day`, `place_period`, `enterprise_*` | 10 vouchers | `not_computable` |

---

### 3.4 Origem dos visitantes (`orig.*`)

Mede a procedência geográfica (`origin_city`) declarada na chegada/entrada.
Na visão `pesquisa` e em relatórios compartilhados fora da operação local,
células abaixo de `k_min` são generalizadas para UF/região
([`data-dictionary.md`](./data-dictionary.md) §1/§7.2).

| `key` | Definição | Fórmula determinística | Unid. | Fonte canônica | Granularidades | `min_n` | Legado (`input_mode=legacy`) |
|---|---|---|---|---|---|---|---|
| `orig.city_distribution` | Volume (`pax`) e participação (`%`) por `origin_city` declarada (generalizada a UF/região abaixo de `k_min` em `pesquisa`) | $\sum \text{pax\_qty}$ e $\frac{\sum \text{pax\_qty}(c)}{\sum \text{pax\_qty}(\text{com origem})} \times 100$ sobre eventos criadores (`queue.entered`, `visit.arrived`, `visit.entered` direto sem `arrive`/`queue` prévio) | `pax` / `%` | `queue_event` (`queue.entered`, `queue.corrected`), `visit.*` (`visit.arrived`, `visit.entered`, `visit.corrected`); opcional `agency_arrival` (`GAP`) | `place_day` (operacional), `place_period`, `enterprise_period`, `territory_period` | 20 eventos criadores (e `k_min` por célula em `pesquisa`) | `visits.origin_city` + `place_visits.origin_city` (e `reservations.origin_city` quando não duplicar `place_visits`) |
| `orig.macro_region_mix_pct` | Participação percentual por macro-região de origem (`local_jalapao`, `tocantins_outros`, `outros_estados_br`, `exterior`, `nao_informado`) | $\frac{\sum \text{pax\_qty}(\text{map\_region}(\text{origin\_city})=r)}{\sum \text{pax\_qty}(\text{total})} \times 100$ (**Nota de gap:** exige tabela de normalização IBGE para `origin_city`, §7.2 G5) | `%` | `queue_event` (`queue.entered`), `visit.*` (`visit.arrived`, `visit.entered`) | `place_period`, `enterprise_period`, `territory_period` | 20 eventos criadores | Mesmo cálculo sobre `visits`/`place_visits` (sujeito a texto livre não normalizado) |
| `orig.completeness_pct` | Cobertura de preenchimento de `origin_city` nos eventos criadores (espelha `comp.origin_city` de `data-quality.md` §3.1) | $\frac{\text{count}(\text{eventos criadores com } \text{origin\_city} \neq \text{null/vazio})}{\text{count}(\text{eventos criadores na janela})} \times 100$ | `%` | `queue_event` (`queue.entered`), `visit.*` (`visit.arrived`, `visit.entered`) | `place_shift`, `place_day`, `place_period`, `enterprise_*`, `territory_period` | 20 eventos criadores | % de linhas em `visits` + `place_visits` com `origin_city` não vazio |

---

### 3.5 Permanência e espera (`dwell.*`)

Mede tempos reais de espera e permanência a partir de `server_timestamp`
autoritativo. Pares com duração negativa (`integ.duracao_negativa > 0` em
[`data-quality.md`](./data-quality.md) §3.2) são excluídos do cálculo de
média/percentis e sinalizados em `quality_flags`.

| `key` | Definição | Fórmula determinística | Unid. | Fonte canônica | Granularidades | `min_n` | Legado (`input_mode=legacy`) |
|---|---|---|---|---|---|---|---|
| `dwell.visit_duration_avg_min` | Permanência média no recurso (da entrada efetiva até a saída), ponderada por `pax` e por grupo | $\frac{\sum_{i} \text{pax\_qty}_i \cdot \frac{t_{\text{exit},i} - t_{\text{enter},i}}{60}}{\sum_{i} \text{pax\_qty}_i}$ sobre parcelas de `visit.exited` com `entered_at != null` e $t_{\text{exit},i} \ge t_{\text{enter},i}$ (idem sem ponderação por `pax` para média de grupos) | `min` | `visit.*` (`visit.entered`, `visit.exited`, `visit.corrected`) | `place_shift`, `place_day`, `place_period`, `enterprise_period`, `territory_period` | 10 saídas concluídas | `(exit_time - entry_time)` em `visits` (`status='concluido'`) e `place_visits` (`status='exited'`, `entry_time != null`) — **relógio de cliente** (degradado) |
| `dwell.visit_duration_p50_p90_min` | Mediana (`p50`) e percentil 90 (`p90`) da duração de permanência no recurso | Quantis empíricos $Q_{0.50}$ e $Q_{0.90}$ de $\frac{t_{\text{exit},i} - t_{\text{enter},i}}{60}$ sobre saídas concluídas válidas | `min` | `visit.*` (`visit.entered`, `visit.exited`) | `place_day`, `place_period`, `enterprise_period`, `territory_period` | 10 saídas concluídas | Mesmo cálculo sobre `visits`/`place_visits` com `entry_time` e `exit_time` (degradado) |
| `dwell.queue_wait_avg_min` | Tempo médio de espera na fila (chegada na fila até chamada) ou na área de espera do contador | Fluxo fila: média (ponderada por `pax`) de $\frac{\text{called\_at} - \text{arrived\_at}}{60}$ entre `queue.entered` e `queue.called`. Fluxo contador com espera: $\frac{\text{entered\_at} - \text{arrived\_at}}{60}$ quando `visit.arrived` precedeu `visit.entered` | `min` | `queue_event` (`queue.entered`, `queue.called`), `visit.*` (`visit.arrived`, `visit.entered`) | `place_shift`, `place_day`, `place_period`, `enterprise_period`, `territory_period` | 10 chamadas / entradas com espera | `(entry_time - arrival_time)` em `visits` (`agua`/`concluido`) e `place_visits` onde `entry_time > arrival_time` (degradado) |
| `dwell.queue_wait_p90_min` | Percentil 90 de espera até chamada/entrada (indica cauda de desconforto para o visitante) | $Q_{0.90}$ da distribuição de espera definida em `dwell.queue_wait_avg_min` | `min` | `queue_event` (`queue.entered`, `queue.called`), `visit.*` (`visit.arrived`, `visit.entered`) | `place_day`, `place_period`, `enterprise_period`, `territory_period` | 20 chamadas / entradas com espera | Mesmo cálculo sobre `visits`/`place_visits` (degradado) |
| `dwell.call_to_entry_lag_min` | Intervalo médio entre a chamada na fila (`queue.called`) e a entrada efetiva no recurso (`visit.entered`) | Média de $\frac{\text{visit.entered.server\_timestamp} - \text{queue.called.server\_timestamp}}{60}$ por parcela admitida via `group_ref` | `min` | `queue_event` (`queue.called`), `visit.*` (`visit.entered`) | `place_day`, `place_period`, `enterprise_*` | 10 admissões | `not_computable` (legado `moveToWater` grava apenas `entry_time`) |

---

### 3.6 Picos, lotação e utilização de limite operacional (`peak.*`)

Identifica horários de concentração, profundidade máxima de fila e taxa de
uso dos limites operacionais configurados. **Regra inegociável:** utilização de
limite refere-se exclusivamente a `operational_limit` / `normative_capacities`
(teto administrativo — nunca capacidade ambiental).

| `key` | Definição | Fórmula determinística | Unid. | Fonte canônica | Granularidades | `min_n` | Legado (`input_mode=legacy`) |
|---|---|---|---|---|---|---|---|
| `peak.simultaneous_pax_max` | Ocupação simultânea máxima observada no recurso na janela | $\max_{t \in [from, to)} O(t)$, com $O(t) = O(from) + \sum_{\tau \le t} \Delta_{\text{enter}}(\tau) - \sum_{\tau \le t} \Delta_{\text{exit}}(\tau)$ sobre `visit.entered` e `visit.exited` ordenados por `server_timestamp` | `pax` | `visit.*` (`visit.entered`, `visit.exited`, `visit.corrected`) | `place_hour`, `place_shift`, `place_day`, `place_period` | 1 entrada | Reconstrução por `entry_time`/`exit_time` em `visits` + `place_visits` (degradado por relógio de cliente) |
| `peak.queue_depth_max` | Profundidade máxima simultânea da fila de espera (`waiting + called`) | $\max_{t \in [from, to)} Q(t)$, onde `queue.entered` soma `+pax_qty` e `visit.entered` (com `group_ref`) + `queue.left` subtraem `-pax_qty` | `pax` | `queue_event` (`queue.entered`, `queue.left`), `visit.*` (`visit.entered`) | `place_hour`, `place_shift`, `place_day`, `place_period` | 1 grupo em fila | Parcial em `visits` (`arrival_time` → `entry_time`), distorcido por D1 (`removeFromQueue` apaga desistências) |
| `peak.hourly_entries_profile` | Volume de entradas por hora civil BRT (`00..23`) e identificação da hora-pico (`peak_hour_brt`) | $E(h) = \sum_{\text{hourBRT}(t)=h} \text{pax\_qty}(\text{visit.entered})$; `peak_hour_brt` = $\arg\max_h E(h)$ | `pax/h` + hora BRT | `visit.*` (`visit.entered`) e `queue_event` (`queue.entered` para perfil de chegadas) | `place_day`, `place_period`, `enterprise_*`, `territory_period` | 10 entradas | Agrupamento por `hourBRT(entry_time ?? arrival_time)` em `visits` + `place_visits` |
| `peak.operational_limit_utilization_pct` | Razão entre o pico simultâneo observado e o limite operacional simultâneo vigente | $\frac{\text{peak.simultaneous\_pax\_max}}{\text{operational\_limit}(\text{kind}=\text{"simultaneous"}).value} \times 100$ (`not_computable` se não houver limite simultâneo vigente; `capacity_snapshot` serve de fallback informativo quando `operational_limit` ausente) | `%` | `visit.*` (`visit.entered`, `visit.exited`) + `operational_limit` (`limit.defined` em `environmental-indicators.md` §5) | `place_hour`, `place_day`, `place_period` | 1 entrada + limite vigente | `peak.simultaneous_pax_max / normative_capacities.capacity_instantaneous * 100` (ou `places.capacity_total` quando `capacity_instantaneous` ausente) |
| `peak.daily_quota_utilization_pct` | Razão entre o total de visitantes admitidos no dia civil BRT e a cota diária normativa/operacional | $\frac{\text{mov.pax\_entered (dia BRT)}}{\text{operational\_limit}(\text{kind}=\text{"daily"}).value} \times 100$ (ex.: Dunas 600/dia, Serra 250/dia — alinhado à trava 80% de redirecionamento do Hub) | `%` | `visit.*` (`visit.entered`) + `operational_limit` (`limit.defined` `kind="daily"`) | `place_day`, `place_period` | 1 dia + cota vigente | `mov.pax_entered / normative_capacities.capacity_daily * 100` (`not_computable` se `capacity_daily` nulo) |
| `peak.minutes_above_80pct_limit` | Tempo acumulado em minutos no qual a ocupação simultânea ficou $\ge 80\%$ do limite operacional simultâneo (sinal de pressão operacional) | $\sum_{[t_k, t_{k+1}) \text{ onde } O(t_k) \ge 0.8 \cdot L_{\text{sim}}} (t_{k+1} - t_k)$ em minutos | `min` | `visit.*` (`visit.entered`, `visit.exited`) + `operational_limit` (`kind="simultaneous"`) | `place_day`, `place_period`, `enterprise_*` | 1 dia + limite simultâneo | Reconstrução por `visits`/`place_visits` + `normative_capacities.capacity_instantaneous` (degradado) |

---

### 3.7 Equipe, estações e turnos (`team.*`)

Mede cobertura operacional, continuidade de coleta e esforço por turno/estação.
Conforme [`device-lifecycle.md`](./device-lifecycle.md) §1, operadores de campo
autenticam por `device_token` (estação pareada, sem conta nominal pessoal),
logo os indicadores canônicos existentes medem **estações/sessões ativas**, não
frequência nominal de pessoas físicas (lacuna registrada em `team.shift_coverage_vs_planned_pct`).

| `key` | Definição | Fórmula determinística | Unid. | Fonte canônica | Granularidades | `min_n` | Legado (`input_mode=legacy`) |
|---|---|---|---|---|---|---|---|
| `team.sessions_by_shift_count` | Sessões de monitoramento abertas e encerradas por turno (`shift`) e dia BRT | $\text{count}(\text{session.opened})$ e $\text{count}(\text{session.closed})$ agrupados por `(place_id, dia BRT, shift)` | `sessoes` | `monitoring_session` (`session.opened`, `session.closed`, `session.corrected` — `monitoring-session.md` §4–§6) | `place_shift`, `place_day`, `place_period`, `enterprise_*` | 1 | `not_computable` (legado não possui `monitoring_session` nem `shift`) |
| `team.active_monitoring_hours` | Horas totais de cobertura de monitoramento ativo no atrativo (união de intervalos de sessão e soma bruta por estação) | `station_hours` = $\sum \frac{\min(t_{\text{close}}, \text{to}) - \max(t_{\text{open}}, \text{from})}{3600\text{s}}$; `physical_coverage_hours` = medida da união $\bigcup [\max(t_{\text{open}}, \text{from}), \min(t_{\text{close}}, \text{to}))$ no `place_id` | `horas` | `monitoring_session` (`session.opened`, `session.closed`, `session.corrected`) | `place_shift`, `place_day`, `place_period`, `enterprise_*` | 1 sessão | `not_computable` |
| `team.active_stations_count` | Quantidade de estações/tablets distintos com atividade registrada na janela | $\text{count\_distinct}(\text{device\_id})$ com `session.opened` ou eventos `applied` na janela | `estacoes` | `monitoring_session` (`session.opened`) + envelope comum (`device_id`) | `place_shift`, `place_day`, `place_period`, `enterprise_*` | 1 | $\text{count\_distinct}(\text{tablet\_id})$ em `visits` + `place_visits` |
| `team.events_per_session_hour` | Densidade média de eventos operacionais registrados por hora de sessão ativa (métrica de carga operacional da estação) | $\frac{\text{count}(\text{queue.*}, \text{visit.*}, \text{payment.*}, \text{receipt.*} \text{ aplicados na janela})}{\text{team.active\_monitoring\_hours (station\_hours)}}$ | `eventos/h` | `monitoring_session` + `queue_event`, `visit.*`, `payment_event`, `receipt` (via `session_id`) | `place_shift`, `place_day`, `place_period`, `enterprise_*` | 1 sessão ≥ 1h | `not_computable` |
| `team.shift_coverage_vs_planned_pct` | **(`GAP`)** Aderência entre turnos/horas monitorados e a escala planejada de equipe/funcionamento do empreendimento | Alvo: $\frac{\text{horas ou turnos cobertos por } \text{session.opened/closed}}{\text{horas ou turnos previstos na escala declarada}} \times 100$ | `%` | **`GAP`**: (1) ausência de contrato para `operating_calendar`/`shift_schedule` (já citado em `data-quality.md` §3.1 `comp.cobertura_dia`); (2) `monitoring_session.shift` é string sem enum/horário fixado; (3) ausência de evento `staff_attendance` para equipe não-tablet (guias/condutores, apoio, manutenção) | `place_day`, `place_period`, `enterprise_*` | 7 turnos previstos | `not_computable` |

---

## 4. Formato da projeção (`enterprise_indicators_report`) e consultas

Os indicadores não criam comando `POST /v1/commands`; são servidos por
consultas read-only na futura API v1 (`GET /v1/enterprise_indicators`), no mesmo
padrão estrutural do `data_quality_report`
([`data-quality.md`](./data-quality.md) §5):

| Consulta prevista | Uso | Escopo mínimo |
|---|---|---|
| `GET /v1/enterprise_indicators?place_id={p}&from={utc}&to={utc}&grain={g}` | Painel do gerente/coordenador por atrativo | `operador` (próprio `atr`, subset §5), `gerente` (`emp`), `coordenador`/`admin` (`ter`) |
| `GET /v1/enterprise_indicators?enterprise_id={e}&from={utc}&to={utc}&grain=enterprise_day\|enterprise_period` | Visão consolidada do empreendimento (**depende do gap G6** de vínculo `enterprise -> place_id[]`) | `gerente` (`emp`), `coordenador`/`admin` (`ter`) |
| `GET /v1/enterprise_indicators/research?period={...}&place_ids={...}` | Projeção minimizada compatível com [`research-export.md`](./research-export.md) (sem `device_id`, `actor_id`, `close_divergence.note`, células `origin_city < k_min` generalizadas) | `pesquisador`, `coordenador`, `admin` |

### 4.1 Exemplo sintético (`place_day` BRT, modo canônico com gaps declarados)

```json
{
  "report_id": "eir_synth01",
  "spec_version": "1.0.0",
  "generated_at": "2026-11-21T12:00:00Z",
  "scope": {
    "grain": "place_day",
    "place_id": "plc_synth01",
    "civil_date_brt": "2026-11-20",
    "period": { "from": "2026-11-20T03:00:00Z", "to": "2026-11-21T03:00:00Z" },
    "civil_tz": "America/Sao_Paulo"
  },
  "inputs": {
    "input_mode": "canonical",
    "event_cursor": { "first_event_id": "evt_synth100", "last_event_id": "evt_synth511", "event_count": 412 },
    "k_min": 5,
    "operational_limit_ref": "lim_synth01"
  },
  "indicators": [
    { "key": "mov.pax_arrived", "family": "movimento", "value": 148, "unit": "pax", "n": 42, "status": "computed" },
    { "key": "mov.pax_entered", "family": "movimento", "value": 140, "unit": "pax", "n": 40, "status": "computed" },
    { "key": "mov.agency_pax", "family": "movimento", "value": null, "unit": "pax", "n": 0, "status": "not_computable", "gap_ref": "agency_arrival" },
    { "key": "rev.net_operational_cents", "family": "receita_canal", "value": 420000, "unit": "BRL_cents", "n": 36, "status": "computed", "breakdown": { "walk_in": 310000, "agency": 80000, "online": 30000 } },
    { "key": "noshow.queue_no_show_rate_pct", "family": "no_show", "value": 2.1, "unit": "%", "n": 143, "status": "computed" },
    { "key": "noshow.reservation_rate_pct", "family": "no_show", "value": null, "unit": "%", "n": 0, "status": "not_computable", "gap_ref": "reservation_event" },
    { "key": "orig.completeness_pct", "family": "origem", "value": 85.7, "unit": "%", "n": 42, "status": "computed" },
    { "key": "dwell.visit_duration_avg_min", "family": "permanencia", "value": 28.4, "unit": "min", "n": 38, "status": "computed" },
    { "key": "peak.simultaneous_pax_max", "family": "picos", "value": 12, "unit": "pax", "n": 40, "status": "computed", "meta": { "peak_hour_brt": "11" } },
    { "key": "peak.operational_limit_utilization_pct", "family": "picos", "value": 100.0, "unit": "%", "n": 40, "status": "computed", "meta": { "limit_label": "limite de visitação" } },
    { "key": "team.active_monitoring_hours", "family": "equipe_turnos", "value": 9.5, "unit": "horas", "n": 2, "status": "computed" },
    { "key": "team.shift_coverage_vs_planned_pct", "family": "equipe_turnos", "value": null, "unit": "%", "n": 0, "status": "not_computable", "gap_ref": "operating_calendar/shift_schedule" }
  ],
  "lineage": {
    "spec_version": "1.0.0",
    "data_quality_report_ref": "dqr_synth01"
  }
}
```

---

## 5. Projeções por audiência e autorização (`ACCESS_MATRIX.md`)

| Papel (`ACCESS_MATRIX.md` §1) | Escopo | Indicadores visíveis | Exclusões obrigatórias |
|---|---|---|---|
| `gerente` | `emp` (seus `place_id`s) | Todas as 7 famílias (`mov.*`, `rev.*`, `noshow.*`, `orig.*`, `dwell.*`, `peak.*`, `team.*`) | Sem `actor_id`/`device_id` fora do próprio empreendimento; sem ranking punitivo individual |
| `coordenador` / `admin` | `ter` (território completo) | Todas as 7 famílias em qualquer granularidade | — |
| `pesquisador` | `ter` (`D:pesquisa` minimizada) | `mov.*`, `noshow.*`, `orig.*` (células `< k_min` generalizadas para UF/região), `dwell.*`, `peak.*`, `rev.*` agregado por canal/método, `team.*` agregado sem `device_id`/`actor_id` | `rev.cash_divergence_cents` se expuser `note`; qualquer identificador operacional (`*_ref`, `device_id`, `actor_id`), texto livre e dados de outro `input_mode` não declarado (caso negativo **N4**) |
| `operador` | `atr` (próprio atrativo, sessão corrente) | Subconjunto operacional de turno: `mov.*` do dia, `dwell.*`, `peak.*` (`limite de visitação`), `noshow.queue_*` | Sem consolidado financeiro multi-dia/multi-atrativo e sem visão de outros atrativos (caso negativo **N1**) |
| `agencia_guia`, `display_tv`, `turista` | `agg` / `atr` / `self` | **Nenhum indicador gerencial do empreendimento** — recebem apenas a projeção pública [`public-place-content.md`](./public-place-content.md) (casos **N3**, **N6**, **N7**) | Tudo deste catálogo |

---

## 6. Modo legado (`input_mode=legacy|mixed`)

Enquanto a API v1 (#116) não existe e a produção opera sobre Flutter/Hive +
PocketBase (`visits`, `place_visits`, `reservations`, `normative_capacities`,
`manual_adjustment_events`), o catálogo aplica degradação explícita (mesmo
contrato de [`data-quality.md`](./data-quality.md) §7 e
[`daily-close.md`](./daily-close.md) §11):

| Família | Status no legado PocketBase | Limitações declaradas |
|---|---|---|
| `mov.*` | Parcial (`mov.pax_arrived`, `mov.pax_entered`, `mov.pax_exited_resource`, `mov.groups_count`, `mov.net_occupancy_end`) | Timestamps de relógio de cliente (`visits`/`place_visits`); sem `queue.left` (`mov.queue_left_pax = not_computable` por D1); sem `courtesy`/`agency_pax` |
| `rev.*` | **`not_computable`** | PocketBase atual não possui `payment_event`, `receipt` nem `daily_close` |
| `noshow.*` | `noshow.queue_*` = **`not_computable`**; `noshow.reservation_rate_pct` = **computável com ressalva** sobre `reservations`; `agency`/`voucher` = `not_computable` | `removeFromQueue` apaga linha em `visits` (D1); `reservations` usa `status` e `scheduled_time` de cliente sem evento canônico |
| `orig.*` | Computável (`visits.origin_city`, `place_visits.origin_city`, `reservations.origin_city`) | `origin_city` é texto livre sem normalização IBGE; risco de duplicidade quando reserva vira visita |
| `dwell.*` | Parcial (`visit_duration_*`, `queue_wait_*`); `call_to_entry_lag_min = not_computable` | Relógio de cliente; `duration_minutes` existe no schema mas app não envia |
| `peak.*` | Computável via `visits`/`place_visits` + `normative_capacities` | Relógio de cliente + janela cega de sync multi-tablet (~30s, `AGENTS.md`) |
| `team.*` | Apenas `team.active_stations_count` (`tablet_id` distinto); demais = **`not_computable`** | Sem `monitoring_session` nem `shift` |

Todo relatório emitido sobre base legada ou híbrida deve carregar
`input_mode: "legacy" | "mixed"` e marcar indicadores indisponíveis como
`not_computable`.

---

## 7. Conferência de cobertura e registro de gaps (aceite #117)

### 7.1 Conferência das sete famílias exigidas

| Família na #117 | Indicadores no catálogo | Eventos canônicos existentes mapeados | Gaps declarados | Indicadores sem fonte? |
|---|---|---|---|---|
| Movimento do dia (`mov.*`) | 8 (`pax_arrived`, `pax_entered`, `pax_exited_resource`, `queue_left_pax`, `groups_count`, `courtesy_pax`, `agency_pax`, `net_occupancy_end`) | `queue.entered`, `queue.left`, `queue.corrected`, `visit.arrived`, `visit.entered`, `visit.exited`, `visit.corrected`, `receipt.issued`, `receipt.voided` | `agency_arrival` (`GAP` §2.8/§5 da taxonomia) para `mov.agency_pax` | **0** |
| Receita / canal (`rev.*`) | 10 (`gross_settled_cents`, `refunded_cents`, `net_operational_cents`, `refund_rate_pct`, `authorized_pending_cents`, `voided_count`, `channel_share_pct`, `method_mix_pct`, `avg_ticket_per_pax_cents`, `cash_divergence_cents`) | `payment.authorized/settled/refunded/voided/corrected`, `receipt.issued/voided`, `payment_method.defined`, `close.divergence_recorded` | Bloqueio de implementação no legado (`not_computable`); divergência `daily_close` registrada como adendo D5 em `daily-close.md` | **0** |
| No-show (`noshow.*`) | 6 (`queue_no_show_rate_pct`, `queue_abandonment_rate_pct`, `waiting_area_drop_rate_pct`, `reservation_rate_pct`, `agency_rate_pct`, `voucher_expiration_rate_pct`) | `queue.entered`, `queue.called`, `queue.left` (`reason=no_show\|desistencia`), `visit.arrived`, `visit.exited` | `reservation_event` (ausente da taxonomia), `agency_arrival` (`GAP`), `voucher_event` (`GAP`) | **0** |
| Origem (`orig.*`) | 3 (`city_distribution`, `macro_region_mix_pct`, `completeness_pct`) | `queue.entered`, `queue.corrected`, `visit.arrived`, `visit.entered`, `visit.corrected` | Normalização IBGE de `origin_city` (G5); `agency_arrival` (`GAP`) como fonte adicional futura | **0** |
| Permanência (`dwell.*`) | 5 (`visit_duration_avg_min`, `visit_duration_p50_p90_min`, `queue_wait_avg_min`, `queue_wait_p90_min`, `call_to_entry_lag_min`) | `queue.entered`, `queue.called`, `visit.arrived`, `visit.entered`, `visit.exited`, `visit.corrected` | Nenhum gap canônico (apenas degradação por relógio de cliente no legado) | **0** |
| Picos (`peak.*`) | 6 (`simultaneous_pax_max`, `queue_depth_max`, `hourly_entries_profile`, `operational_limit_utilization_pct`, `daily_quota_utilization_pct`, `minutes_above_80pct_limit`) | `visit.entered`, `visit.exited`, `queue.entered`, `queue.left`, `limit.defined` (`operational_limit`) | Nenhum gap canônico (legado usa `normative_capacities`) | **0** |
| Equipe / turnos (`team.*`) | 5 (`sessions_by_shift_count`, `active_monitoring_hours`, `active_stations_count`, `events_per_session_hour`, `shift_coverage_vs_planned_pct`) | `session.opened`, `session.closed`, `session.corrected`, envelope (`actor_id`, `device_id`, `session_id`), família fluxo/pagamento | `operating_calendar`/`shift_schedule`, `shift` sem enum/janela padronizada e ausência de `staff_attendance` para equipe não-tablet | **0** |

**Resultado da conferência (aceite #117):** todos os **43 indicadores** listados
possuem fonte de evento canônica existente ou `GAP` formalmente declarado —
**nenhum indicador ficou sem fonte**.

### 7.2 Gaps e pendências registrados

| # | Gap / divergência | Origem | Impacto neste catálogo | Encaminhamento |
|---|---|---|---|---|
| G1 | `reservation_event` não existe na taxonomia de 10 tipos | `events/README.md` §5; `queue-visit.md` §7 | `noshow.reservation_rate_pct` é `not_computable` no canônico (usa `reservations` no legado) | Decisão humana na revisão da #97/#117: formalizar `reservation.*` ou manter no legado até #5 |
| G2 | `agency_arrival` sem contrato detalhado (`GAP`) | `events/README.md` §2.8, §5 | `mov.agency_pax` e `noshow.agency_rate_pct` permanecem `not_computable` até contrato de #5 | Abrir tarefa de contrato se o escopo da #5 for reaberto |
| G3 | `voucher_event` sem contrato de ciclo de vida (`GAP`) | `events/README.md` §2.3, §5 | `noshow.voucher_expiration_rate_pct` fica `not_computable` | Formalização de `voucher.*` (complemento a 7.3) |
| G4 | `operating_calendar` / `shift_schedule` sem contrato canônico; `monitoring_session.shift` é texto livre; `device_token` identifica estação e não pessoa física | `data-quality.md` §3.1 (`comp.cobertura_dia`); `monitoring-session.md` §4; `device-lifecycle.md` §1 | `team.shift_coverage_vs_planned_pct` é `not_computable`; indicadores `team.*` medem estações/turnos, não presença nominal de equipe não-tablet | Definir contrato de calendário/escala e enum de turnos quando o scaffold #116 avançar |
| G5 | `origin_city` sem dicionário/normalização IBGE no payload | `queue-visit.md` §2; `data-dictionary.md` §3.2 | `orig.macro_region_mix_pct` depende de normalização determinística de strings livres | Padronizar código IBGE ou seletor controlado em evolução do app/API |
| G6 | Entidade `enterprise` (agrupador multi-`place_id`) inexistente | `payment-methods-config.md` §1 / D1 | Granularidades `enterprise_day`/`enterprise_period` exigem vínculo explícito `enterprise_id -> place_id[]` | Definir na implementação da API v1 (#116) respeitando `ACCESS_MATRIX.md` escopo `emp` |
| G7 | `daily_close` e `receipt` em adendos fora da lista original de 10 tipos da #97 | `receipt.md` §10; `daily-close.md` D5 | `mov.courtesy_pax`, `rev.avg_ticket_per_pax_cents` e `rev.cash_divergence_cents` referenciam esses adendos | Consolidar na próxima revisão de `events/README.md` |

---

## 8. Relação com outros documentos, fora de escopo e validação

### 8.1 Relação com outros documentos

| Documento | Papel na relação |
|---|---|
| [`events/README.md`](./events/README.md) | Fonte primária da taxonomia canônica e dos status `CONTRATADO`/`PROPOSED`/`GAP` |
| [`monitoring-session.md`](./monitoring-session.md) | Envelope aprovado (`server_timestamp`, `actor_id`, `device_id`, `session_id`, `shift`) |
| [`queue-visit.md`](./queue-visit.md) | Fonte de `mov.*`, `noshow.queue_*`, `orig.*`, `dwell.*`, `peak.*` e divergência D1 do legado |
| [`payment-print-events.md`](./payment-print-events.md), [`receipt.md`](./receipt.md), [`payment-methods-config.md`](./payment-methods-config.md) | Fonte de `rev.*` (`BRL_cents`, `channel`, `method_ref`, `courtesy`) |
| [`daily-close.md`](./daily-close.md) | Consistência de `place_day` com `daily_close.totals` e fonte de `rev.cash_divergence_cents` |
| [`environmental-indicators.md`](./environmental-indicators.md) | Salvaguarda `operational_limit` ≠ capacidade ambiental e fonte dos tetos em `peak.*` |
| [`data-quality.md`](./data-quality.md) | Regras de `insufficient_data`/`not_computable`, `comp.origin_city` e exclusão de `integ.duracao_negativa` |
| [`data-dictionary.md`](./data-dictionary.md) & [`research-export.md`](./research-export.md) | Minimização `pesquisa` (`generalizar` sob `k_min`, supressão de PII e refs de dispositivo/ator) |
| [`device-lifecycle.md`](./device-lifecycle.md) | Modelo de `device_token` por estação para interpretação correta de `team.*` |
| [`../security/ACCESS_MATRIX.md`](../security/ACCESS_MATRIX.md) | Escopos `atr`/`emp`/`ter`/`agg` e casos negativos N1–N10 |
| [`../TIMEZONE_POLICY.md`](../TIMEZONE_POLICY.md) | Recortes civis em `America/Sao_Paulo` sobre armazenamento UTC |

### 8.2 Fora de escopo

- Implementação de endpoints `/v1/enterprise_indicators`, views SQL ou
  dashboards no `hub/` (depende do scaffold #116).
- Alteração de collections PocketBase (`visits`, `place_visits`, `reservations`,
  `normative_capacities`, `manual_adjustment_events`) ou do app Flutter.
- Integração fiscal/contábil (NF-e/NFC-e, ERP, gateway de pagamento) e
  fechamento de caixa unificado multi-empreendimento (decomposição §5).
- Definição de `k_min` institucional (lacuna D1) ou leitura de dados reais.
- Cartografia/DRP e recomendações automáticas por IA (`AGENTS.md`).

### 8.3 Plano de validação

1. **Cobertura de fontes (aceite #117):** conferência cruzada no §7.1 confirma
   que todos os 43 indicadores nas 7 famílias possuem fonte canônica mapeada ou
   `GAP` explícito (zero indicadores órfãos).
2. **Alinhamento normativo e arquitetural:** limites em `peak.*` preservam
   separação `operational_limit` ≠ capacidade ambiental; tempos civis em
   `America/Sao_Paulo` sobre `server_timestamp`; classes de dados e projeções
   conformes a `ACCESS_MATRIX.md` e `data-dictionary.md`.
3. **Revisão documental:** links relativos verificados no checkout; alteração
   estritamente documental em `docs/contracts/enterprise-indicators.md`.
