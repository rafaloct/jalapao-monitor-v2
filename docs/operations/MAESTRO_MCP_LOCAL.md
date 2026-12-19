# Maestro MCP local/self-hosted e Test Lab só no release (#383)

Decisão de Rafael em 2026-12-19: o loop agêntico de UI roda localmente
nos tablets físicos com Maestro MCP; Firebase Test Lab deve deixar de
bloquear PR comum e push para `main`, ficando somente como gate de nuvem
em tag `app-v*`, disparo manual ou nightly semanal.

Estado em 2026-12-19: Maestro MCP, fluxos e wrapper estão versionados.
A alteração dos workflows foi preparada, mas o conector GitHub retornou
`403 Resource not accessible by integration` ao tentar publicar arquivos
em `.github/workflows/`; portanto o Test Lab ainda não foi removido do
CI bloqueante até Rafael/Duet aplicar o patch de workflows. A #383 segue
aberta por esse gate e pela prova em tablet descrita abaixo.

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

## CI alvo do patch de workflows pendente

- `.github/workflows/ci.yml` (`pull_request`/`push` para `main`) deve
  deixar de conter `ci/e2e-testlab` e o job `ci/changes` que só existia
  para ele.
- `.github/workflows/e2e-testlab-release.yml` deve manter o walkthrough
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

## Bloqueio observado na VM Muse (2026-12-19)

Maestro CLI 2.14.0 + Temurin Java 17 instalados localmente. A/B estavam
`device` no ADB dono único (A SM-T835, 100%, staging 20602; B
25040RP0AL, 31% sem carga, staging 20602), mas
`maestro list-devices` só listou Chromium e
`maestro --device 127.0.0.1:15551 test .maestro/operator_home_sync.yaml`
retornou `Device 127.0.0.1:15551 was requested, but it is not connected`.
O mesmo ocorreu com o serial físico do A. A descoberta dadb do Maestro
não enxergou os seriais TCP do forwarder do dono único nesta VM.

Não contornar com `adb kill-server/connect/disconnect/tcpip/pair` fora
do watchdog. Rotas seguras para fechar a prova em campo, nesta ordem:

1. Rodar Maestro no host onde o tablet aparece como serial ADB local
   autorizado, mantendo um dono por aparelho.
2. Expor somente na tailnet um ADB server socket do dono único e
   validar se a versão do Maestro o respeita, sem publicar ADB.
3. Autorizar no tablet a chave dadb do host Maestro, se Rafael aprovar
   esse pareamento físico.

Comando pronto quando a descoberta enxergar o aparelho:

```bash
export JAVA_HOME="$HOME/workspace/tools/jdk17"
export PATH="$JAVA_HOME/bin:$HOME/.maestro/bin:$HOME/workspace/tools/platform-tools:$PATH"
bash scripts/run_maestro_local.sh --device A \
  --flow .maestro/operator_home_sync.yaml
```
