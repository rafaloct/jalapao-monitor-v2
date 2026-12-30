# Documentação do Jalapão Monitor — índice

> **Voltando de uma pausa?** Não leia tudo. Leia nesta ordem:
> 1. [Estado e retomada](operations/ESTADO_E_RETOMADA.md) — onde paramos, gates, próximo passo.
> 2. A issue que você vai executar (escopo, aceite e gate vivem nela).
> 3. [AGENTS.md](../AGENTS.md) — contrato de execução para humanos e agentes.
>
> Documentação não prova deploy nem validação de campo. Afirmamos só o que foi
> executado e evidenciado; o resto é `[CONFIRMAR]`.

## Estado e operação

| Documento | Para quê |
|---|---|
| [operations/ESTADO_E_RETOMADA.md](operations/ESTADO_E_RETOMADA.md) | Estado datado, mapa das 12 issues, gates, protocolo de pausa/retomada |
| [operations/ENVIRONMENTS.md](operations/ENVIRONMENTS.md) | Ambientes staging/produção, domínios, builds sem credencial |
| [operations/DOKPLOY_RUNBOOK.md](operations/DOKPLOY_RUNBOOK.md) | Deploy Hub/staging no Dokploy |
| [operations/CI_PLAN.md](operations/CI_PLAN.md) | CI: jobs, guardas e evidências |
| [operations/GITLAB_CI.md](operations/GITLAB_CI.md) | CI no GitLab com runner próprio: jobs, ativação e limites |
| [operations/FIELD_HARNESS.md](operations/FIELD_HARNESS.md) | Tablets físicos, ADB dono único, roteiro de campo |
| [operations/PILOT_PLAN.md](operations/PILOT_PLAN.md) | Piloto, shadow e go/no-go |
| [operations/AUTOCADASTRO_ATRATIVO.md](operations/AUTOCADASTRO_ATRATIVO.md) | Atrativo se cadastra/reivindica perfil (Google) |
| [operations/ATIVACAO_CHAVE_TRIAL.md](operations/ATIVACAO_CHAVE_TRIAL.md) | Chave de ativação de período de teste |
| [operations/FLUTTER_WEB_PARIDADE.md](operations/FLUTTER_WEB_PARIDADE.md) | App do operador na web: paridade e limites |
| [operations/ROADMAP.md](operations/ROADMAP.md) | Marcos M0–M6 e sequência (estado vivo nas issues) |
| [operations/REPOSITORY_BASELINE.md](operations/REPOSITORY_BASELINE.md) | Baseline observado do checkout (histórico datado) |

## Arquitetura e desenvolvimento

| Documento | Para quê |
|---|---|
| [ARCHITECTURE.md](ARCHITECTURE.md) | Visão de componentes e fluxos |
| [DEVELOPMENT.md](DEVELOPMENT.md) | Como rodar, testar e buildar |
| [POCKETBASE_SCHEMA.md](POCKETBASE_SCHEMA.md) | Coleções e regras do backend |
| [TIMEZONE_POLICY.md](TIMEZONE_POLICY.md) | UTC no armazenamento, `America/Sao_Paulo` na exibição |
| [adr/](adr/) | Decisões de arquitetura aprovadas |
| [contracts/](contracts/) | Contratos versionados entre camadas |
| [funcionalidades.json](funcionalidades.json) | Inventário de telas/botões/rotas — nada some sem decisão |
| [BACKLOG.md](BACKLOG.md) | Observações históricas de campo (não é a fila; a fila são as issues) |
| [BACKLOG_REESCOPO_2026-12-18.md](BACKLOG_REESCOPO_2026-12-18.md) | Reescopo do backlog em dez/2026 |

## Produto

| Documento | Para quê |
|---|---|
| [product/ATORES-E-JORNADAS.md](product/ATORES-E-JORNADAS.md) | Perfis e portas de entrada |
| [product/CENARIOS-DE-CONTAGEM.md](product/CENARIOS-DE-CONTAGEM.md) | Como cada tipo de atrativo conta |
| [product/PLAY_STORE_LISTING.md](product/PLAY_STORE_LISTING.md) | Ficha Play Store do app do turista (TWA) |
| [product/PLAY_TESTE_FECHADO_CHECKLIST.md](product/PLAY_TESTE_FECHADO_CHECKLIST.md) | Teste fechado: testadores e relógio de 14 dias |
| [product/FICHA-ADESAO-ATRATIVO.md](product/FICHA-ADESAO-ATRATIVO.md) | Adesão de atrativo ao piloto |
| [product/CONTRIBUICOES-PUBLICAS.md](product/CONTRIBUICOES-PUBLICAS.md) | Contribuições do público e moderação |

## Pagamentos, segurança e governança

| Documento | Para quê |
|---|---|
| [payments/](payments/) | Mercado Pago, split, checkout acumulado, tickets |
| [security/](security/) | Identidade, permissões, LGPD, transição de credenciais |
| [operations/GOVERNANCE_STATUS.md](operations/GOVERNANCE_STATUS.md) | Governança territorial e limites |
| [decisions/](decisions/) | Decisões registradas fora de ADR |

## Pesquisa

| Documento | Para quê |
|---|---|
| [research/LITERATURE_MAP.md](research/LITERATURE_MAP.md) | Revisão sistemática que fundamenta o desenho |
| [research/AUTORES-CONVIDADOS.md](research/AUTORES-CONVIDADOS.md) | Convite a autoras/autores citados (PT/EN) |
| [playbook/](playbook/) | Playbook do produto (telas e operação) |
| [evidence/](evidence/) | Evidências de execução e validação |
| [audit/](audit/) | Auditorias datadas |

## Agentes de IA

| Documento | Para quê |
|---|---|
| [../AGENTS.md](../AGENTS.md) | Contrato de execução (vale para todos os agentes) |
| [operations/AGENT_COORDINATION.md](operations/AGENT_COORDINATION.md) | Claim, exclusividade e handoff |
| [operations/AGENT_START.md](operations/AGENT_START.md) | Início rápido para um agente novo |
| [../CLAUDE.md](../CLAUDE.md) | Contexto técnico acumulado |

## Regras de manutenção deste índice

- Documento novo entra aqui no mesmo PR que o cria.
- Estado datado mora em `operations/ESTADO_E_RETOMADA.md`; não espalhar
  “estado atual” por outros arquivos — eles descrevem o desenho, não o dia.
- Ao fechar uma fatia relevante, atualizar o estado e o mapa de issues lá,
  com evidência (PR/CI/tela/registro), nunca só com intenção.
