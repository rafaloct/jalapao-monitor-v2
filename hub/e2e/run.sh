#!/usr/bin/env bash
# Sobe o PocketBase falso, builda o hub apontando para ele, sobe o hub e roda
# os testes de navegador. Uso: (cd hub && bash e2e/run.sh [args do playwright])
set -euo pipefail
cd "$(dirname "$0")/.."
export MOCK_PB_PORT="${MOCK_PB_PORT:-8099}"
PORT="${E2E_PORT:-3100}"
export NEXT_PUBLIC_PB_URL="http://127.0.0.1:${MOCK_PB_PORT}"
LOG="${TMPDIR:-/tmp}"

# Porta ocupada = servidor de outra rodada: os testes falariam com o build
# errado e passariam por engano.
for p in "$PORT" "$MOCK_PB_PORT"; do
  if curl -s -o /dev/null "http://127.0.0.1:${p}/"; then
    echo "porta ${p} já está em uso — encerre o servidor anterior" >&2; exit 1
  fi
done

node e2e/mock-pb.mjs & MOCK=$!
# node direto (sem npx): o PID é o do servidor e o kill o encerra de fato.
trap 'kill $MOCK ${HUB:-} 2>/dev/null || true' EXIT
node node_modules/next/dist/bin/next build >"$LOG/e2e-build.log" 2>&1 || { tail -30 "$LOG/e2e-build.log"; exit 1; }
node node_modules/next/dist/bin/next start -p "$PORT" -H 127.0.0.1 >"$LOG/e2e-start.log" 2>&1 & HUB=$!
for _ in $(seq 1 60); do curl -sf "http://127.0.0.1:${PORT}/fila" >/dev/null && break; sleep 1; done
E2E_BASE_URL="http://127.0.0.1:${PORT}" npx playwright test "$@"
