# Plano de piloto — recorte, gates e métricas aprovados

- **Status:** decisões PILOTO-1 a PILOTO-5 **aprovadas por Rafael em
  2026-12-19 15:33** (issue #15). Nenhuma etapa avança sem go/no-go humano
  explícito (§3) e nada neste documento, sozinho, autoriza coleta em campo,
  produção, cobrança ou uso de dados reais: isso exige atrativo real,
  contrato/termo assinado e checklist PILOTO-5 cumprido.
- **Tarefa:** [issue #113](https://github.com/rafaloct/jalapao-monitor-v2/issues/113)
  (tarefa 15.1 do epic [#15](https://github.com/rafaloct/jalapao-monitor-v2/issues/15),
  decomposição em [`docs/proposals/EPIC_DECOMPOSITION.md`](../proposals/EPIC_DECOMPOSITION.md)
  §12/§15), executada no ciclo de auto-desenvolvimento sobre `develop`.
- **Escopo:** o recorte proposto do piloto (§2), as etapas com gates de
  entrada/saída e go/no-go humano (§3) e as métricas mapeadas a fontes —
  `metric_key` da spec de qualidade, eventos canônicos, sondas de
  observabilidade ou insumos externos declarados (§4). Monitoramento
  turístico apenas — cartografia/DRP é domínio separado.
- **Depende de:** spec de qualidade e completude
  [`../contracts/data-quality.md`](../contracts/data-quality.md) (#99,
  concluída — métricas deste plano citam `metric_key` de lá), taxonomia de
  eventos [`../contracts/events/README.md`](../contracts/events/README.md)
  (#97), contratos [`../contracts/queue-visit.md`](../contracts/queue-visit.md)
  (#98), [`../contracts/device-heartbeat.md`](../contracts/device-heartbeat.md)
  (#109) e [`../contracts/environmental-indicators.md`](../contracts/environmental-indicators.md)
  (#94), ambientes [ENVIRONMENTS.md](ENVIRONMENTS.md), observabilidade
  [OBSERVABILITY_PLAN.md](OBSERVABILITY_PLAN.md) (#111), drill de restore
  (#110) e política de frota [FLEET_UPDATE_POLICY.md](FLEET_UPDATE_POLICY.md)
  (#112).
- **Divergência registrada na issue:** a decomposição §14 listou 15.1 na
  1ª onda, mas a tabela §15 declara `DEPENDS_ON=11.3` (issue #99). #99
  está concluída — dependência satisfeita.

## 1. Baseline observado (o que existe hoje)

| Fato | Fonte |
|---|---|
| Teste de campo inicial executado em 2026-03-25: 2 tablets, 2 monitores, ~10 locais, app legado Flutter+Hive→PocketBase | `CLAUDE.md` (histórico de versões); [`../BACKLOG.md`](../BACKLOG.md) |
| Observações estruturadas do teste **nunca foram registradas** — seção "Observações do Teste de Campo" do BACKLOG permanece `TODO` | [`../BACKLOG.md`](../BACKLOG.md) |
| Staging via Dokploy (`pb-jalapao-staging`, `jalapao-staging`); produção: PocketBase e pay-api na VM GCP `jalapao-prod` (`pb-jalapao`, `jalapao-pay`), Hub de produção (`jalapao`) no Dokploy, `.ipexdesenvolvimento.cloud` | [ENVIRONMENTS.md](ENVIRONMENTS.md) §1.1 |
| Staging contém dados migrados (5 places); produção estava vazia na verificação J-8 | evidências `docs/evidence/` (J-3/J-8) |
| **API v1 de eventos canônicos não existe** — scaffold é a issue #116 (pendente na fila) | decomposição §14.3 |
| Métricas sobre o app atual operam em `input_mode=legacy` — subconjunto degradado, sem envelope/`server_timestamp` | `data-quality.md` §7 |
| Drill de restore de `pb_data` em staging: 9 PASS / 0 FAIL | #110; `tooling/ci/restore_check.sh` |
| Observabilidade: `tooling/ci/smoke_staging.sh` manual; sondas externas são proposta aprovável, ainda não ativadas | [OBSERVABILITY_PLAN.md](OBSERVABILITY_PLAN.md) |
| Duplicidade multi-tablet no mesmo atrativo: janela cega de ~30s de sync, limitação documentada | `AGENTS.md`; `data-quality.md` `uniq.legado_sobreposicao` |

Duas consequências obrigatórias para o desenho do piloto:

1. **O piloto avalia o sistema que existe** (modo legado) até que a API de
   eventos exista. Toda métrica declara o `input_mode` em que é
   computável; métricas só canônicas ficam marcadas e não bloqueiam etapas
   do sistema atual.
2. **Captura de evidência entra no desenho.** O teste de 2026-03-25 não
   deixou observações estruturadas; cada etapa abaixo exige instrumento de
   registro antes de começar (§5).

## 2. Recorte aprovado em 2026-12-19

> **Decisões aprovadas:** 1 atrativo fervedouro primeiro (segundo só após o
> go do shadow do primeiro); piloto pago desde o dia 1, sem piloto
> gratuito/eterno; mensalidade de **R$ 600/mês por atrativo** (definida por Rafael em
> 2026-12-20); implantação opcional de R$ 3.000; tablet e impressora por
> conta do atrativo, com especificação mínima da TrioVia; como alternativa,
> a TrioVia oferece **aluguel de tablet a R$ 250/mês por unidade**;
> saída explícita ao fim do prazo ou com aviso de `[PREENCHER]` dias, dados
> exportados/entregues e acessos revogados, sem renovação automática
> silenciosa; shadow ≥14 dias operáveis e depois piloto como canal primário
> por `[PREENCHER]` semanas (sugestão aprovada: 4) com fallback manual;
> limiares M1–M17 deste plano como go/no-go escritos no contrato; dado real
> só após checklist PILOTO-5. Associação comercial é etapa seguinte, não a
> porta de entrada.

| Dimensão | Proposta | Razão |
|---|---|---|
| Atrativos | **1 fervedouro primeiro** (fluxo fila `fila→agua→concluido`); segundo atrativo contador só após o go do shadow do primeiro | Um dono real pagando e operando antes de dobrar suporte/LGPD/hardware |
| Dispositivos | **1 tablet por atrativo** + acesso do coordenador ao Hub | Regra multi-tablet (AGENTS.md, BACKLOG): dois tablets no mesmo atrativo não são presumidos seguros enquanto não houver lock otimista |
| Operadores | 1 monitor por atrativo + coordenador | Mesma forma do teste 2026-03-25 |
| Backend | Staging nas etapas E0–E2; **produção somente a partir do shadow (E3)** | Dados reais de campo nunca entram em staging |
| Janela do shadow | ≥14 dias operáveis *(proposta)* | Suficiente para `place_period` com denominadores mínimos (`min_n`) |
| Janela do piloto | `[PREENCHER]` semanas de operação regular (sugestão aprovada: 4) | Permite `territory_period` e tendência |
| Escopo funcional | Fila e visita (`queue.*`/`visit.*` legados: `visits`, `place_visits`), sync offline-first, leitura no Hub | O que existe, é usado e tem baseline |
| **Fora do recorte** | Pagamento/impressão (epic #6 — não implementado), voucher/QR (#7 — GAP), `media_snapshot` (#10 — `BLOCKED` por protocolo/D3), `agency_arrival` (GAP da #5), reservas de pousada/restaurante, IA/recomendação (#12), cartografia/DRP | Não existe, está bloqueado ou exige decisão humana própria |

## 3. Etapas e gates

Evolução por gates, não por big-bang (epic #15). Cada etapa declara
**entrada** (o que precisa estar verdadeiro para começar), **saída** (o
que precisa estar comprovado para propor avanço) e **go/no-go humano**
— a decisão de transição é sempre do mantenedor ou de delegado por ele
nomeado, registrada com evidência. Nenhuma transição é automática.

### E0 — Staging: o ambiente prova a si mesmo

- **Entrada:** compose `ops/dokploy` deployável; domínios staging
  respondendo; `env/staging.*.json` funcional.
- **Saída:** `tooling/ci/smoke_staging.sh` PASS nos 4 endpoints; drill de
  restore executado (`restore_check.sh` — feito em #110, reexecutar se o
  ambiente mudar); sondas de observabilidade ativadas conforme a opção
  escolhida em OBSERVABILITY_PLAN; places de referência disponíveis.
- **Go/no-go:** **humano** — sem staging estável nenhuma etapa sobe.

### E1 — Sintético: o dataset exercita o sistema

- **Entrada:** spec de dataset sintético (#114 — pendente na fila)
  utilizável; staging em estado descartável; gerador ou carga manual
  equivalente.
- **Saída:** dataset cobre todos os fluxos do recorte (fila fervedouro +
  contador); `data_quality_report` — ou avaliação equivalente em
  `input_mode=legacy` — sem nenhuma métrica absoluta em `fail`
  (`integ.*`, `comp.envelope_*` quando aplicável); volumes e padrões
  dia/hora plausíveis para o território.
- **Go/no-go:** **humano**.

### E2 — Mesa: hardware real em bancada

- **Entrada:** APK flavor `staging` instalado nos tablets do
  [inventário](DEVICE_INVENTORY.md); conta gestor sintética; cenários de
  conectividade (online, offline prolongado, reconexão) preparados.
- **Saída:** checklist executado dos fluxos do recorte ponta a ponta no
  hardware (a detalhar em #115); sync offline→online observado sem perda
  de registro; tempo de operação por fluxo medido (insumo da métrica de
  esforço §4); nenhum `fail` absoluto nas métricas computáveis.
- **Go/no-go:** **humano**.

### E3 — Shadow: um atrativo, em paralelo ao método atual

- **Entrada:** autorização do atrativo/gestão; produção (ou staging
  dedicado) escolhido pelo mantenedor; contagem paralela de referência
  definida (método atual do monitor); heartbeat/frota conforme spec
  `device-heartbeat.md` se já implementado — senão, insumo externo
  declarado.
- **Saída:** janela ≥14 dias operáveis cumprida; divergência de contagem
  app × referência dentro do limiar (§4, M11); `comp.cobertura_dia` ≥80%;
  `uniq.legado_sobreposicao` = 0 (1 tablet/atrativo); nenhum incidente de
  perda de dados; conectividade real caracterizada (`net_diag` ou log de
  campo).
- **Go/no-go:** **humano — gate principal.** O shadow é a primeira
  exposição a campo; divergência de contagem ou perda de registro é `no-go`.

### E4 — Piloto: operador real, canal primário no recorte

- **Entrada:** shadow aprovado; treinamento mínimo dos monitores; método
  manual mantido como fallback declarado; responsável operacional
  definido; instrumento de feedback (#115) pronto.
- **Saída:** janela do piloto cumprida; métricas §4 dentro dos limiares;
  relatório de qualidade por `place_day`/`place_period` produzido;
  feedback de operadores/turistas coletado; esforço operacional registrado.
- **Go/no-go final:** **humano.** Produção limitada exige, cumulativamente
  (gate final do epic #15): rollback comprovado, backup restaurável,
  observabilidade ativa, runbook e responsável definido — insumos já
  cobertos por [DOKPLOY_RUNBOOK.md](DOKPLOY_RUNBOOK.md), #110, #111 e
  FLEET_UPDATE_POLICY, a revalidar na janela.

### E5 — Produção limitada → expansão territorial

Fora do detalhamento deste plano. Expansão é decisão humana posterior,
informada pelo relatório do piloto.

## 4. Métricas — fonte e limiar

Fonte de cada métrica: `metric_key` da spec
[`data-quality.md`](../contracts/data-quality.md) (citada por nome),
evento canônico da taxonomia, sonda de observabilidade ou **insumo externo
declarado** (mesmo padrão de `operating_calendar` — registrado como
insumo, nunca silencioso). `—` = limiar a fixar na aprovação do recorte.

| # | Métrica (epic #15) | Fonte | Limiar *(proposta)* | Etapa | Modo |
|---|---|---|---|---|---|
| M1 | Completude da operação diária | `comp.session_fechada` | ≥95 warn / <80 fail | E1+ | ambos |
| M2 | Completude de visitas | `comp.visit_encerrada` | ≥95 warn / <85 fail | E1+ | ambos |
| M3 | Completude de fila (fervedouro) | `comp.queue_resolvida` | ≥95 warn / <85 fail | E1+ | ambos |
| M4 | Integridade do registro | `integ.pax_balance`, `integ.duracao_negativa`, `integ.sequencia_impossivel` | =0 (absoluto) | E1+ | ambos |
| M5 | Tempo de espera real | `queue_entry.called_at − arrived_at` e `visit.entered_at − arrived_at` (`queue-visit.md` §2–§3) | p95 ≤120min *(calibrar no shadow)* | E3+ | legado: `agua−fila` timestamps de cliente |
| M6 | **Erro de fila/ETA exibida** | *nenhuma projeção de ETA existe no app atual* | `not_computable` até feature existir | — | gap §6 |
| M7 | Tempo de atendimento (permanência) | `visit.exited_at − entered_at` por atrativo | faixa de referência do shadow; desvio >50% → revisão | E3+ | ambos |
| M8 | Falhas de sync/API | `prov.taxa_rejeicao`, `uniq.resposta_duplicada`, `time.ingest_lag_p95` | ≤2% warn / >10% fail · ≤5% · ≤360min warn | E2+ | canônico; legado: `time.*` não computável — falhas via log de sync + `uniq.legado_sobreposicao` |
| M9 | Disponibilidade de plataforma | sondas externas OBSERVABILITY_PLAN (`/api/health`, `/`, 60s) | ≥99% na janela do piloto | E3+ | infra |
| M10 | Disponibilidade de frota | `device-heartbeat.md` §4–5 (`reachability`, `fleet_alert`) | nenhum `offline` não explicado por `coverage_class` | E3+ | condicional — só se heartbeat implementado; senão insumo externo: log de campo |
| M11 | Fidelidade de contagem | insumo externo declarado: contagem paralela do monitor (método atual) | divergência ≤5% por `place_day` | E3 | externo |
| M12 | Duplicidade multi-tablet | `uniq.legado_sobreposicao` | =0 (recorte impõe 1 tablet/atrativo) | E3+ | legado/mixed |
| M13 | Reimpressões/cancelamentos | `print.reprinted`, `payment.refunded` | `not_applicable` — fora do recorte §2 | — | — |
| M14 | Adesão dos operadores | `comp.cobertura_dia` + `prov.taxa_correcao` + insumo externo: log de operador | ≥80% dias operáveis · ≤5% warn / >15% fail | E3+ | ambos + externo |
| M15 | Utilidade p/ agência/turista | insumo externo declarado: questionário de feedback (instrumento em #115) | — | E4 | externo |
| M16 | Incidências ambientais | `incident_event`/`observation.recorded` por `place_period` + `comp.cadencia_indicador` | ≥80% cadência quando indicadores ativos | E4 | canônico; legado: insumo externo — registro de ocorrências do monitor |
| M17 | Esforço operacional | insumo externo: tempo por fluxo medido em E2, reavaliado em E4 | não regredir >50% vs. E2 | E2, E4 | externo |

Regras deste plano sobre métricas:

1. `insufficient_data`/`not_computable` **nunca contam como pass nem
   fail** (data-quality §1.2) — relatório inconclusivo não sobe.
2. Métricas absolutas (`integ.*`, M12) não admitem override por atrativo.
3. Toda janela civil usa `America/Sao_Paulo` ([TIMEZONE_POLICY](../TIMEZONE_POLICY.md));
   armazenamento e relatórios em UTC.
4. Nenhuma métrica lê fluxo como capacidade ambiental — limite operacional
   ≠ capacidade de carga (AGENTS.md; `environmental-indicators.md` §10).

## 5. Captura de evidência por etapa

Lição do teste de 2026-03-25: sem instrumento declarado, observações se
perdem. Cada etapa arquiva em `docs/evidence/<etapa>-<data>/`:

- checklist executado (a definir em #115 — um por etapa);
- `data_quality_report` ou avaliação equivalente com `input_mode`
  declarado;
- saída de `smoke_staging.sh`/`restore_check.sh` quando aplicável;
- insumos externos (contagem paralela, log de operador, questionários) —
  identificáveis e reproduzíveis;
- registro da decisão go/no-go: quem decidiu, quando, sobre qual
  evidência.

## 6. Gaps e divergências registradas

| Item | Situação | Tratamento |
|---|---|---|
| ETA de fila | Nenhuma projeção/estimativa exibida no app atual | M6 declarada `not_computable`; só durações reais (M5/M7) são medidas |
| API v1 / eventos canônicos | Scaffold ausente (issue #116, pendente) | Métricas canônicas marcadas; piloto do app atual roda em `input_mode=legacy` (subconjunto da spec §7) |
| `incident_event`/observações ambientais | Sem implementação | M16 em modo externo no piloto legado; migra quando contrato existir |
| Pagamento/impressão | Epic #6 não implementado; fora do recorte | M13 `not_applicable` |
| Duplicidade multi-tablet | Limitação conhecida do legado | Recorte impõe 1 tablet/atrativo; M12 audita violações |
| Observações do teste 2026-03-25 | BACKLOG `TODO` nunca preenchido | §5 — instrumento de evidência obrigatório por etapa |
| DEPENDS_ON divergente (§14 × §15 da decomposição) | 11.3/#99 já concluída | Divergência sanada; registrada na #113 |

## 7. Fora de escopo

- Execução de campo, go/no-go real, produção limitada, expansão — `#manual`.
- Spec do dataset sintético (#114), checklists de validação (#115),
  scaffold da API v1 (#116) — tarefas próprias da fila.
- Hardware, credenciais, autorização de atrativo, contratação de monitores.
- Qualquer coleta de dados pessoais — instrumentos de feedback seguem
  minimização de [`../security/RETENTION_POLICY.md`](../security/RETENTION_POLICY.md);
  `origin_city` é o dado primário de pesquisa já contratado.
- Decisões D1–D4 institucionais e `media_snapshot` (#10 `BLOCKED`).

## 8. Plano de validação

1. Revisão documental: links locais resolvidos; zero artefato executável
   novo — mudança exclusivamente documental em `docs/operations/PILOT_PLAN.md`.
2. Cobertura do aceite da #113: §4 mapeia **toda** métrica do epic a uma
   fonte declarada (evento, `metric_key`, sonda ou insumo externo
   identificado); §3 fixa go/no-go **humano** explícito por etapa; §2 e o
   cabeçalho marcam o recorte como **sujeito à aprovação do mantenedor**.
3. Consistência cruzada: `metric_key` citadas existem em
   `data-quality.md` §3; eventos citados existem na taxonomia §2; janelas
   civis seguem TIMEZONE_POLICY; nada altera código, schema ou ambiente.

## PILOTO-5 — checklist de entrada do dado real (aprovado em 2026-12-19)

Sem item, sem dado real:

- [ ] Contrato/termo do piloto assinado: preço (mensalidade de R$ 600/mês por atrativo;
      aluguel opcional de tablet da TrioVia a R$ 250/mês por unidade, se contratado),
      prazo, saída explícita, papéis LGPD por finalidade, canal de direitos
      e procedimento de incidente.
- [ ] Decisões LGPD-2/4/6/7 registradas e matriz de responsabilidades anexa.
- [ ] Backup + restore testado no ambiente do piloto e rollback ensaiado.
- [ ] Responsável operacional nomeado dos dois lados; canal de suporte e
      horário `[PREENCHER]`.
- [ ] Fallback manual impresso no balcão.
- [ ] Seller real/split/NF decididos antes de qualquer cobrança; split segue
      desligado até decisão expressa.

## 7. Onboarding genérico de atrativo — decisão Rafael 2026-12-20 (#15)

Decisão: deixar o caminho pronto para **qualquer atrativo** ser o primeiro
interlocutor real; a entrada de um atrativo específico deve ser apenas uma
**questão cadastral**, sem redesenho por local. Mensalidade de
**R$ 600/mês por atrativo** (definida por Rafael em 2026-12-20);
implantação opcional de R$ 3.000; tablet e impressora por conta do
atrativo, com alternativa de **aluguel de tablet da TrioVia a
R$ 250/mês por unidade**, conforme §2.

Checklist cadastral de entrada (na ordem; cada item com responsável e
evidência antes do dado real):

- [ ] **Cadastro do place**: nome, município, tipo de atrativo, capacidade,
      ciclo de banho quando fervedouro (faixa 10–120, fallback 20 — ADR
      0004), horários, foto principal/galeria, status inicial `pending`
      até aprovação do gestor.
- [ ] **Conta do posto/operador**: usuário do atrativo criado e vinculado
      ao `place_id`; papéis (operador/gerente) definidos; senha entregue
      fora de canal público e trocada no primeiro acesso.
- [ ] **Chave de ativação trial**: gerar 1 chave por atrativo (plano
      `demo`/trial, expiração e teto de aparelhos definidos), entregar ao
      atrativo para ativar pelo app da Play sem MDM manual; servidor guarda
      só o hash (ver `ATIVACAO_CHAVE_TRIAL.md`). Conversão para piloto pago
      é ato comercial separado — a chave não cobra.
- [ ] **Caminho de cobrança escolhido no cadastro**: seller Mercado Pago
      próprio conectado via OAuth **ou** checkout acumulado TrioVia para
      atrativo sem conta MP, com prazo de transferência escolhido
      (7/15/30 dias) — taxas e ressalvas em
      `docs/payments/PLANO-PAGAMENTOS-SPLIT.md` §7. Split segue desligado
      até decisão expressa de go-live.
- [ ] **Hardware**: tablet e impressora por conta do atrativo, conferidos
      contra a especificação mínima da TrioVia, **ou** tablet alugado da
      TrioVia a R$ 250/mês por unidade registrado no contrato;
      conectividade do local registrada (online/offline esperado).
- [ ] **Shadow ≥14 dias operáveis** com fallback manual declarado, antes
      de virar canal primário (§3, E3–E4); limiares M1–M17 no contrato.
- [ ] **Saída explícita**: prazo ou aviso de `[PREENCHER]` dias, dados
      exportados/entregues, acessos e chave revogados, sem renovação
      automática silenciosa; sem piloto gratuito/eterno.
- [ ] Checklist PILOTO-5 (dado real) cumprido e go/no-go humano registrado
      antes de qualquer dado real, produção ou cobrança.

Nada nesta seção autoriza, sozinho, coleta em campo, produção, cobrança ou
uso de dados reais: continua exigindo atrativo real, contrato/termo assinado
e os gates do §3.
