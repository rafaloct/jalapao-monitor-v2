# Dart MCP + hot reload nos tablets — decisão e roteiro

Data: 2026-12-18. Escopo: acelerar a iteração de agentes no app Flutter
sem recompilar/reinstalar o APK a cada ajuste, mantendo a infraestrutura
ADB existente (porta fixa 5555, dono único, watchdog, flock).

## Decisão: Dart MCP primeiro, Patrol depois

| Critério | Dart MCP (`dart mcp-server`) | Patrol |
|---|---|---|
| Mudança no repo | Só config de cliente MCP (`.mcp.json`, `.cursor/mcp.json`) + este doc | `pubspec.yaml` (dev dep + seção `patrol:`), `android/app/build.gradle.kts`, `androidTest/MainActivityTest.java`, `patrol_cli` global |
| Risco | Nenhum no build/assinatura/flavors | Troca o `testInstrumentationRunner` (hoje `AndroidJUnitRunner`, exigido p/ Device Farm — J-6), package_name por flavor (`.staging`/`.e2e`), compatibilidade CLI×pacote |
| Ganho imediato | Hot reload/restart, widget tree, erros runtime, analyze/test estruturados | Diálogos nativos (permissões GPS/câmera), Wi-Fi/dados no teste |
| Pré-requisito | Dart ≥ 3.9 — repo usa Dart 3.13.5 / Flutter 3.47.7 | Android SDK + CLI global em cada máquina de agente |

O gargalo atual é ciclo de iteração (build interno + OTA MDM por ajuste),
não diálogo nativo: as permissões dos tablets de campo já estão concedidas
e o harness ADB observa/toca por rótulo. Patrol entra como fase 2, em PR
próprio, quando um teste precisar aprovar permissão nativa de forma
determinística — sem misturar com esta mudança.

Verificação local (2026-12-18, VM): `dart mcp-server` respondeu ao
`initialize` JSON-RPC como `dart and flutter tooling` v1.2.2, com as
instruções de conexão via Dart Tooling Daemon (DTD) e hot reload.

## Config versionada

- `.mcp.json` — clientes MCP genéricos / Claude Code (stdio).
- `.cursor/mcp.json` — Cursor.

Ambos executam `dart mcp-server` do SDK no PATH. Em máquina com vários
canais Flutter, fixe o binário do SDK do projeto (3.47.7) no lugar de
`dart` para não analisar com o SDK errado. O servidor é experimental
(dart-lang/ai); nomes de ferramentas podem mudar entre SDKs.

## Sessão de hot reload em tablet físico

Regras que continuam valendo: um dono por tablet, lock por aparelho,
nunca `kill-server/connect/disconnect` fora do watchdog, stream/ADB só
em localhost/tailnet.

1. Suba o dono ADB e confirme o aparelho `device`
   (`~/workspace/adb-owner/start.sh` na VM; serial local
   `127.0.0.1:15551` = A, `15552` = B, `15554` = C, `15553` = D).
2. Rode a sessão debug **no flavor `e2e`** (pacote `.e2e`, dados
   próprios). Não use `staging` debug por cima do APK interno
   release-assinado: a assinatura difere e o Android recusa a
   atualização — desinstalar apagaria vínculo/dados do posto.

   ```bash
   flutter run --flavor e2e -d 127.0.0.1:15551 --print-dtd
   ```

   Backend da sessão e2e é o PocketBase local da cadeia
   (`docs/operations/E2E_CHAIN.md`), não staging/produção.
3. O app debug se registra no DTD automaticamente. O agente conecta
   pela ferramenta `dtd` (`listDtdUris` → `connect`) e passa a usar
   `hot_reload`/`hot_restart`, widget tree e erros runtime sem novo APK.
4. Validação final continua sendo build completo: workflow
   `release-apk` (interno) + OTA MDM + roteiro de campo. Hot reload
   não prova assinatura, flavor, migration nem sync.

## Mock de GPS (sem mudança nesta fase)

- Lógica de transecto/área: injetar coordenadas sintéticas em memória
  atrás da fonte de localização existente (`geolocator`), em teste.
- Chip/permissão real: `MockLocationProvider` via broadcast ADB só em
  build debug/staging, como já desenhado — nunca em produção.
- Patrol (fase 2) cobre o diálogo nativo de permissão quando isso
  virar gate de teste.

## Limites honestos

- Hot reload não aplica mudança em código nativo, `pubspec.yaml`,
  assets novos nem inicialização global — nesses casos, hot restart
  ou rebuild.
- DTD/VM service só em debug/profile; APK interno de campo não aceita
  hot reload.
- Nada aqui foi validado em tablet nesta entrega: config + handshake
  do servidor conferidos; sessão `flutter run` no aparelho é o próximo
  passo com o dono do tablet.
