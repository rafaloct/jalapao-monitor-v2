# Proposta de decomposição — epics #6–#15 em tarefas `agent:ready`

- **Status:** `PROMOTED` — promovida a issues GitHub pelo loop (tarefa J-1 de
  `FILA-AUTO-DESENVOLVIMENTO.md`, autorizada pelo mantenedor) em 2026-11-18.
  Mapa tarefa→issue no §15. A 1ª onda nasceu `agent:ready`; a 2ª onda nasceu
  `agent:backlog` e a promoção segue as dependências declaradas.
- **Base:** `develop`; issues e milestone consultados em 2026-11-17.
- **Regra respeitada (governança dos epics):** cada tarefa proposta informa
  escopo de arquivos, aceite, verificação, dependências e `HUMAN_GATE`.
  Implementações dependentes de componentes inexistentes ficam listadas como
  **não promovíveis agora**, com o bloqueio explícito.

## 1. Estado real que condiciona a decomposição

Verificado no checkout e nas issues:

| Fato | Consequência para a fila |
|---|---|
| ADR 0001 aprovada (ata na #2): FastAPI + PostgreSQL, API de comandos `/v1/commands`, modelo F1–F7, sem banco local no cliente | Contratos e especificações seguem o padrão de `docs/contracts/monitoring-session.md`; **não existe scaffold da API** — toda tarefa de implementação de API/app nova depende de uma tarefa de scaffold ainda não proposta |
| Matriz de acesso aprovada (ata na #13); `docs/security/ACCESS_MATRIX.md` e `THREAT_MODEL.md` (PROPOSED) | Tarefas de contrato podem referenciar papéis/classes de dados já aprovados |
| Backend em produção continua PocketBase + Hive (baseline preservado) | Contratos vNext não alteram collections atuais; mudanças no PocketBase seguem `docs/operations/POCKETBASE_MIGRATION_AUDIT.md` |
| Epics #4 e #5 foram **fechadas** pelo mantenedor (2026-10-14) sem decomposição registrada | Dependências declaradas "#4/#5" dos epics #6/#7/#8 não têm filhos executáveis: o escopo de operação existe parcialmente no app legado; contratos de voucher/QR **não existem** e são tratados como gap (ver §4 e §6) |
| #23 concluída: contrato `session.open/close/correct` + envelope JSON | O próximo filho natural de #11 é estender o envelope aos demais eventos |
| Loop já entregou: `ENVIRONMENTS.md`, `DOKPLOY_RUNBOOK.md`, `tooling/ci/smoke_staging.sh`, pack Dokploy, catálogo de 80 atrativos | Não repropor esses itens em #14; reusar como base |
| #46 aberta com `human-gate` (credenciais/Cloudflare), #53 e #78 em `agent:review` | Sem decomposição nova; ver §12 |

## 2. Convenções das propostas

- `HUMAN_GATE=NO`: o agente executa ponta a ponta e entrega draft/PR; a
  aprovação do conteúdo acontece na revisão humana do PR/issue (mesmo padrão
  de #18/#19/#23).
- `HUMAN_GATE=YES`: existe decisão humana pendente **antes** do trabalho
  (credencial, hardware, dados reais, decisão institucional/de produto).
- Toda tarefa de contrato novo referencia o envelope aprovado em
  `docs/contracts/schema/command-envelope.schema.json` e segue o formato de
  `docs/contracts/monitoring-session.md` (spec + exemplos sintéticos).
- Verificação de tarefas de documentação: links locais, JSON Schema/YAML
  válidos, exemplos contra o schema do envelope, zero alteração funcional.

## 3. Epic #6 — Recibos, impressora térmica e pagamentos (M2)

Dependências declaradas: #4/#5 (fechadas — operação existe no legado; voucher/QR sem contrato).

| # | Tarefa proposta (`type:task`) | Paths | Aceite | Verificação | Deps | HUMAN_GATE |
|---|---|---|---|---|---|---|
| 6.1 | Contrato de recibo operacional **não-fiscal** — campos (ID, data/hora UTC+BRT, atrativo, grupo/senha, pax, canal, forma de pagamento, QR de conferência), numeração, trilha de reimpressão/cancelamento | `docs/contracts/receipt.md`, `docs/contracts/examples/receipt-*.json` | Spec completa + ≥3 exemplos válidos no envelope; distinção explícita comprovante × documento fiscal | Exemplos validam contra `command-envelope.schema.json`; revisão doc | #23 (padrão) | NO |
| 6.2 | Contrato dos eventos `payment_event` e `print_event` (status, estorno com histórico, `reprint_count`) | `docs/contracts/payment-print-events.md`, exemplos | Comandos e eventos com idempotência/correção modelados | Igual 6.1 | 6.1 | NO |
| 6.3 | Spec da interface `PrinterAdapter` — capacidades LAN/USB/Bluetooth desacopladas do domínio; estados e erros; sem implementação de driver | `docs/contracts/printer-adapter.md` (+ opcional `lib/services/printer/` stub de interface) | Interface cobre impressão de senha/fila sem venda; erros mapeados a UX | Revisão doc; se stub Dart: `flutter analyze` | — | NO |
| 6.4 | Spec de fechamento diário e conciliação — relatório por atrativo/dia, divergências, reabertura auditada | `docs/contracts/daily-close.md` | Fechamento deriva só de eventos confirmados | Revisão doc | 6.1, 6.2 | NO |
| 6.5 | Schema de dados de métodos de pagamento configuráveis (catalogo por empreendimento, sem gateway real) | `docs/contracts/payment-methods-config.md` | Lista extensível, versionada, sem segredos | Revisão doc | — | NO |
| — | Integração fiscal/ERP homologada e pagamento real | — | — | — | decisão contábil + provedor | **YES** (#manual) |

## 4. Epic #7 — Experiência pública do turista: PWA/QR (M3)

Dependências: contratos #4/#5 (parcial — ver gap de voucher), permissões #13 (aprovadas).

| # | Tarefa proposta | Paths | Aceite | Verificação | Deps | HUMAN_GATE |
|---|---|---|---|---|---|---|
| 7.1 | Contrato de **conteúdo público do atrativo** — campos públicos (status, intensidade agregada, horário, regras, acessibilidade, avisos), proveniência, nível de verificação, cadência de atualização | `docs/contracts/public-place-content.md` | Todo campo classificado na matriz (`publico`/`operacional`); proibido PII; proibido chamar limite operacional de capacidade ambiental | Conferência campo a campo vs `ACCESS_MATRIX.md` §2 | #13 | NO |
| 7.2 | Spec de arquitetura de informação do PWA — páginas, estados (aberto/pausado/lotado/encerrado), entrada por QR/link, acessibilidade (WCAG mínimo), offline/leitura em conectividade ruim | `docs/proposals/PWA_IA.md` | IA completa sem depender de framework; requisitos de a11y mensuráveis | Revisão doc | 7.1 | NO |
| 7.3 | Contrato de **consulta pública de voucher/token** — escopo `turista`: leitura do próprio status/posição sem PII, token rotativo, anti-enumeration | `docs/contracts/public-voucher-query.md` | Regras de expiração/replay; resposta mínima | Revisão doc; threat-model citado | gap: contrato de voucher inexistente (era #5) — a própria tarefa propõe o mínimo necessário | NO |
| — | Implementação do PWA, recomendações de locais | — | — | — | API v1 scaffold; #9/#12 para recomendação | bloqueado / #manual |

## 5. Epic #8 — Gestão do empreendimento (M3)

Dependências: eventos #11, operação #4/#6.

| # | Tarefa proposta | Paths | Aceite | Verificação | Deps | HUMAN_GATE |
|---|---|---|---|---|---|---|
| 8.1 | Catálogo de **indicadores do empreendimento** — definição, fórmula, fonte de evento, granularidade para: movimento do dia, receita/canal, no-show, origem, permanência, picos, equipe/turnos | `docs/contracts/enterprise-indicators.md` | Cada indicador mapeado a eventos canônicos existentes ou gap declarado | Cobertura: nenhum indicador sem fonte declarada | #11 taxonomia (11.1) | NO |
| 8.2 | Spec de **registro de práticas de sustentabilidade** — prática declarada/documentada/verificada, fonte, validade, evidência; regra anti-score-opaco | `docs/contracts/sustainability-practices.md` | Nenhuma métrica composta sem insumos auditáveis | Revisão doc | — | NO |
| 8.3 | Spec de **ocorrências e manutenção** — tipos, ciclo preventiva/corretiva, fornecedores locais | `docs/contracts/maintenance-events.md` | Eventos canônicos derivados | Revisão doc | 11.1 | NO |
| — | Fechamento de caixa unificado, exportação/ERP, dashboards | — | — | — | 6.4, 8.1; API + decisão de ERP | bloqueado / YES para ERP |

## 6. Epic #9 — Responsabilidade ambiental e governança (M4)

Dependências: contratos #11, governança #13 (matriz aprovada).

| # | Tarefa proposta | Paths | Aceite | Verificação | Deps | HUMAN_GATE |
|---|---|---|---|---|---|---|
| 9.1 | Contrato de **limite operacional e indicadores ambientais** — fonte, unidade, validade, responsável, instrumento; separação explícita limite operacional × capacidade ambiental | `docs/contracts/environmental-indicators.md` | Nenhum campo permite leitura automática como capacidade de carga | Revisão doc + checklist da salvaguarda | #13 | NO |
| 9.2 | Contrato de `incident_event` e `decision_log` — quem informa/verifica/decide/visualiza, justificativa e data | `docs/contracts/incident-decision-events.md`, exemplos | Rastreabilidade completa ator→decisão | Exemplos no envelope | 11.1 | NO |
| 9.3 | Spec do **workflow de fechamento temporário/recuperação** — máquina de estados, papéis, visibilidade pública configurável, interesse do local em visitação | `docs/contracts/closure-workflow.md` | Transições com papel autorizado e decisão registrada | Revisão doc | 9.1, 9.2 | NO |
| — | Validação comunitária/territorial; instrumentos ambientais reais (água/resíduos/erosão) | — | — | — | trabalho de campo | **YES** (#manual) |

## 7. Epic #10 — Imagem ao vivo + snapshot/hora (M4)

Dependências: #13/#14 e protocolo de privacidade/pesquisa (D-consent pendente na #13).

| # | Tarefa proposta | Paths | Aceite | Verificação | Deps | HUMAN_GATE |
|---|---|---|---|---|---|---|
| 10.1 | **Protocolo de privacidade de mídia** (draft) — enquadramento, privacy masks, resolução, retenção, acesso por papel, sinalização, proibição de biometria; submete às decisões institucionais D1–D4 | `docs/security/MEDIA_PRIVACY_PROTOCOL.md` | Cobre stream sem histórico × snapshot científico separadamente | Revisão doc; exige aprovação do mantenedor antes de qualquer uso real | #13 | NO para redigir (aplicação = gate humano) |
| 10.2 | Avaliação de arquitetura de mídia (ADR) — câmera/IP→gateway→WebRTC/LL-HLS; scheduler de snapshot; opções self-host × serviço; custo de banda do Jalapão | `docs/adr/0005-media-pipeline.md` | ≥2 alternativas com custos/riscos | Revisão doc | 10.1 draft | NO |
| 10.3 | Contrato `media_snapshot` — metadata (atrativo, timestamp, câmera, protocolo/versão), persistência separada, acesso `pesquisa` | `docs/contracts/media-snapshot.md` | Snapshot nunca no mesmo store do stream | Revisão doc | 10.1, 11.1 | NO |
| — | Ativação de câmera real, stream ou armazenamento de imagens reais | — | — | — | protocolo aprovado + hardware + campo | **YES** (#manual) |

## 8. Epic #11 — Plataforma de dados e pesquisa (M4; filhos desde M1)

Dependências: ADR + matriz aprovadas; #23 concluída. É o epic **mais destravável**.

| # | Tarefa proposta | Paths | Aceite | Verificação | Deps | HUMAN_GATE |
|---|---|---|---|---|---|---|
| 11.1 | **Taxonomia canônica de eventos** — registro dos tipos (`queue_event`, `arrival/entry/exit`, `voucher_event`, `payment_event`, `print_event`, `incident_event`, `environmental_observation`, `agency_arrival`, `media_snapshot`, `decision_log`): dono (epic), status, payload mínimo | `docs/contracts/events/README.md` | Todo evento com epic dono + campos comuns (actor/device/source, idempotency, schema_version) | Conferência cruzada com epics #6–#10 | #23 | NO |
| 11.2 | Contratos `queue.enter/leave/call` + `visit.enter/exit` — estendem o padrão `monitoring-session.md` | `docs/contracts/queue-visit.md`, exemplos | Cobrem fila do fervedouro e contador de atrativos (dois fluxos do app atual) | Exemplos no envelope | 11.1 | NO |
| 11.3 | Spec de **qualidade e completude** — métricas por evento/sessão/atrativo, limiares, relatório | `docs/contracts/data-quality.md` | Métricas computáveis sobre eventos canônicos | Revisão doc | 11.1 | NO |
| 11.4 | **Dicionário de dados** + regras de anonimização/pseudonimização para visões de pesquisa | `docs/contracts/data-dictionary.md` | Toda classe `pii` tem regra de minimização | Cobertura vs `ACCESS_MATRIX.md` §2 | #13, 11.1 | NO |
| 11.5 | Spec de **export reprodutível e lineage** — formato, filtros, hash/manifesto, versão de schema | `docs/contracts/research-export.md` | Export reproduz dataset + manifesto | Revisão doc | 11.3, 11.4 | NO |
| — | Implementação na API v1 (store de eventos, views) | — | — | — | scaffold API (ausente) | bloqueado |

## 9. Epic #12 — AI readiness (M5)

Dependências: datasets/qualidade #11, restrições #9, validação. Dados insuficientes são bloqueio, não autorização — nenhuma tarefa de modelo em produção é promovível.

| # | Tarefa proposta | Paths | Aceite | Verificação | Deps | HUMAN_GATE |
|---|---|---|---|---|---|---|
| 12.1 | Spec do **gate de qualidade de dados para IA** — pré-condições objetivas (completude, janela mínima, integridade temporal) antes de qualquer baseline | `docs/contracts/ai-data-gate.md` | Gate falha explicitamente com dados insuficientes | Revisão doc | 11.3 | NO |
| 12.2 | **Desenho do baseline temporal interpretável** — metodologia: agregação dia/hora/sazonal por atrativo, horizontes, métricas (MAE/MAPE), protocolo de validação em histórico; sem treino de modelo | `docs/proposals/OCCUPANCY_BASELINE.md` | Comparável a XGBoost/RF citados (Bollenbach) sem implementá-los | Revisão doc | 12.1 | NO |
| 12.3 | Spec de **anomalias por regra determinística** — regras sobre eventos canônicos (saída ausente >N h, permanência negativa, sequência impossível), sem LLM | `docs/contracts/anomaly-rules.md` | Toda regra com limiar, justificativa e ação humana | Revisão doc | 11.1 | NO |
| — | Modelos em produção, recomendação de locais/horários, decisão de provedor (D-IA1), voz/OCR (D-IA2) | — | — | — | dados reais validados + decisões #12 comment (Firebase/Genkit pendente) | **YES** (#manual) |

## 10. Epic #13 — Segurança, identidade, permissões e LGPD (M1)

Estado: matriz aprovada; `THREAT_MODEL.md` PROPOSED; D1–D4 institucionais pendentes (humano).

| # | Tarefa proposta | Paths | Aceite | Verificação | Deps | HUMAN_GATE |
|---|---|---|---|---|---|---|
| 13.1 | Revisar/estender `THREAT_MODEL.md` nas superfícies futuras (QR público, displays, impressora, mídia) e promover a aprovação | `docs/security/THREAT_MODEL.md` | STRIDE por superfície completo; diferenças registradas | Revisão doc | #13 | NO |
| 13.2 | Spec de **provisionamento e ciclo de vida de dispositivos** — cadastro, pareamento, revogação, rotação de tokens (operacionaliza §5 da matriz) | `docs/contracts/device-lifecycle.md` | Fluxos por papel autorizado + auditoria | Revisão doc | #13 | NO |
| 13.3 | Draft de **política de retenção e minimização PII** — por classe de dado, prazos, base legal *a preencher pela decisão institucional* | `docs/security/RETENTION_POLICY.md` | Tabela classe×retenção×base legal com lacunas D1–D4 marcadas | Revisão doc; aprovação humana exigida | D1–D4 (preenche lacunas, não decide) | NO para redigir |
| — | Implementação de auth/RBAC na API; decisões D1–D4; responsável institucional | — | — | — | scaffold API; instituição | bloqueado / **YES** |

## 11. Epic #14 — Infraestrutura, dispositivos, observabilidade e backup (M6; básico em M1)

Estado: loop já entregou ambientes/runbook Dokploy/smoke de staging. Propostas cobrem o restante.

| # | Tarefa proposta | Paths | Aceite | Verificação | Deps | HUMAN_GATE |
|---|---|---|---|---|---|---|
| 14.1 | **Inventário de dispositivos** — schema de registro (tablets, TVs, impressoras, câmeras, roteadores) com estado, dono, atrativo | `data/devices/inventory.schema.json` + `docs/operations/DEVICE_INVENTORY.md` | Schema validável; registro inicial vazio/sintético | JSON válido; exemplo valida | — | NO |
| 14.2 | Spec de **heartbeat e alerta de offline** — payload, intervalo, limiares de indisponibilidade, diagnóstico de rede | `docs/contracts/device-heartbeat.md` | Limiares explícitos por tipo de dispositivo | Revisão doc | 14.1 | NO |
| 14.3 | **Restore drill de `pb_data`** — procedimento + script de verificação pós-restore em staging, evidência registrada | `docs/operations/DOKPLOY_RUNBOOK.md` (seção), `tooling/ci/restore_check.sh` | Restore em staging executado e evidenciado | Execução em staging + saída PASS/FAIL | DOKPLOY_RUNBOOK | NO (staging descartável) |
| 14.4 | Plano de **observabilidade** — logs/métricas/health para Dokploy (stack self-hosted), alertas mínimos | `docs/operations/OBSERVABILITY_PLAN.md` | Opções com custo/ops; health checks por serviço | Revisão doc | — | NO |
| 14.5 | **Política de atualização da frota** — canal OTA (a partir da pesquisa #53), janelas, rollback de app | `docs/operations/FLEET_UPDATE_POLICY.md` | Política compatível com avaliação OTA em review | Revisão doc | #53 (informativa) | NO |
| — | Deploy produção, hardening Cloudflare (#46 — human-gate), compra/config de hardware real | — | — | — | credenciais/dispositivos | **YES** (#manual) |

## 12. Epic #15 — Piloto e promoção a produção (M6)

Dependências: recorte operacional homologado, #13, #14.

| # | Tarefa proposta | Paths | Aceite | Verificação | Deps | HUMAN_GATE |
|---|---|---|---|---|---|---|
| 15.1 | **Plano de piloto** (draft) — recorte proposto, gates entrada/saída por etapa (staging→sintético→mesa→shadow→piloto), métricas com fonte e limiar | `docs/operations/PILOT_PLAN.md` | Toda métrica do epic mapeada a uma fonte de evento; go/no-go explícito humano | Revisão doc; aprovação do recorte é humana | 11.3 | NO para redigir |
| 15.2 | Spec de **dataset sintético de campo** — gerador de eventos canônicos plausíveis para staging (volumes, padrões dia/hora) | `docs/contracts/synthetic-dataset.md` (+ opcional `tooling/`) | Dataset exercita todos os tipos de evento | Revisão doc; se script: executa local | 11.1 | NO |
| 15.3 | **Checklists de validação de campo** — fila/ETA/TV/impressão/QR, conectividade, privacidade de câmera, gestão/sustentabilidade | `docs/operations/FIELD_VALIDATION_CHECKLISTS.md` | Um checklist por etapa do epic, com evidência exigida | Revisão doc | 15.1 | NO |
| — | Execução de campo, go/no-go, produção limitada | — | — | — | hardware, equipe, autorização | **YES** (#manual) |

## 13. Issues abertas não-épicos — revisão

| Issue | Estado | Conclusão da revisão |
|---|---|---|
| #1 roadmap | aberta | Meta; esta proposta alimenta. Sem decomposição própria. |
| #2 ADR | aberta | Decisões registradas por ata; manter aberta até consolidação final da ADR. Sem tarefa derivada além do já decomposto. |
| #46 Cloudflare cleartext/hardening | `agent:blocked` + `human-gate` | Corretamente bloqueada (credenciais/decisão). Nada a decompor pelo agente. |
| #53 OTA | `agent:review` (Codex) | Em revisão; insumo para a tarefa 14.5. |
| #78 Hub histórico BRT | `agent:review` (Codex) | Em revisão; sem ação. |

## 14. Sugestão de ordem de promoção

1. **Próximas `agent:ready` sem dependência:** 11.1 (taxonomia — destrava 8.1/9.2/10.3/12.3), 6.1, 7.1, 9.1, 13.1, 14.1, 15.1.
2. **Segunda onda:** 11.2–11.5, 6.2–6.5, 7.2–7.3, 8.2, 9.2–9.3, 10.1–10.3, 12.1–12.3, 13.2–13.3, 14.2–14.5, 15.2–15.3.
3. **Gap estrutural a registrar:** não existe tarefa de **scaffold da API v1 (FastAPI+PostgreSQL)** nem de realimentação do modelo F1–F7 no app. Sem ela, toda tarefa de implementação das propostas permanece bloqueada — sugerir abertura de issue própria (depende de staging #14 + matriz #13, ambos encaminhados).
4. **Gap de voucher/QR:** com #5 fechada, o contrato mínimo de voucher fica proposto dentro de 7.3/11.1; se o mantenedor quiser o escopo completo de #5, reabrir ou criar tarefa dedicada.

Todas as propostas acima foram registradas como comentário nas respectivas issues (#6–#15) para revisão do mantenedor.

## 15. Registro de promoção (loop J-1, 2026-11-18)

A tarefa J-1 da fila converteu esta decomposição em issues `type:task` com
critérios de aceite, `DEPENDS_ON` por número, milestone/prioridade do epic e
`agent:executor:any`. Cada issue foi ligada como sub-issue do epic e o mapa foi
comentado no epic correspondente.

**1ª onda — nasceram `agent:ready` (dependências já resolvidas):**

| Tarefa | Issue | Epic |
|---|---|---|
| 6.1 | #85 | #6 |
| 7.1 | #90 | #7 |
| 9.1 | #94 | #9 |
| 11.1 | #97 | #11 |
| 13.1 | #105 | #13 |
| 14.1 | #108 | #14 |

**2ª onda — nasceram `agent:backlog` (promoção conforme `DEPENDS_ON`):**

| Tarefa | Issue | Deps | Tarefa | Issue | Deps |
|---|---|---|---|---|---|
| 6.2 | #86 | 6.1 | 10.1 | #95 | #13 |
| 6.3 | #87 | — | 10.2 | #96 | 10.1 |
| 6.4 | #88 | 6.1, 6.2 | 10.3 | #121 | 10.1, 11.1 |
| 6.5 | #89 | — | 11.2 | #98 | 11.1 |
| 7.2 | #91 | 7.1 | 11.3 | #99 | 11.1 |
| 7.3 | #92 | gap voucher #5 | 11.4 | #100 | #13, 11.1 |
| 8.1 | #117 | 11.1 | 11.5 | #101 | 11.3, 11.4 |
| 8.2 | #93 | — | 12.1 | #102 | 11.3 |
| 8.3 | #118 | 11.1 | 12.2 | #103 | 12.1 |
| 9.2 | #119 | 11.1 | 12.3 | #104 | 11.1 |
| 9.3 | #120 | 9.1, 9.2 | 13.2 | #106 | #13 |
| 14.2 | #109 | 14.1 | 13.3 | #107 | #13 (lacunas D1–D4) |
| 14.3 | #110 | runbook Dokploy | 15.1 | #113 | 11.3 |
| 14.4 | #111 | — | 15.2 | #114 | 11.1 |
| 14.5 | #112 | #53 (informativa) | 15.3 | #115 | 15.1 |

**Gap estrutural:** #116 — scaffold da API v1 (FastAPI + PostgreSQL), em
`agent:backlog` até o mantenedor delimitar o escopo.

**Divergência registrada:** a tabela declara 15.1 com `DEPENDS_ON=11.3`, mas o
§14 a listou na 1ª onda "sem dependência". Prevaleceu a tabela — #113 nasceu
`agent:backlog` até #99 concluir.

**Não promovidos (permanecem `#manual`/bloqueados):** integração fiscal/ERP e
pagamento real (#6), implementação do PWA e recomendações (#7), fechamento de
caixa unificado/ERP (#8), validação comunitária e instrumentos ambientais reais
(#9), ativação de câmera real (#10), implementação na API v1 (#11), modelos em
produção e decisões D-IA (#12), implementação de auth/RBAC e decisões D1–D4
(#13), deploy produção/Cloudflare/hardware real (#14) e execução de campo
(#15).
