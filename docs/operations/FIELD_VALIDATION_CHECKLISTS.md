# Checklists de validação de campo por etapa do piloto

- **Status:** `PROPOSED` — recorte do epic
  [#15](https://github.com/rafaloct/jalapao-monitor-v2/issues/15) (tarefa 15.3
  da [decomposição](../proposals/EPIC_DECOMPOSITION.md)). Aguarda revisão na
  [#115](https://github.com/rafaloct/jalapao-monitor-v2/issues/115).
- **Tarefa:** [issue #115](https://github.com/rafaloct/jalapao-monitor-v2/issues/115),
  executada no ciclo de auto-desenvolvimento sobre `develop`.
- **Escopo:** os checklists **executáveis** de validação — um por etapa do
  plano de piloto (E0–E4 de [PILOT_PLAN.md](PILOT_PLAN.md) §3) — cobrindo as
  frentes **fila/ETA/TV/impressão/QR**, **conectividade**, **privacidade de
  câmera** e **gestão/sustentabilidade**. Cada item declara a **evidência
  exigida**. Inclui o instrumento mínimo de feedback (Anexo A) que o plano
  delega a esta tarefa (M15, entrada de E4).
- **Depende de:** etapas, gates e métricas de
  [PILOT_PLAN.md](PILOT_PLAN.md) (#113), dataset sintético
  [`../contracts/synthetic-dataset.md`](../contracts/synthetic-dataset.md)
  (#114), métricas [`../contracts/data-quality.md`](../contracts/data-quality.md)
  (#99), contratos [`../contracts/queue-visit.md`](../contracts/queue-visit.md)
  (#98), [`../contracts/receipt.md`](../contracts/receipt.md) (#85),
  [`../contracts/payment-print-events.md`](../contracts/payment-print-events.md)
  (#86), [`../contracts/public-place-content.md`](../contracts/public-place-content.md)
  (#90), [`../contracts/environmental-indicators.md`](../contracts/environmental-indicators.md)
  (#94) e [`../contracts/device-heartbeat.md`](../contracts/device-heartbeat.md)
  (#109), políticas [ENVIRONMENTS.md](ENVIRONMENTS.md),
  [DEVICE_INVENTORY.md](DEVICE_INVENTORY.md) (#108),
  [OBSERVABILITY_PLAN.md](OBSERVABILITY_PLAN.md) (#111),
  [FLEET_UPDATE_POLICY.md](FLEET_UPDATE_POLICY.md) (#112),
  [DOKPLOY_RUNBOOK.md](DOKPLOY_RUNBOOK.md),
  [`../security/RETENTION_POLICY.md`](../security/RETENTION_POLICY.md) (#107)
  e [`../TIMEZONE_POLICY.md`](../TIMEZONE_POLICY.md).
- **Fora de escopo:** execução de campo, go/no-go real, hardware, credenciais,
  autorização de atrativo, dados reais, coleta de PII e qualquer implementação
  — permanecem `#manual` ou em tarefas próprias. Este documento **descreve** o
  instrumento; não o executa.

## 1. Como usar

1. **Executor é humano.** Monitor, coordenador ou delegado nomeado pelo
   mantenedor executa os itens e preenche o checklist; nenhum item deste
   documento é executado por agente nem autoriza transição de etapa — go/no-go
   é sempre humano (PILOT_PLAN §3).
2. **Marcação por item:** `PASS`, `FAIL`, `N/A` (com justificativa) ou
   `BLOCKED` (com motivo). Item marcado *(condicional)* só executa quando a
   pré-condição declarada existir; sem ela registra-se
   `N/A — feature inexistente` e o item **não** conta contra a etapa.
3. **Evidência é obrigatória e arquivada.** Cada item declara sua evidência;
   tudo vai para `docs/evidence/<etapa>-<data>/` (PILOT_PLAN §5). Evidência
   nunca contém segredos, PINs, tokens, dados pessoais ou imagens com
   pessoas (AGENTS.md; RETENTION_POLICY §4-M1).
4. **Identificadores:** `<ETAPA>-<FRENTE><nn>` — frentes: `INF` plataforma/
   backend, `FLA` fila/visita/contagem, `ETA` estimativa de espera, `TV`
   display público, `IMP` impressão/recibo, `QR` voucher/QR, `NET`
   conectividade de campo, `CAM` privacidade de câmera/mídia, `GES`
   gestão/sustentabilidade, `EVI` instrumento de evidência.
5. **Tempo civil BRT.** Datas/janelas civis em `America/Sao_Paulo`
   (TIMEZONE_POLICY); armazenamento UTC.

## 2. Cobertura — frente × etapa

O recorte aprovável do piloto (PILOT_PLAN §2) exclui pagamento/impressão,
voucher/QR, mídia e IA: as frentes correspondentes existem aqui como itens
**condicionais** — prontos para quando a feature existir — ou declarações
`n/a` honestas, nunca silenciosas.

| Frente | E0 staging | E1 sintético | E2 mesa | E3 shadow | E4 piloto |
|---|---|---|---|---|---|
| INF plataforma | executável | executável | executável | executável | executável |
| FLA fila/visita | n/a (sem coleta) | sintético | bancada | campo real | operação plena |
| ETA exibida | n/a — feature inexistente (M6 `not_computable`) | idem | idem | idem | idem |
| TV display | condicional (epic #7) | condicional | condicional | condicional | condicional |
| IMP impressão | condicional (epic #6) | condicional | condicional | condicional | condicional |
| QR voucher | condicional (`voucher_event` = GAP) | condicional | condicional | condicional | condicional |
| NET conectividade campo | n/a | cenários preparados | executável | caracterizada | monitorada |
| CAM câmera/mídia | n/a | n/a | verificação de ausência | idem + registro | idem |
| GES gestão/sustent. | conta sintética | n/a | insumos de bancada | executável | executável + feedback |
| EVI evidência | executável | executável | executável | executável | executável |

## 3. E0 — Staging: o ambiente prova a si mesmo

- [ ] **E0-INF-01** — Executar `tooling/ci/smoke_staging.sh` contra os 4
  endpoints públicos (PB staging/prod `/api/health`, Hub staging/prod `GET /`).
  **Evidência:** saída completa do script com PASS/FAIL por endpoint, exit
  code e timestamp, arquivada em `docs/evidence/e0-<data>/`.
- [ ] **E0-INF-02** — Verificar TLS dos 4 domínios (handshake válido, cert
  com expiração > 14 dias — OBSERVABILITY_PLAN §2).
  **Evidência:** saída de `openssl s_client`/sonda ou captura de verificação
  por domínio.
- [ ] **E0-INF-03** — Confirmar restore drill válido: evidência #110
  (9 PASS/0 FAIL) reutilizável, ou reexecutar `tooling/ci/restore_check.sh`
  se o ambiente mudou desde então.
  **Evidência:** referência ao drill ou nova saída PASS/FAIL arquivada.
- [ ] **E0-INF-04** — Registrar estado das sondas de observabilidade: opção
  escolhida pelo mantenedor (OBSERVABILITY_PLAN §3) e o que está ativo
  (smoke agendado, monitor externo, nenhum — declarado).
  **Evidência:** nota no relatório da etapa citando a opção e o item F1
  correspondente ou a pendência `#manual`.
- [ ] **E0-INF-05** — Confirmar places de referência disponíveis em staging
  (5 migrados do baseline ou atlas sintético).
  **Evidência:** contagem por collection (`places`, `visits`,
  `place_visits`) via query ou print do painel PocketBase.
- [ ] **E0-GES-01** — Confirmar conta gestor sintética provisionada e
  credenciais fora do repositório (env do compose, `.env.local` ou gestor de
  segredos — nunca commitadas).
  **Evidência:** nota declarando a conta existe e onde o segredo vive —
  **sem** o valor do segredo.
- [ ] **E0-EVI-01** — Diretório `docs/evidence/e0-<data>/` criado e este
  checklist copiado para marcação.
  **Evidência:** o próprio checklist preenchido arquivado.
- [ ] **E0-FLA-01** *(n/a declarado)* — Registrar que nenhuma coleta de
  fluxo ocorre nesta etapa: frentes FLA/ETA/TV/IMP/QR/NET/CAM marcadas `N/A`.
  **Evidência:** linha no relatório da etapa.

## 4. E1 — Sintético: o dataset exercita o sistema

- [ ] **E1-SYN-01** — Carregar/gerar o dataset sintético conforme
  `synthetic-dataset.md`: cobertura de todos os fluxos do recorte (fila
  fervedouro `fila→agua→concluido` + contador `arrival→entry→exit`) e fatias
  das famílias de eventos aplicáveis.
  **Evidência:** manifesto do pacote com `coverage` e `dataset_hash`
  registrados.
- [ ] **E1-SYN-02** — Verificar higiene anti-PII: todo identificador com
  marca `sint`/`synth`, `dataset_state: "synthetic"`, destino exclusivamente
  staging descartável — nenhum registro derivado de pessoa ou operação real.
  **Evidência:** inspeção amostral do pacote + declaração no relatório.
- [ ] **E1-SYN-03** — Verificar plausibilidade do modelo de demanda: volumes
  e padrões dia/hora coerentes com `America/Sao_Paulo` e o `scenario.json`
  versionado.
  **Evidência:** amostra de distribuição por hora civil × dia confrontada ao
  cenário declarado.
- [ ] **E1-FLA-01** — Conferir a projeção `legacy-pocketbase`: registros
  materializados em `visits`/`place_visits` do staging cobrem os dois fluxos
  do recorte.
  **Evidência:** contagens por collection e amostra de registros com
  identificadores `sint`.
- [ ] **E1-QUA-01** — Produzir `data_quality_report` — ou avaliação
  equivalente em `input_mode=legacy` — **sem nenhuma métrica absoluta em
  `fail`** (`integ.*`, `comp.envelope_*` quando aplicável).
  **Evidência:** JSON do relatório arquivado com `input_mode` declarado e
  `summary` citado no checklist.
- [ ] **E1-SYN-04** — Executar variantes de defeito declaradas na spec e
  comparar os `expected_findings` com o encontrado.
  **Evidência:** tabela variante × finding esperado × finding observado.
- [ ] **E1-NET-01** — Preparar cenários de conectividade para E2: online,
  offline prolongado e reconexão descritos com passos e expectativa.
  **Evidência:** roteiro de cenários anexado à evidência da etapa.
- [ ] **E1-EVI-01** — Checklist executado + insumos (manifesto, relatório,
  roteiro) arquivados em `docs/evidence/e1-<data>/`.
  **Evidência:** checklist preenchido.

## 5. E2 — Mesa: hardware real em bancada

- [ ] **E2-INF-01** — Instalar APK flavor `staging` nos tablets do
  [inventário](DEVICE_INVENTORY.md); registrar `app_version`/`os_version` no
  registro ou na evidência.
  **Evidência:** `device_id` × versão × data da instalação.
- [ ] **E2-FLA-01** — Executar o ciclo completo do fervedouro
  `fila → agua → concluido` com grupo sintético.
  **Evidência:** screenshots das telas + registro resultante em `visits` do
  staging (transições de `status` visíveis).
- [ ] **E2-FLA-02** — Executar movimentação parcial (`moveToWater`/
  `releasePartially`) — split do grupo.
  **Evidência:** linhas divididas compartilhando `group_id` no servidor,
  com `pax_qty` coerente.
- [ ] **E2-FLA-03** — Executar remoção da fila (`removeFromQueue`) e
  registrar o comportamento observado — divergência D1 documentada: apaga o
  registro local e pode deixar linha `fila` órfã já sincronizada.
  **Evidência:** estado do servidor após a remoção (órfã ou não), citando
  `queue-visit.md` §7-D1.
- [ ] **E2-FLA-04** — Executar o fluxo contador com e sem área de espera:
  `arrival → entry → exit` e entrada direta.
  **Evidência:** `place_visits` com `arrival_time`/`entry_time`/`exit_time`
  preenchidos conforme o caso.
- [ ] **E2-FLA-05** — Verificar captura de `origin_city` nas chegadas.
  **Evidência:** taxa de preenchimento da sessão de teste (insumo de
  `comp.origin_city`).
- [ ] **E2-ETA-01** *(n/a declarado)* — Registrar que nenhuma ETA é exibida
  no app atual (M6 `not_computable`); apenas durações reais
  (`agua − fila`, `exit − entry`) são medidas.
  **Evidência:** linha no relatório + amostra de durações computadas.
- [ ] **E2-TV-01** *(condicional — só quando o feed público/`tv_display`
  existir; hoje epic #7 não implementado)* — Verificar que o display público
  exibe apenas classe `publico` com `meta` de proveniência por bloco
  (`public-place-content.md` §1/§7).
  **Evidência:** captura do feed + inspeção dos campos exibidos.
- [ ] **E2-IMP-01** *(condicional — só quando `print_event`/`PrinterAdapter`
  existirem; hoje epic #6 não implementado, spec em #87)* — Imprimir um
  documento de teste e conferir a legenda obrigatória "DOCUMENTO OPERACIONAL
  — SEM VALOR FISCAL" e `ticket_label` gerado (sem nome de turista —
  `receipt.md` §1–§2).
  **Evidência:** foto digitalizada do cupom de teste (sem PII) + job na
  série `print.*`.
- [ ] **E2-QR-01** *(condicional — só quando `voucher_event` existir; hoje
  GAP da taxonomia, consulta em #92)* — Ler um voucher/QR de teste e
  conferir escopo `self` (só o próprio status).
  **Evidência:** captura da consulta pública + referência do voucher.
- [ ] **E2-NET-01** — Cenário online: sync automático observado dentro do
  intervalo nominal (~30 s, `sync_service.dart`).
  **Evidência:** log de sync com timestamps de registro local × servidor.
- [ ] **E2-NET-02** — Cenário offline prolongado (≥ 30 min sem rede):
  coleta continua localmente e **nenhum registro é perdido**.
  **Evidência:** contagem local × servidor após reconexão — divergência = 0.
- [ ] **E2-NET-03** — Cenário reconexão: sync retoma sem intervenção do
  operador e sem duplicatas.
  **Evidência:** comparação de contagens + ausência de pares suspeitos
  (`uniq.legado_sobreposicao` = 0 na sessão).
- [ ] **E2-NET-04** — Cenário indisponibilidade de backend (bloqueio de rede
  no tablet para o PB): app degrada sem erro ao operador nem perda.
  **Evidência:** log/comportamento observado + estado da fila local após
  normalização.
- [ ] **E2-NET-05** — Verificar a regra 1 tablet/atrativo: nenhum segundo
  tablet aponta para o mesmo `place_id` em bancada.
  **Evidência:** declaração + inventário de dispositivos usados.
- [ ] **E2-CAM-01** — Verificação de ausência: nenhum fluxo do app captura
  imagem; permissões de câmera do APK revisadas. Mídia permanece `BLOCKED`
  até `MEDIA_PRIVACY_PROTOCOL.md` (#95) + decisão D3.
  **Evidência:** revisão do manifesto/código ou captura das permissões do
  app instalado.
- [ ] **E2-GES-01** — Login gestor com a conta sintética e abertura da
  sessão/atrativo no Hub staging.
  **Evidência:** screenshot do Hub exibindo os dados sintéticos da sessão.
- [ ] **E2-GES-02** — Verificar exibição BRT no Hub: registro criado perto
  da virada do dia civil aparece no `place_day` correto
  (meia-noite BRT = 03:00 UTC).
  **Evidência:** timestamp UTC do registro × data exibida no Hub.
- [ ] **E2-GES-03** — Medir tempo de operação por fluxo (insumo da métrica
  de esforço M17 — baseline E2).
  **Evidência:** tabela fluxo × tempo medido × operador.
- [ ] **E2-EVI-01** — Checklist + evidências arquivados; métricas
  computáveis sem `fail` absoluto.
  **Evidência:** checklist preenchido + relatório de qualidade ou nota de
  avaliação.

## 6. E3 — Shadow: um atrativo, em paralelo ao método atual

- [ ] **E3-GES-01** — Autorização do atrativo/gestão registrada antes da
  primeira sessão.
  **Evidência:** referência ao documento/declaração de autorização (sem
  publicar dados pessoais).
- [ ] **E3-INF-01** — Ambiente de destino declarado pelo mantenedor
  (produção ou staging dedicado — PILOT_PLAN §2/§3).
  **Evidência:** registro da decisão no relatório da etapa.
- [ ] **E3-FLA-01** — Sessão diária aberta e encerrada pelo monitor em todos
  os dias operáveis — insumo de `comp.session_fechada` (alvo ≥ 95%).
  **Evidência:** relatório do período por dia civil BRT.
- [ ] **E3-FLA-02** — Contagem paralela de referência (método atual do
  monitor) executada nos mesmos dias/turnos do app — insumo externo
  declarado (M11).
  **Evidência:** planilha/log de referência identificável e reproduzível.
- [ ] **E3-FLA-03** — Divergência de contagem app × referência ≤ 5% por
  `place_day` (M11).
  **Evidência:** tabela dia × app × referência × divergência %.
- [ ] **E3-FLA-04** — `comp.cobertura_dia` ≥ 80% contra `operating_calendar`
  declarado (insumo externo).
  **Evidência:** calendário declarado + relatório de cobertura.
- [ ] **E3-FLA-05** — `uniq.legado_sobreposicao` = 0: nenhum par de
  registros suspeito de sobreposição multi-tablet.
  **Evidência:** relatório de unicidade + configuração de frota (1
  tablet/atrativo).
- [ ] **E3-FLA-06** — Nenhum incidente de perda de dados na janela
  ≥ 14 dias operáveis.
  **Evidência:** log de incidentes da etapa (zero ou itens registrados com
  resolução).
- [ ] **E3-EVI-01** — Janela ≥ 14 dias operáveis cumprida.
  **Evidência:** calendário operado × declarado, com datas BRT.
- [ ] **E3-NET-01** — Conectividade real do atrativo caracterizada:
  `coverage_class` do site declarada e padrão observado registrado
  (`net_diag` ou log de campo).
  **Evidência:** relatório de conectividade (classe declarada × observado,
  janelas sem sinal).
- [ ] **E3-NET-02** *(condicional — só se heartbeat implementado;
  spec `device-heartbeat.md`)* — `reachability` monitorado; nenhum `offline`
  sem explicação de `coverage_class`. Caso contrário, insumo externo: log de
  campo de disponibilidade.
  **Evidência:** projeção/`fleet_alert` da janela, ou log de campo.
- [ ] **E3-NET-03** — Falhas de sync/API dentro do limiar: `prov.taxa_rejeicao`
  ≤ 2% warn (canônico) ou log de sync sem falhas persistentes (legado — M8).
  **Evidência:** relatório ou extrato do log de sync da janela.
- [ ] **E3-ETA-01** *(n/a declarado)* — Sem ETA exibida; tempos reais de
  espera (`called − arrived`, `entered − arrived`) medidos e tabulados
  (insumo de M5, calibração do p95).
  **Evidência:** distribuição de espera real por dia.
- [ ] **E3-TV-01 / E3-IMP-01 / E3-QR-01** *(condicionais — mesmas
  pré-condições e evidências de E2-TV/IMP/QR, executadas em campo real)*
  **Evidência:** idem E2, arquivada sob `e3-<data>/`.
- [ ] **E3-CAM-01** — Verificação de ausência estendida ao atrativo: nenhuma
  câmera do projeto em operação; câmeras de terceiros no local, se houver,
  registradas como **fora do sistema**.
  **Evidência:** nota de verificação + item de inventário quando aplicável.
- [ ] **E3-GES-02** — `operational_limit` vigente (se existir) tem fonte
  humana declarada (`source_kind` + decisão); nenhum valor é lido como
  capacidade ambiental (salvaguarda `environmental-indicators.md` §1/§10).
  **Evidência:** registro da fonte do limite ou declaração de ausência.
- [ ] **E3-GES-03** — Minimização de PII em operação: `group_name`/campos
  livres sem nomes de turistas além do estritamente operacional; auditoria
  amostral (`min.texto_livre_pii` quando o detector existir).
  **Evidência:** amostra auditada + resultado do detector ou nota manual.
- [ ] **E3-GES-04** — Ocorrências ambientais/operacionais registradas como
  insumo externo (log do monitor) — `incident_event` ainda não implementado
  (#119).
  **Evidência:** log de ocorrências do período.
- [ ] **E3-EVI-02** — Registro go/no-go do gate principal: quem decidiu,
  quando, sobre qual evidência.
  **Evidência:** ata/registro da decisão arquivado com o checklist.

## 7. E4 — Piloto: operador real, canal primário no recorte

- [ ] **E4-GES-01** — Treinamento mínimo dos monitores executado.
  **Evidência:** registro de treinamento (quem, quando, conteúdo).
- [ ] **E4-GES-02** — Método manual mantido como fallback declarado durante
  toda a janela.
  **Evidência:** procedimento de fallback referenciado no turno/relatório.
- [ ] **E4-GES-03** — Responsável operacional definido.
  **Evidência:** nomeação registrada no relatório da etapa.
- [ ] **E4-FLA-01** — Métricas do PILOT_PLAN §4 dentro dos limiares na
  janela do piloto (M1–M5, M7–M12, M14, M16–M17 conforme aplicabilidade e
  `input_mode`).
  **Evidência:** relatório `place_period`/`territory_period` com status por
  `metric_key`.
- [ ] **E4-FLA-02** — Relatório de qualidade por `place_day`/`place_period`
  produzido e arquivado.
  **Evidência:** `data_quality_report` ou avaliação equivalente com
  `input_mode` declarado.
- [ ] **E4-GES-04** — Questionário de feedback aplicado a operadores e
  turistas conforme Anexo A (M15).
  **Evidência:** instrumento na versão usada + respostas **agregadas** (sem
  identificação) + `n` por audiência.
- [ ] **E4-GES-05** — Esforço operacional reavaliado contra o baseline de
  E2 — não regredir > 50% (M17).
  **Evidência:** tabela E2 × E4 por fluxo.
- [ ] **E4-GES-06** — Incidências ambientais no período (M16): registro de
  ocorrências do monitor (insumo externo) ou `comp.cadencia_indicador`
  ≥ 80% quando indicadores `active` existirem.
  **Evidência:** log de ocorrências ou relatório de cadência.
- [ ] **E4-INF-01** — Disponibilidade de plataforma ≥ 99% na janela (M9):
  sondas externas ou registro do monitoramento vigente.
  **Evidência:** relatório de uptime das sondas ou nota de insumo externo.
- [ ] **E4-INF-02** — Revalidação do gate final do epic: rollback
  comprovado, backup restaurável, observabilidade ativa, runbook e
  responsável — contra DOKPLOY_RUNBOOK, drill #110, OBSERVABILITY_PLAN e
  FLEET_UPDATE_POLICY.
  **Evidência:** reexecução recente ou referência datada a cada insumo.
- [ ] **E4-TV-01 / E4-IMP-01 / E4-QR-01** *(condicionais — periféricos só
  entram com as features dos epics #6/#7; pré-condições e evidências de
  E2-TV/IMP/QR, acrescidas de:)* fila/posição exibida na TV corresponde ao
  estado operacional; cupom impresso confere com a transação; voucher
  consultado reflete o próprio status.
  **Evidência:** captura do display/cupom/consulta + registro operacional
  correspondente.
- [ ] **E4-CAM-01** — Verificação de ausência mantida; se qualquer mídia
  passar a existir, sinalização/consentimento conforme protocolo aprovado —
  `BLOCKED` até #95 + D3.
  **Evidência:** nota de verificação da janela.
- [ ] **E4-EVI-01** — Registro do go/no-go final (cumulativo do epic #15):
  quem decidiu, quando, sobre qual evidência.
  **Evidência:** ata/registro arquivado com este checklist.

## 8. Anexo A — instrumento mínimo de feedback (M15)

Questionário de feedback declarado pelo PILOT_PLAN como insumo externo de
M15 ("utilidade p/ agência/turista") e pré-condição de E4. Aplicação real é
ação humana; este anexo fixa forma e minimização.

**Audiências:** (a) operadores/monitores; (b) turistas em amostra;
(c) gestor do atrativo.

**Regras de minimização (RETENTION_POLICY §4):**

1. Anônimo por padrão — sem nome, contato, CPF ou qualquer campo livre
   identificável; campo livre é `pii`-adjacente até revisão (M3).
2. `origin_city` já é coletada no fluxo operacional — não repetir no
   questionário.
3. Identificação opcional apenas por papel (`operador`, `turista`,
   `gestor`) e atrativo — nunca pessoa.
4. Evidência arquivada = **agregados** (contagens/faixas) + versão do
   instrumento + `n` por audiência; respostas individuais não viram
   artefato público.
5. Se a instância institucional exigir termo/consentimento para pesquisa com
   turistas, a aplicação fica `BLOCKED` até a decisão — registrar como
   pendência `#manual`, não improvisar.

**Conteúdo mínimo por audiência:**

| Audiência | Blocos do instrumento |
|---|---|
| Operador | tempo de operação percebido vs. método anterior; falhas de sync/app observadas; clareza das telas; uso do fallback; dificuldades de treinamento |
| Turista | clareza da informação de espera/lotação; utilidade percebida; canal preferido (painel, papel, QR — quando existirem); incidentes percebidos |
| Gestor | utilidade do painel/Hub; divergências observadas vs. contagem própria; esforço da equipe; intenção de continuidade |

**Forma:** papel ou formulário digital; escala fechada + campo livre curto
opcional; versão do instrumento declarada na evidência.

## 9. Divergências e gaps registrados

| Item | Situação | Tratamento neste documento |
|---|---|---|
| ETA de fila | Nenhuma projeção existe no app atual (PILOT_PLAN §6) | Itens `*-ETA-*` declarados `n/a`; só durações reais medidas |
| Impressão/recibo | Epic #6 não implementado; specs em revisão (#85–#89) | Itens `*-IMP-*` condicionais, já com a regra do contrato quando existir |
| Voucher/QR | `voucher_event` é `GAP` da taxonomia; consulta pública em #92 | Itens `*-QR-*` condicionais |
| TV/display público | Feed público e `tv_display` sem implementação (epic #7) | Itens `*-TV-*` condicionais |
| Câmera/mídia | `media_snapshot` `BLOCKED` até protocolo (#95) + D3 | Checklist limita-se à **verificação de ausência** — nunca à ativação |
| `incident_event`, práticas de sustentabilidade, indicadores do empreendimento | Contratos pendentes (#119, #93, #117) | Frente GES opera como insumo externo declarado no piloto atual |
| `operating_calendar`, `site_profile` | Insumos externos referenciados, não implementados | Checklists exigem a **declaração humana** do insumo |
| Execução de campo e go/no-go | `#manual` — humano | Este documento é o instrumento, não a execução |

## 10. Plano de validação deste documento

1. Mudança exclusivamente documental: diff restrito a
   `docs/operations/FIELD_VALIDATION_CHECKLISTS.md` — zero artefato
   executável, zero alteração funcional.
2. Cobertura do aceite da #115: um checklist por etapa do piloto (E0–E4,
   §§3–7) e **cada item declara a evidência exigida**; frentes do objetivo
   (fila/ETA/TV/impressão/QR, conectividade, privacidade de câmera,
   gestão/sustentabilidade) cobertas na matriz §2.
3. Consistência cruzada: etapas e métricas citadas existem em
   PILOT_PLAN §3–§4; `metric_key` citadas existem em `data-quality.md` §3;
   contratos citados existem no checkout ou estão marcados pendentes com a
   issue correspondente; janelas civis seguem TIMEZONE_POLICY.
4. Links locais resolvidos; nenhum item autoriza transição — go/no-go
   permanece humano.
