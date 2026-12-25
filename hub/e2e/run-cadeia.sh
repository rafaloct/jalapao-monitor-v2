#!/usr/bin/env bash
# E2E da cadeia (parte Hub): sobe o PocketBase LOCAL de teste com o schema
# real (ops/pocketbase/pb_migrations) e o cenário sintético "situacao",
# builda o hub apontando para ele e roda hub/e2e/cadeia.spec.ts.
# Uso: (cd hub && bash e2e/run-cadeia.sh [args do playwright])
#      (cd hub && bash e2e/run-cadeia.sh --servir)
#        → só builda e serve o hub em 127.0.0.1:3101 contra o PB local JÁ no
#          ar, sem resemear: conferência manual dos roteiros do tablet.
#
# Nunca aponta para produção: o PB é sempre 127.0.0.1 e o seed recusa
# qualquer host que não seja loopback. Roteiro completo em
# docs/operations/E2E_CHAIN.md.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$(cd .. && pwd)"
PB_SH="$ROOT/tooling/e2e-chain/pb-local.sh"
export E2E_PB_PORT="${E2E_PB_PORT:-8090}"
PORT="${E2E_PORT:-3101}"
export E2E_PB_URL="http://127.0.0.1:${E2E_PB_PORT}"
export NEXT_PUBLIC_PB_URL="$E2E_PB_URL"
export E2E_CHAIN=1
LOG="$ROOT/tooling/e2e-chain/.cache"
mkdir -p "$LOG"

if curl -s -o /dev/null "http://127.0.0.1:${PORT}/"; then
  echo "porta ${PORT} já está em uso — encerre o servidor anterior" >&2; exit 1
fi

if [ "${1:-}" = "--servir" ]; then
  bash "$PB_SH" status >/dev/null || { echo "PB local fora do ar — rode tooling/e2e-chain/pb-local.sh up <cenário>" >&2; exit 1; }
  node node_modules/next/dist/bin/next build >"$LOG/hub-build.log" 2>&1 || { tail -30 "$LOG/hub-build.log"; exit 1; }
  echo "hub em http://127.0.0.1:${PORT} lendo ${E2E_PB_URL} (Ctrl+C encerra)"
  exec node node_modules/next/dist/bin/next start -p "$PORT" -H 127.0.0.1
fi

# Senha efêmera do gestor sintético local: gerada aqui e exportada para o
# seed (pb-local.sh) e o Playwright usarem o mesmo valor. Nunca literal
# versionado nem a senha de staging (docs/security/CREDENTIAL_TRANSITION.md §6).
if [ -z "${E2E_MANAGER_PASSWORD:-}" ] && [ -z "${TEST_GESTOR_PASSWORD:-}" ]; then
  E2E_MANAGER_PASSWORD="$(openssl rand -hex 18 2>/dev/null || head -c 18 /dev/urandom | od -An -tx1 | tr -d ' \n')"
  export E2E_MANAGER_PASSWORD
fi

# Leitura anônima fechada (SEC-3): como em produção, o servidor do Hub lê com
# conta de serviço. Aqui é o gestor sintético do PB local.
export PB_SERVICE_EMAIL="$(node -e "import('$ROOT/tooling/e2e-chain/fixtures.mjs').then((m) => console.log(m.USERS[0].email))")"
export PB_SERVICE_PASSWORD="${E2E_MANAGER_PASSWORD:-$TEST_GESTOR_PASSWORD}"

# E2E_KEEP_PB=1 reaproveita um PB local já no ar (só resemeia).
if [ "${E2E_KEEP_PB:-0}" = 1 ] && bash "$PB_SH" status >/dev/null 2>&1; then
  bash "$PB_SH" seed situacao
else
  bash "$PB_SH" up situacao
fi
trap 'kill ${HUB:-} 2>/dev/null || true; [ "${E2E_KEEP_PB:-0}" = 1 ] || bash "$PB_SH" down' EXIT

# Sempre rebuilda: NEXT_PUBLIC_PB_URL é build-time e um .next feito para o
# mock (8099) ou outro ambiente faria os testes lerem o servidor errado.
node node_modules/next/dist/bin/next build >"$LOG/hub-build.log" 2>&1 || { tail -30 "$LOG/hub-build.log"; exit 1; }
node node_modules/next/dist/bin/next start -p "$PORT" -H 127.0.0.1 >"$LOG/hub-start.log" 2>&1 & HUB=$!
for _ in $(seq 1 60); do curl -sf "http://127.0.0.1:${PORT}/fila" >/dev/null && break; sleep 1; done
E2E_BASE_URL="http://127.0.0.1:${PORT}" npx playwright test "$@"
