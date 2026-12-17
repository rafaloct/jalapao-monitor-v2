# Contrato — Regras determinísticas de detecção de anomalias

- **Status:** `PROPOSED` — recorte do epic [#12](https://github.com/rafaloct/jalapao-monitor-v2/issues/12) (tarefa 12.3 da [decomposição](../proposals/EPIC_DECOMPOSITION.md), Issue [#104](https://github.com/rafaloct/jalapao-monitor-v2/issues/104)).
- **Escopo:** catálogo de **regras determinísticas** executadas sobre a série de eventos canônicos (e modo legado mapeado quando indicado) para sinalizar inconsistências operacionais e proteger a qualidade do dataset de pesquisa.
- **Princípio inegociável:** **nenhuma regra depende de modelo estatístico, ML ou LLM.** Todas as regras são predicados determinísticos auditáveis e geram apenas **alertas / recomendações para ação humana** — nunca apagam eventos, nunca sobrescrevem registros silenciosamente e nunca fecham atrativos automaticamente (`AGENTS.md`).
- **Depende de:**
  - [Taxonomia canônica de eventos](./events/README.md) (#97 — `DEPENDS_ON` da #104)
  - [Envelope de comandos](./monitoring-session.md) (#23) e [spec de qualidade de dados](./data-quality.md) (#99)
  - [Política de Timezone](../TIMEZONE_POLICY.md) (virada de dia BRT = `America/Sao_Paulo`, timestamps verdadeiros em `server_timestamp` UTC)
  - [Indicadores ambientais / limite operacional](./environmental-indicators.md) (#94)

---

## 1. Princípios de funcionamento

1. **100% determinístico e reproduzível:** dada a mesma sequência de eventos canônicos até `T`, o motor de regras produz exatamente o mesmo conjunto de alertas (`anomaly_finding`), sem aleatoriedade nem chamadas a LLM.
2. **Proibido mutação silenciosa:** detectar uma anomalia **nunca** altera o estado de `visit`, `queue_entry` ou `places`. Toda correção de dado passa por evento compensatório explícito (`*.corrected` ou evento de ajuste auditado por ator humano).
3. **Sem PII no alerta:** os findings carregam apenas `rule_id`, `entity_ref` / `event_id` opacos, `place_id` e valores numéricos/temporais; nunca reproduzem `group_label`, `notes` ou nomes pessoais.
4. **Complemento à `data-quality.md`:** enquanto `data-quality.md` mede taxas agregadas (`integ.*`, `time.*`), este contrato define a detecção item a item e a **ação humana associada**.

---

## 2. Catálogo de regras determinísticas

| `rule_id` | Nome | Condição determinística (sobre eventos/timestamps UTC e dia BRT) | Limiar padrão e justificativa | Severidade | Ação humana associada |
|---|---|---|---|---|---|
| **ANOM-01** | **Saída ausente além do limite (`stale_open_visit`)** | Evento `visit.entered` ativo sem `visit.exited` correspondente após `elapsed = now_utc - entry_server_ts > T_max`, **ou** registro aberto de dia civil BRT anterior (`brt_day(entry_server_ts) < brt_day(now_utc)`) | **Fervedouro:** `T_max = 3 h` (ou `> 3× ciclo`, piloto ≈ 21 min); **Demais atrativos:** `T_max = 8 h` ou virada do dia BRT (00:00 `America/Sao_Paulo`). Evita inflar ocupação atual e contaminação de permanência | `warn` (> limiar no dia) / `high` (virada de dia BRT) | Operador confere no local e executa encerramento manual auditado (`Encerrar (estimado)` / `saida_nao_registrada`), excluído das médias de permanência |
| **ANOM-02** | **Fila esquecida aberta (`stale_queue_entry`)** | `queue.entered` sem `queue.called` nem `queue.left` após `elapsed > 3 h` no mesmo dia BRT ou após mudança de dia BRT | `T_queue = 3 h` (alinhado à regra pública do Hub `QUEUE_STALE_HOURS = 3` e revisão #226/#231) | `warn` / `high` na virada | Operador confirma se o grupo desistiu e registra saída da fila; sistema público oculta da situação vigente sem apagar o evento |
| **ANOM-03** | **Permanência ou intervalo negativo (`negative_duration`)** | Qualquer par causal com `end_ts < start_ts` em `server_timestamp` (`arrived_at → called_at`, `arrived_at → entered_at`, `entered_at → exited_at`, `opened_at → closed_at`) | `0 ms` de tolerância (`delta < 0`). Tempo negativo é fisicamente impossível e indica bug de cliente ou correção incorreta | `critical` | Bloqueia inclusão da duração na pesquisa (`data-quality` `integ.duracao_negativa`); coordenação/técnico audita `event_id` e emite evento `*.corrected` |
| **ANOM-04** | **Sequência de estados impossível (`impossible_state_transition`)** | Transição fora da máquina de estados: `visit.exited` sem `visit.entered`; `visit.entered` em atrativo com fila obrigatória sem `queue.called` (quando aplicável); evento modificando entidade já terminal (`exited`, `resolved`, `closed`, `voided`); `pax_exited > pax_qty` | `0` ocorrências permitidas (`count > 0`). Viola invariante de conservação (`queue-visit.md` §2) | `critical` | Rejeitar comando na API quando em tempo real; se ocorrido em modo legado/import, isolar entidade do dataset analítico e abrir revisão para gestor/coordenador |
| **ANOM-05** | **Duração implausivelmente curta ou longa (`implausible_stay_duration`)** | Visita concluída (`entered → exited`) com `duration_min < 3 min` (exceto cancelamento/erro imediato) **ou** `duration_min > 180 min` em fervedouro / `> 720 min` em atrativo diurno | `[3 min, 180 min]` para fervedouro (alinhado a `CYCLE_PLAUSIBLE_MIN/MAX` em `queue-position.ts`); `> 12 h` diurno. Filtra testes de balcão e esquecimentos | `info` (< 3 min) / `warn` (> teto) | Operador confere se foi lançamento de erro (usa tela **Registros** para corrigir/excluir com motivo); pipeline exclui automaticamente de medianas de espera |
| **ANOM-06** | **Ocupação instantânea muito acima do limite operacional (`over_limit_spike`)** | Soma de `pax_visiting` simultâneo excede `operational_limit` vigente em **> 150%** (ou salto `> 2×` sem fechamento prévio) durante sessão ativa | `> 1,5 × operational_limit` (apenas quando limite cadastrado > 0). Pode indicar esquecimento de baixas consecutivas ou entrada em comboio sem registro de saída | `warn` (> 100% em checagem prolongada > 30 min) / `high` (> 150%) | Alerta visual ao operador no tablet e ao `coordenador` no painel para conferir quem ainda está realmente no atrativo (nunca altera o teto nem fecha o local) |
| **ANOM-07** | **Relógio de tablet fora de sincronia (`device_clock_skew`)** | `occurred_at > server_timestamp + 5 min` (relógio adiantado) ou `occurred_at < server_timestamp - 24 h` fora de cenário de queda de rede declarada | `+5 min` adiante (alinhado a `time.relogio_adiantado` em `data-quality.md`); `-24 h` sem offline registrado | `warn` (pontual) / `high` (> 5% na sessão) | Coordenação/gestor confere data/hora BRT do tablet (`tablet.sh hora` / configurações Android); análise usa exclusivamente `server_timestamp` |
| **ANOM-08** | **Chave de idempotência reutilizada com payload divergente (`idempotency_payload_mismatch`)** | Mesmo `(actor_id, device_id, idempotency_key)` recebido com hash de payload distinto do evento original | `0` ocorrências permitidas. Indica falha grave de geração de chave ou corrupção na outbox local | `critical` | API rejeita segunda escrita (`409`); equipe técnica inspeciona logs do dispositivo e versão do app instalada |
| **ANOM-09** | **Sobreposição multi-tablet no mesmo grupo (`multi_tablet_duplicate_candidate`)** | Em `input_mode = legacy/mixed`: dois registros no mesmo `place_id` com `tablet_id` diferentes, mesmo código/pax e `|arrival_time_a - arrival_time_b| < 30 s` | `< 30 s` entre tablets distintos no mesmo local (risco conhecido do legado documentado em `AGENTS.md` e `data-quality.md` §3.4) | `warn` | Gestor ou coordenação confere na tela do posto se dois monitores lançaram o mesmo grupo e consolida/exclui a duplicata com motivo auditado |
| **ANOM-10** | **Silêncio súbito de estação em turno aberto (`active_station_silence`)** | Sessão `monitoring_session` aberta (`session.opened` sem `session.closed`) e dispositivo pareado sem heartbeat nem eventos por `> 60 min` dentro do horário de funcionamento BRT | `60 min` (conforme cadência de heartbeat e operação diurna). Indica perda de conectividade, bateria ou abandono de turno sem encerrar sessão | `warn` (> 60 min) / `high` (> 180 min) | Coordenação entra em contato com o posto ou marca verificação de conectividade/bateria na aba Tablets; não fecha a sessão sozinho |

---

## 3. Formato mínimo do alerta gerado (`anomaly_finding`)

Classe de dados: `operacional` (nunca exposta a `turista` ou `/tv`).

```json
{
  "finding_id": "anm_synth01",
  "rule_id": "ANOM-01",
  "spec_version": "1.0.0",
  "detected_at": "2026-12-17T14:00:00Z",
  "place_id": "plc_synth01",
  "severity": "high",
  "entity_kind": "visit",
  "entity_ref": "vst_synth42",
  "event_refs": ["evt_synth88"],
  "evidence": {
    "entry_server_ts": "2026-12-16T18:10:00Z",
    "entry_day_brt": "2026-12-16",
    "current_day_brt": "2026-12-17"
  },
  "recommended_human_action": "Conferir no posto e encerrar visita antiga com motivo auditado (saida_nao_registrada).",
  "resolution_state": "open"
}
```

---

## 4. Ciclo de tratamento humano

1. `open` → alerta recém-detectado pela avaliação determinística.
2. `acknowledged` → operador/gestor/coordenador visualizou o alerta.
3. `resolved_by_event` → fechado automaticamente apenas quando surge evento compensatório humano (`*.corrected`, `visit.exited` com ajuste, `session.closed`) que elimina a condição da regra.
4. `dismissed_with_reason` → falso alarme operacional justificado por ator autorizado (`gerente`/`coordenador`) com código de motivo — o alerta permanece no histórico de auditoria.

---

## 5. Critérios de aceite para futura implementação

- [ ] Todas as 10 regras (`ANOM-01` a `ANOM-10`) implementadas como funções puras determinísticas sobre a série de eventos (sem dependência de LLM, API externa ou estado mutável oculto).
- [ ] Nenhuma regra modifica ou exclui eventos automaticamente.
- [ ] Todos os alertas gerados contêm `rule_id`, severidade, evidência sem PII e `recommended_human_action`.
- [ ] Limiares temporais diários respeitam `America/Sao_Paulo` (`TIMEZONE_POLICY.md`) sobre `server_timestamp`.
