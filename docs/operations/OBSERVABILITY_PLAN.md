# Plano de Observabilidade — stack Dokploy (Jalapão Monitor)

- **Tarefa:** issue [#111](https://github.com/rafaloct/jalapao-monitor-v2/issues/111)
  (tarefa 14.4 do epic #14, decomposição em
  [`docs/proposals/EPIC_DECOMPOSITION.md`](../proposals/EPIC_DECOMPOSITION.md)).
- **Escopo:** logs, métricas, health checks e alertas mínimos da **stack
  self-hosted no Dokploy** (host ipex, projeto
  `jalapao-monitor`). Cobre os serviços de borda e de dados — PocketBase,
  Hub, Traefik/Dokploy, host e volume `pb_data`.
- **Fora de escopo:** vivacidade da frota de tablets/periféricos — é
  telemetria de produto com spec própria em
  [`docs/contracts/device-heartbeat.md`](../contracts/device-heartbeat.md)
  (#109). Implementação de qualquer item marcado `#manual`, mudança de
  configuração no host e contratação de serviço externo exigem ação humana;
  este documento é só o plano.
- **Status:** `PROPOSED` — recomendação para revisão do mantenedor.
  Nenhuma opção paga ou agente novo é instalado por este documento.

## 1. O que existe hoje (baseline observado)

| Recurso | Estado |
|---|---|
| `tooling/ci/smoke_staging.sh` | Script versionado: 4 endpoints públicos (PB ×2 `/api/health`, Hub ×2 `GET /`), saída PASS/FAIL, executado manualmente pós-deploy |
| `tooling/ci/restore_check.sh` | Verificador pós-restore (health, auth, contagens, superuser) — usado no drill 2026-11-21 (#110, 9 PASS/0 FAIL) |
| Healthcheck do `pocketbase` no compose versionado | Declarado em `ops/dokploy/docker-compose.yml` (`wget /api/health`, 30s) — **mas não se aplica aos PBs reais**: `jalapao-pb-staging`/`jalapao-pb-prod` são serviços *raw* (imagem `muchobien/pocketbase`) e os serviços hub sobem só `hub` (`--no-deps`). Healthcheck de contêiner dos PBs reais: **a verificar/provável ausência** — ver §4 F1 |
| Logs de contêiner | `docker logs <serviço>` no host; Dokploy → serviço → Logs/Deployments no painel |
| Notificações de deploy | Dokploy suporta provedores de notificação (e-mail, Discord, Slack, Telegram, Gotify) para eventos de deploy — **não configurado** |
| Monitoramento externo | **Inexistente** — nenhuma sonda fora do host; indisponibilidade só é vista em uso ou no smoke manual |
| Métricas de host | **Inexistente** — sem coleta de disco/memória/load. Incidente 2026-11-21 (drill #110): load 99–180 deixou `dockerd`/`ctr` irresponsivos e `POST /api/backups` estourou CF 524 — hoje esse estado só seria descoberto ao tentar operar |
| Rotação de logs | Docker `json-file` sem limite declarado — crescimento ilimitado por contêiner |
| Alerta de TLS/DNS | Inexistente — depende de o Traefik/LE renovar sem aviso |

## 2. Health checks por serviço (definição)

Camada 1 = sonda **externa** (de fora do host, via domínio público — o que o
usuário/tablet enxerga). Camada 2 = sonda **interna** (no host — o que o
Docker/Dokploy enxerga). Todo serviço precisa das duas ou de uma justificativa.

| Serviço | Sonda externa (o que responde) | Sonda interna | Frequência mínima | Falha significa |
|---|---|---|---|---|
| `pb-jalapao-staging.*` | `GET /api/health` → HTTP 200 + corpo `API is healthy` | healthcheck de contêiner equivalente ao do compose versionado (`wget -qO- http://127.0.0.1:8090/api/health`, 30s) | ext. 60s; int. 30s | PB fora → sync dos tablets e hub quebram (staging) |
| `pb-jalapao.*` (produção) | idem | idem | ext. 60s; int. 30s | **Sev alta** — produção fora; tablets enfileiram offline (degradação prevista, não perda) |
| `jalapao-staging.*` | `GET /` → HTTP 200 | contêiner `running` (healthcheck de app: nenhum — hub é client-side, sem API routes; `GET /api/health` no domínio do hub retorna 404 por design, ver `tooling/ci/J7_HUB_PROD_DEPLOY_EVIDENCE.md`) | ext. 60s | hub staging fora — coordenador sem painel de teste |
| `jalapao.*` (produção) | `GET /` → HTTP 200 | idem | ext. 60s | **Sev alta** — dashboard de produção fora |
| `dokploy.ipexdesenvolvimento.cloud` | `GET /` → HTTP 200 (login) | `docker` responsivo + serviço dokploy up | ext. 5 min | painel/CD fora — deploys e logs indisponíveis; não derruba os serviços |
| Host ipex | — | `df /` < 80%·90% warn/crit, `free` < 90%, load15 < núcleos ×4, `docker info` responde < 30s | 60–300s | saturação derruba tudo junto (precendente real: load 99–180 em 2026-11-21) |
| TLS dos 4 domínios | handshake válido, cert expira > 14 dias | — | 1×/dia | LE/Traefik falhou ou Cloudflare bloqueou challenge |
| Dado (`pb_data`) | `GET /api/backups` (superuser) → zip mais novo < 25h quando backup agendado existir; cópia externa < 7 dias | espaço livre do volume | 1×/dia | backup parou → RPO em risco |

Notas de precisão:

- A sonda externa do PB **não** autentica nem toca dados — `/api/health` é
  pública e barata. Sonda funcional autenticada (query real em `places`)
  ficaria mais forte, mas exige conta sintética de monitoramento e revisão
  das regras da collection — recomendação F1, não pré-requisito.
- A sonda externa do hub **só prova borda** (Traefik→Next responde). O modo
  de falha real conhecido — `NEXT_PUBLIC_PB_URL` errada no build deixando o
  painel vazio com HTTP 200 — não é detectável por status HTTP; a mitigação
  continua sendo o checklist pós-deploy do runbook §2.3 + keyword check
  opcional no HTML servido (F1).

## 3. Opções de observabilidade — custo × operação

### Opção A — Nativa + scripts versionados (incremento do que já existe)

O que é: painel Dokploy (logs/deployments), `docker logs`/`docker stats`,
healthchecks de contêiner, `smoke_staging.sh` + `restore_check.sh`
agendados (cron no host ou workflow GitHub Actions com `schedule:`), log do
agendamento como registro, notificações nativas de deploy do Dokploy.

- **Custo:** R$ 0 — nenhum serviço novo, nenhum contêiner extra.
- **Operação:** baixa (~1h/mês); tudo versionado/revisável no repo.
- **Cobre:** health interno, smoke sob demanda/agendado, evidência de
  backup/restore, auditoria de deploy.
- **Não cobre:** detecção de queda quando o próprio host/rede morre (cron no
  host morre junto; GitHub Actions agenda, mas alertar exige configurar
  notificação de falha de workflow — frágil como alarme), métricas
  históricas, dashboards, alerta multi-canal.

### Opção B — Monitor externo gerenciado (uptime monitoring)

O que é: serviço SaaS de sondas (ex.: UptimeRobot, Better Stack,
Healthchecks.io, Checkly) apontado para os endpoints §2 camada 1, mais
"heartbeat passivo" (o cron do host empurra um ping a cada run bem-sucedido
de smoke/backup — se o host morre, o ping some e o SaaS alerta).

- **Custo:** free tier cobre 4–10 monitores a 60s; planos pagos ~US$7–24/mês
  se precisar SMS/intervalos menores/status page.
- **Operação:** mínima — criar conta, apontar URLs, configurar canal de
  alerta (e-mail/Telegram/Discord). Nada roda no host além de um `curl` no
  cron já existente.
- **Cobre:** exatamente a falha que A não vê — host/rede/Traefik mortos vistos
  de fora — mais expiração de certificado e histórico básico de uptime.
- **Não cobre:** disco/memória/load internos, logs, agregação, queries por
  dentro da rede Docker. Complemento de A, não substituto.
- **Gate:** criar conta e receber alertas no canal do mantenedor é ação
  humana (`#manual` — conta externa, destino de alerta).

### Opção C — Stack self-hosted completa (Prometheus + Grafana + Loki)

O que é: `node_exporter` + `cAdvisor` (métricas de host/contêineres),
Prometheus (scrape+regras), Alertmanager (canais), Loki+Promtail (logs
agregados) e Grafana (dashboards) — no mesmo host ou em um segundo VPS.

- **Custo:** software R$ 0; **recurso** não é zero: ~1.5–3 GB RAM + CPU +
  disco de retenção no mesmo VPS que já registrou load 99–180 durante o
  drill. Em host dedicado, +1 VPS.
- **Operação:** alta — 5–7 contêineres novos para manter, rules, dashboards,
  armazenamento e o próprio monitoramento da stack de monitoramento.
- **Cobre:** tudo do §2 incluindo histórico fino e correlação logs×métricas.
- **Quando faz sentido:** >1 host, equipe de plantão, SLO formal ou
  exigência de evidência contínua para o piloto — hoje é over-engineering e
  **nem assim elimina a opção B** (stack local também morre com o host).

### Comparação direta

| Critério | A (nativa+scripts) | B (SaaS uptime) | C (Prometheus/Grafana) |
|---|---|---|---|
| Custo financeiro | R$ 0 | R$ 0–~130/mês | R$ 0 SW (+VPS se dedicado) |
| Operação/mês | ~1h | ~0h | várias h |
| Vê host morto | não | **sim** | não (se no mesmo host) |
| Métricas internas | parcial (scripts) | não | **sim** |
| Logs agregados | não | não | **sim** |
| Alerta multi-canal | frágil (falha de job) | **sim** | sim (após configurar) |
| Risco de carga no host | nulo | nulo | real (RAM/CPU/disco) |
| Depende de ação humana p/ implantar | parcial (cron/workflow) | sim (conta) | sim (deploy+config) |

**Recomendação: A + B agora; C adiada.** A já está 70% construída nos
scripts versionados e custa nada; B cobre a lacuna estrutural de A (cegueira
à própria morte do host) por custo quase zero; C fica como reavaliação
obrigatória na entrada do piloto (M6/epic #15), quando volume e criticidade
justificarem.

## 4. Rollout por fases

### F0 — Já existe (nada a fazer)

- `smoke_staging.sh`, `restore_check.sh`, healthcheck do compose
  versionado, logs via Dokploy/`docker logs`, drill de restore com
  evidência (#110).

### F1 — Antes do piloto (config/agendamento; itens com `#manual` marcados)

1. Agendar `smoke_staging.sh` a cada 5–15 min — cron no host
   (`#manual`: acesso ao host) **ou** workflow `schedule:` no GitHub Actions
   (tarefa própria, fora desta issue). Resultado logado; falha repetida =
   incidente.
2. Monitor externo (Opção B): 5 monitores — 4 endpoints §2 + `dokploy.*` —
   intervalo 60s, keyword `API is healthy` nos PBs, alerta após 2 falhas
   consecutivas; heartbeat passivo para o cron de smoke e para o backup
   (`#manual`: criar conta e canal de alerta).
3. Healthcheck de contêiner nos PBs reais: declarar o equivalente ao do
   compose versionado nos composes raw `jalapao-pb-staging`/`jalapao-pb-prod`
   no Dokploy, se ausente (`#manual`: edita serviço no painel).
4. Sonda de host mínima: script/cron com `df`, `free`, `uptime` e
   `docker info` com timeout — loga e empurra ping no heartbeat passivo;
   sem agente novo (`#manual`). Script versionado em
   `tooling/observability/host_probe.py` (disco/memória/load15 nos
   limiares §2/§5, JSON, exit 0/1/2, sem rede; testes sintéticos no CI);
   instalar/agendar no host, `docker info` e ping seguem `#manual`.
5. Rotação de logs Docker: `max-size: 10m`, `max-file: 3` via
   `/etc/docker/daemon.json` (ou `logging:` nos composes) — protege o disco
   do volume único de falha (`#manual`).
6. Notificações de deploy do Dokploy para o canal do mantenedor
   (sucesso/falha de build e deploy) (`#manual`: configura provedor no painel).
7. Backup agendado conforme runbook §4.3 + verificação diária de "zip mais
   novo < 25h" — quando o agendamento existir (tarefa futura já registrada
   no runbook).

### F2 — Entrada do piloto (reavaliação, fora desta issue)

- Reavaliar Opção C dedicada ou serviço gerenciado de métricas; SLOs do
  piloto, retenção de evidência e monitoramento por atrativo (heartbeat da
  frota já tem spec — #109). Decisão registrada em ADR/issue própria.

## 5. Alertas mínimos

| Alerta | Gatilho | Janela | Severidade | Primeira ação |
|---|---|---|---|---|
| Endpoint produção fora | PB prod `/api/health` ou Hub prod `/` ≠ esperado | 2 falhas consecutivas (~2 min) | **Alta** | runbook §2.3 + `docker logs jalapao-pb-prod` |
| Endpoint staging fora | idem staging | 3 falhas (~3 min) | Média | idem staging |
| Host indisponível | heartbeat passivo sem ping | > 10 min | **Alta** | verificar VPS/provedor; nada local responde |
| Saturação do host | disco ≥ 80% (warn) / 90% (crit), mem ≥ 90%, load15 ≥ 4× núcleos por 15 min | diário/contínuo | Média→Alta | `docker system df` + prune seletivo; revisar retenção de logs/backups |
| TLS perto do vencimento | cert < 14 dias | diário | Média | Traefik/Domains tab + regra Cloudflare (runbook §3) |
| Backup envelhecido | zip mais novo em `pb_data/backups` > 25h (agendado) ou > 7 dias (manual) | diário | Média | reexecutar runbook §4.1 + copiar para fora |
| Deploy falhou | notificação nativa Dokploy | imediato | Média | Dokploy → Deployments → log de build |
| Contêiner não-healthy/restart loop | healthcheck F1.3 ou `restart_count` crescente | 5 min | Média | `docker inspect` + logs do serviço |
| `dokploy.*` fora | sonda externa ≠ 200 | 10 min | Baixa | serviços seguem no ar; tratar dockerd/Traefik |
| Frota offline | **fora de escopo** — spec em `device-heartbeat.md` (#109), alerta `fleet_alert` é camada de produto | — | — | — |

Canais: e-mail do mantenedor como piso; Telegram/Discord via provedor da
Opção B. Nenhum alerta contém segredos, tokens ou dados pessoais — sondas
são anônimas e alertas carregam só endpoint/timestamp/erro.

## 6. Logs — fontes e retenção

| Fonte | Como acessar | Retenção alvo | Conteúdo sensível a evitar |
|---|---|---|---|
| PocketBase (stdout/stderr) | `docker logs jalapao-pb-<env>` / Dokploy → Logs | 7–14 dias | bodies com PII em erro 4xx — PB já loga só request/status |
| Hub Next.js | `docker logs <projeto>-hub-1` | 7–14 dias | nenhum segredo por design (`NEXT_PUBLIC_*` é público) |
| Traefik (edge) | log/access log do Traefik do Dokploy | 7 dias | IPs de requisição — tratar como dado operacional |
| Dokploy app + builds | Dokploy → serviço → Deployments | nativo do Dokploy | env vars mascaradas no painel — não exportar log de build com env |
| Host | `journald`, `daemon.json` rotation (F1.5) | 7–14 dias | — |
| Backups (evidência) | `pb_data/backups/` + cópia externa | 7 diários + 4 semanais (runbook §4.3) | **o backup contém todos os dados** — nunca em log/artefato público |

Sem agregador de logs na fase F1: a investigação é por serviço via
`docker logs --since`/`--tail`, suficiente para 4 contêineres. Loki entra só
se F2 materializar.

## 7. Métricas — conjunto mínimo F1

Coletadas pela sonda de host (F1.4) e pelo monitor externo; sem TSDB — o
histórico curto fica no log do cron/heartbeat e no dashboard do SaaS:

- **Disponibilidade:** uptime % por endpoint (SaaS), latência p50 das sondas.
- **Host:** `df /` e volume `pb_data`, `free -m`, `load15`, `docker info`
  responsivo, restart count por contêiner (`docker inspect`).
- **Dados:** idade do último backup nativo; última cópia externa; resultado
  do último `restore_check.sh` no drill.
- **Deploy:** último deploy por serviço e resultado (notificação Dokploy).

## 8. Limites e decisões abertas

- Este plano **não instala nada**: F1 lista configurações marcadas `#manual`
  que exigem host, painel ou conta externa. A tarefa entrega o plano; a
  execução dos itens F1 vira tarefa própria quando o mantenedor aprovar.
- Métricas de aplicação (eventos/min, fila, conciliação) dependem da API v1
  (#116) e dos contratos `docs/contracts/` — fora deste plano de infra.
- Multi-VPS/região e status page pública: só com F2 ou decisão do mantenedor.
- Divergência registrada: o healthcheck do compose versionado sugere
  cobertura que os PBs reais (serviços raw) podem não ter — item F1.3 trata.

## 9. Validação deste documento

- Diff restrito a `docs/operations/OBSERVABILITY_PLAN.md` (escopo da #111).
- Fatos de stack conferidos em `ops/dokploy/docker-compose.yml`,
  `ops/dokploy/README.md`, `docs/operations/DOKPLOY_RUNBOOK.md` (§2.4 estado
  implantado, §5.4 drill) e `tooling/ci/smoke_staging.sh`.
- Critérios de aceite da issue: §3 compara 3 opções com custo/operação
  (≥2 exigidas) e §2 define health checks por serviço.
