# Maestro MCP local/self-hosted e Test Lab só no release (#383)

Decisão de Rafael em 2026-12-19: o loop agêntico de UI roda localmente
nos tablets físicos com Maestro MCP; Firebase Test Lab deixou de
bloquear PR comum e push para `main`, ficando somente como gate de nuvem
em tag `app-v*`, disparo manual ou nightly semanal.

Estado em 2026-12-19: Maestro MCP, fluxos e wrapper estão versionados.
O PR #385 foi mesclado na `main` em `eead01f`, com 7/7 checks verdes e
sem `ci/e2e-testlab`/`ci/changes` no PR comum. O Test Lab saiu do CI
bloqueante e ficou somente no gate de release/manual/nightly. A prova Maestro em tablet real foi concluída em 2026-12-19 (abaixo).

## Por quê

- Firebase Test Lab está depreciado, com execuções suportadas até
  **2027-09-30**; depois console e API desligam. O sucessor oficial é o
  Google Cloud **Developer Device Platform (DDP)**, com preço equiparado
  ao Test Lab até **2027-04-30**.
  Fonte: <https://firebase.google.com/docs/test-lab/migrate-faq>
- Maestro MCP vem dentro da Maestro CLI (`maestro mcp`), inspeciona a
  hierarquia da tela, roda fluxos YAML e tira screenshot no dispositivo
  vivo. Fonte: <https://maestro.dev/mcp>
- Já temos tablets A/B físicos, ADB dono único, tailnet, Dart MCP e
  dados sintéticos de staging. Compilar APK e esperar fila de nuvem a
  cada iteração do agente é o caminho lento.

## Arquitetura

| Camada | Onde roda | Gate |
|---|---|---|
| Loop do agente | Dart MCP + Maestro MCP em A/B | feedback em segundos/minutos |
| PR comum | unit/widget, analyze/format, docs/secrets, Hub, API | bloqueante |
| Campo | fluxos `.maestro/` somente leitura + evidência frame/árvore | antes de fechar issue de UI |
| Nuvem | Firebase Test Lab em tag/manual/nightly | release, não PR |
| Futuro | DDP substitui Test Lab no gate de release | antes de 2027-09-30 |

DDP é migração futura registrada nesta issue. Não contratar, não ativar
billing novo e não criar slot pago sem decisão expressa de Rafael.

## Pré-requisitos locais

- Java 17+ com `JAVA_HOME` apontando para ele.
- Maestro CLI oficial no `PATH` (`maestro --help`). O servidor MCP vem
  na CLI; não instalar pacote npm de terceiro com nome parecido.
- ADB dono único de pé: `~/workspace/adb-owner/start.sh`.
- Tablet A ou B acordado, carregando, com staging sintético vinculado.
  Um agente dono por tablet durante todo o roteiro.

Configuração versionada para agentes, sem segredo:

- `.mcp.json`: servidores `dart` e `maestro` (`maestro mcp`).
- `.cursor/mcp.json`: idem.

## Fluxos smoke somente leitura

Somente pacote `br.gov.to.jalapao.jalapao_monitor.staging`, operador
sintético, sem cobrança e sem escrita operacional:

- `.maestro/operator_home_sync.yaml` — abre o app e exige home/sync ou
  seletor visível.
- `.maestro/operator_navigation.yaml` — retrato e paisagem, navegação
  do operador visível nas duas orientações.
- `.maestro/operator_reservas_folio_readonly.yaml` — abre Contas quando
  presente e lê a tela de folio; não lança, não cobra, não fecha conta.

Rodar pelo wrapper, que serializa pelo lock do dono único e captura
frame + árvore antes/depois:

```bash
bash scripts/run_maestro_local.sh --device B --dry-run
bash scripts/run_maestro_local.sh --device B
bash scripts/run_maestro_local.sh --device A \
  --flow .maestro/operator_navigation.yaml
```

Evidência em `artifacts/field/maestro/` (fora do git): screenshot e
árvore antes/depois, JUnit do Maestro, modelo/Android/bateria/versão no
log. Nunca publicar imagem de campo nem dado real.

Regras que não mudam: agente nunca roda
`adb kill-server/connect/disconnect/tcpip/pair`; só o watchdog do dono
único reconecta. Observar frame + árvore antes de tocar, tocar por
rótulo e re-observar depois.

## CI vigente após o PR #385

- `.github/workflows/ci.yml` (`pull_request`/`push` para `main`) não
  contém `ci/e2e-testlab` nem o job `ci/changes` que só existia para ele.
- `.github/workflows/e2e-testlab-release.yml` mantém o walkthrough
  `integration_test/baseline_operational_walkthrough_test.dart` contra
  PocketBase staging:
  - tag `app-v*` e disparo manual: Pixel Tablet físico;
  - nightly semanal: tablet virtual, para conter custo.
- Custo registrado: físico US$5/h acima de 30 min/dia grátis; virtual
  US$1/h acima de 60 min/dia grátis.

## Patrol MCP: avaliação e fase separada

Patrol MCP é o complemento Flutter para árvore nativa, diálogos de
permissão e hot restart, mas exige dependências `patrol`/`patrol_mcp`
no `pubspec.yaml` e testes Patrol próprios. Nesta adoção mínima ele
**não** entra: mexer no `pubspec` compartilhado durante o sprint
#374/#375 e sem suíte Patrol existente quebraria o isolamento de
escopo. Fase separada: adicionar `patrol_mcp` como dev dependency,
configurar o servidor no `.mcp.json` e migrar um fluxo nativo
(permissão/notificação) com prova em A/B, sem remover Maestro.

## Critério de fechamento da #383

- Maestro MCP configurado e fluxos versionados.
- Test Lab fora de PR/push bloqueante e presente só no release.
- Um fluxo Maestro executado em A ou B real com evidência, ou bloqueio
  exato (CLI/Java/dispositivo) com comando pronto.
- DDP registrado como migração futura, sem billing novo.

## Prova em tablet real (2026-12-19) — descoberta estabilizada

Fluxo `operator_home_sync.yaml` **Passed** em tablet A real
(SM-T835, Android 10, bateria 100%, staging 2.6.1-internal.3/20603),
JUnit `tests=1 failures=0`, via `scripts/run_maestro_local.sh --device A`.
C/D seguiam `offline` no dono único durante a prova; B (20604) também
executou o fluxo (asserção falhou porque a sessão de B era Painel do
Gestor, não home do operador).

Causa raiz da descoberta vazia, em ordem:

1. A JVM conectava `::ffff:127.0.0.1:5037` e a conexão resetava nesta
   VM; `-Djava.net.preferIPv4Stack=true` (no wrapper) resolve.
2. Seriais offline C/D são isolados por proxy filtrado
   (`scripts/maestro_adb_filter_proxy.py`, expõe só o tablet alvo) com
   redirect 5037→proxy só no processo do Maestro via `LD_PRELOAD`
   (`scripts/maestro_adb_redirect.c`). Dono único/watchdog intactos:
   nenhum `kill-server/connect/disconnect/tcpip/pair` de agente.
3. `JAVA_TOOL_OPTIONS` com `user.home` (chave ADB autorizada) e UTF-8
   (nome do fluxo tem acento).
4. Instalação do driver via dadb falha neste caminho; instalar
   `maestro-app.apk`/`maestro-server.apk` uma vez via `adb install`
   (prompt "Instalar via USB" no Xiaomi, tocar por rótulo) e rodar
   com `--no-reinstall-driver` (padrão do wrapper).
5. Regex do fluxo atualizada para a UI vigente (`sincronizou`,
   `RESERVAS`, `ENTRADA RÁPIDA`); antes exigia só `Sincronizado`.

Ressalva: fluxo levou 4m54s em A (driver/gRPC lento via transporte
ADB); evidência frame+árvore antes/depois + JUnit + proxy.log em
`artifacts/field/maestro/` (fora do git).
