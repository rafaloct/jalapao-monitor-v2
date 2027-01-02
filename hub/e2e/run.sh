#!/usr/bin/env bash
# Sobe o PocketBase falso, builda o hub apontando para ele, sobe o hub e roda
# os testes de navegador. Uso: (cd hub && bash e2e/run.sh [args do playwright])
set -euo pipefail
cd "$(dirname "$0")/.."
export MOCK_PB_PORT="${MOCK_PB_PORT:-8099}"
PORT="${E2E_PORT:-3100}"
# Segundo hub, mesmo build, com um aviso do INMET vigente (e2e/mock-clima.mjs).
AVISO_PORT="${E2E_AVISO_PORT:-3101}"
export NEXT_PUBLIC_PB_URL="http://127.0.0.1:${MOCK_PB_PORT}"
# Mesmo formato da produção; a resposta do GitHub é falsa (mock-clima.mjs).
export APP_APK_URL="https://github.com/rafaloct/jalapao-monitor-v2/releases/latest/download/jalapao-monitor.apk"
LOG="${TMPDIR:-/tmp}"

# Porta ocupada = servidor de outra rodada: os testes falariam com o build
# errado e passariam por engano.
for p in "$PORT" "$AVISO_PORT" "$MOCK_PB_PORT"; do
  if curl -s -o /dev/null "http://127.0.0.1:${p}/"; then
    echo "porta ${p} já está em uso — encerre o servidor anterior" >&2; exit 1
  fi
done

node e2e/mock-pb.mjs & MOCK=$!
# node direto (sem npx): o PID é o do servidor e o kill o encerra de fato.
trap 'kill $MOCK ${HUB:-} ${HUB_AVISO:-} 2>/dev/null || true' EXIT
node node_modules/next/dist/bin/next build >"$LOG/e2e-build.log" 2>&1 || { tail -30 "$LOG/e2e-build.log"; exit 1; }
node --import ./e2e/mock-clima.mjs node_modules/next/dist/bin/next start -p "$PORT" -H 127.0.0.1 >"$LOG/e2e-start.log" 2>&1 & HUB=$!
E2E_AVISO=1 node --import ./e2e/mock-clima.mjs node_modules/next/dist/bin/next start -p "$AVISO_PORT" -H 127.0.0.1 >"$LOG/e2e-start-aviso.log" 2>&1 & HUB_AVISO=$!
for p in "$PORT" "$AVISO_PORT"; do
  for _ in $(seq 1 60); do curl -sf "http://127.0.0.1:${p}/fila" >/dev/null && break; sleep 1; done
done
E2E_BASE_URL="http://127.0.0.1:${PORT}" E2E_AVISO_URL="http://127.0.0.1:${AVISO_PORT}" npx playwright test "$@"
