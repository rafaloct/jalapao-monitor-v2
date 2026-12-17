# Contrato — Gate de qualidade de dados para IA (`ai_data_gate`)

- **Status:** `PROPOSED` — recorte do epic [#12](https://github.com/rafaloct/jalapao-monitor-v2/issues/12) (tarefa 12.1 da [decomposição](../proposals/EPIC_DECOMPOSITION.md), Issue [#102](https://github.com/rafaloct/jalapao-monitor-v2/issues/102)).
- **Escopo:** especificação das **pré-condições objetivas e determinísticas** que precisam passar sobre o histórico canônico (ou subconjunto explicitamente rotulado em modo legado) antes que qualquer baseline ou modelo preditivo possa ser avaliado, treinado ou exibido.
- **Princípio bloqueante (`HUMAN_GATE`):** **dados insuficientes são bloqueio declarado, nunca autorização.** Este gate impede o uso de amostras fracas ou contaminadas, mas sua aprovação (`PASS`) **não** autoriza deploy automático de modelo nem decisões automáticas sobre atrativos (decisão de modelo e provedor é gate humano no Epic #12).
- **Depende de:**
  - [Spec de qualidade e completude de dados](./data-quality.md) (#99 — produz `data_quality_report` e os status `pass` / `warn` / `fail` / `insufficient_data` / `not_computable`)
  - [Política de Timezone](../TIMEZONE_POLICY.md) (janelas e dias civis em `America/Sao_Paulo`, timestamps autoritativos em UTC)
  - [Dicionário de dados](./data-dictionary.md) (#100) e [export reprodutível](./research-export.md) (#101)
  - [Matriz de Acesso](../security/ACCESS_MATRIX.md) (#13)

---

## 1. Regra de ouro: falha explícita e zero falso positivo

1. **Bloqueio por ausência ou insuficiência:** se **qualquer** pré-condição obrigatória tiver status `insufficient_data`, `not_computable` ou `fail` em [`data-quality.md`](./data-quality.md), o gate retorna **`status = "BLOCKED"` (`passed = false`)**.
2. **Proibição de imputação silenciosa ou preenchimento circular:** registros encerrados como estimados (ex.: saída não registrada fechada por ciclo fixo / `is_estimated = true` / ajuste `saida_nao_registrada`) **não** podem mascarar completude de permanência nem alimentar médias de duração/ocupação avaliadas pelo gate (`AGENTS.md`, `ACCESS_MATRIX_GAP_170.md` §1).
3. **Granularidade do veredito:** o gate é avaliado **por atrativo (`place_id`) × janela histórica `[from, to)`**. Um atrativo com base saudável **não** libera outro atrativo sem histórico suficiente (proibido "transferir" aprovação sem validação própria).
4. **Reprodutibilidade obrigatória:** o resultado do gate referencia o `report_id` do `data_quality_report` consumido, a versão da spec (`spec_version`), os identificadores de borda (`first_event_id`, `last_event_id`) e o `input_mode` (`canonical` | `legacy` | `mixed`).

---

## 2. Pré-condições objetivas do gate

Todas as condições abaixo são verificadas deterministicamente sobre o recorte `[from, to)` em horário de Brasília (`America/Sao_Paulo`):

### 2.1 Janela histórica e volume mínimo (por `place_id`)

| Código | Pré-condição | Limiar mínimo (`PASS`) | Resultado se violada |
|---|---|---|---|
| **G-WIN-01** | Dias operáveis observados com sessão (`comp.cobertura_dia`) | **≥ 60 dias civis BRT operáveis** na janela (para baseline semanal/diário) e cobertura **≥ 80%** dos dias do calendário declarado (`operating_calendar`) | `BLOCKED (insufficient_history)` |
| **G-WIN-02** | Cobertura de dias da semana | Cada dia da semana operável do atrativo (seg–dom aplicável) com **≥ 4 ocorrências válidas** na janela | `BLOCKED (incomplete_weekday_coverage)` |
| **G-WIN-03** | Volume mínimo de visitas reais concluídas | **≥ 200 visitas válidas** com `entry_time` e `exit_time` **não estimados** (ou ≥ 30 grupos/semana em atrativos de baixa vazão, nunca < 100 visitas totais) | `BLOCKED (insufficient_sample_size)` |
| **G-WIN-04** | Sazonalidade para modelos além do baseline simples | Para avaliação de componente sazonal (alta/baixa temporada, feriados prolongados): **≥ 2 ciclos comparáveis** ou declaração explícita de escopo limitado a regime observado | `WARN` para baseline simples; `BLOCKED` para modelo sazonal |

### 2.2 Integridade e completude (consumo direto de `data-quality.md`)

| Código | Métrica consumida (`data-quality.md`) | Exigência para `PASS` | Resultado se violada |
|---|---|---|---|
| **G-INT-01** | `comp.envelope_fields`, `comp.payload_minimo`, `prov.actor_device`, `prov.source_declarada`, `prov.schema_compat` | `100%` (`status = pass`) em `input_mode = canonical` (em `legacy`, marca restrição explícita — §3) | `BLOCKED (contract_violation)` |
| **G-INT-02** | `integ.pax_balance`, `integ.duracao_negativa`, `integ.sequencia_impossivel`, `integ.chave_duplicada` | **Zero violações** (`value = 0`, `status = pass`) | `BLOCKED (integrity_failure)` |
| **G-INT-03** | `integ.ref_orfa` | `≤ 1%` (sem `fail`) | `BLOCKED (orphan_references)` |
| **G-COMP-01** | `comp.visit_encerrada` e `comp.queue_resolvida` | **≥ 90%** encerradas sem ajuste estimado; taxa de `saida_nao_registrada` / `is_estimated` **≤ 15%** dos registros da janela | `BLOCKED (high_estimated_exit_rate)` |
| **G-COMP-02** | `comp.session_fechada` | **≥ 85%** das sessões encerradas corretamente | `BLOCKED (unclosed_sessions)` |

### 2.3 Tempestividade, unicidade e conformidade LGPD

| Código | Métrica consumida (`data-quality.md`) | Exigência para `PASS` | Resultado se violada |
|---|---|---|---|
| **G-TIME-01** | `time.relogio_adiantado` | **≤ 5%** (sem `fail`); ordenação analítica usa exclusivamente `server_timestamp` em modo canônico | `BLOCKED (clock_skew_excessive)` |
| **G-TIME-02** | `time.ingest_lag_p95` | Sem `fail` (> 24 h) sustentado por mais de 10% da janela | `BLOCKED (stale_ingestion)` |
| **G-UNIQ-01** | `uniq.legado_sobreposicao` | Em `legacy/mixed`, pares suspeitos de duplicidade multi-tablet ≤ 2% das visitas (ou deduplicados explicitamente no preparo com trilha registrada) | `BLOCKED (multi_tablet_duplication)` |
| **G-LGPD-01** | `min.texto_livre_pii` + exclusão de campos `pii` | **Zero** campo `pii` no dataset de entrada do modelo; achados de PII em texto livre resolvidos ou excluídos antes do recorte | `BLOCKED (pii_contamination)` |
| **G-CIRC-01** | Limite operacional / capacidade cadastrada | Atrativos sem capacidade/limite vigente declarado ficam bloqueados para métricas de taxa de ocupação (`occupancyRatio = null` — nunca fallback `0`) | `BLOCKED (missing_capacity_reference)` |

---

## 3. Regra explícita para modo legado (`input_mode = legacy | mixed`)

Enquanto a API v1 de eventos canônicos não estiver em produção e os dados vierem das collections PocketBase (`visits`, `place_visits`, `reservations`):

1. As métricas `time.*` e de envelope ficam `not_computable` no `data-quality.md` (§7).
2. Por padrão, o gate para **produção de modelos** permanece **`BLOCKED`** em `input_mode = legacy` para qualquer uso automatizado, pois os timestamps são de relógio de cliente (`arrival_time`, `entry_time`, `exit_time`) e existe janela de sobreposição multi-tablet.
3. Para **experimentos offline em histórico / avaliação exploratória de baseline** (Issue #103), permite-se executar o gate em perfil explícito `profile = "exploratory_legacy"` **somente** se G-WIN-01..03, G-INT-02 (durações negativas = 0), G-COMP-01 (≤ 15% saídas estimadas), G-UNIQ-01 e G-LGPD-01 passarem — e o artefato gerado deve carregar obrigatoriamente o selo `mode = "exploratory_legacy_only"`.

---

## 4. Saída canônica do gate (`ai_data_gate_verdict`)

```json
{
  "gate_id": "aig_synth01",
  "spec_version": "1.0.0",
  "evaluated_at": "2026-12-17T14:00:00Z",
  "place_id": "plc_synth01",
  "period_brt": { "from": "2026-10-01", "to": "2026-12-16", "tz": "America/Sao_Paulo" },
  "profile": "canonical_production",
  "quality_report_ref": "dqr_synth01",
  "input_mode": "canonical",
  "status": "BLOCKED",
  "passed": false,
  "blocking_reasons": [
    {
      "code": "G-WIN-01",
      "metric_key": "comp.cobertura_dia",
      "observed": 28,
      "required": 60,
      "detail": "insufficient_data: apenas 28 dias operáveis na janela"
    }
  ],
  "warnings": []
}
```

---

## 5. Critérios de aceite para futura implementação

- [ ] Dado um `data_quality_report` com qualquer métrica obrigatória em `insufficient_data`, `not_computable` ou `fail`, `ai_data_gate` retorna `status = "BLOCKED"` e `passed = false`.
- [ ] Visitas encerradas com `is_estimated = true` ou motivo `saida_nao_registrada` são descontadas do denominador de `G-WIN-03` e contadas contra `G-COMP-01`.
- [ ] Capacidade ausente (`null` ou `<= 0`) bloqueia `G-CIRC-01` em vez de gerar `0%` de ocupação.
- [ ] Nenhum consumidor downstream (`OCCUPANCY_BASELINE`, treino ou UI) aceita saída com `passed = false`.
