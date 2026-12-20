#!/usr/bin/env bash
# Build do Flutter Web do operador (paridade web — docs/operations/FLUTTER_WEB_PARIDADE.md).
#
# Uso:
#   bash tooling/web/build_web.sh                 # subrota /app/ (triovia.org/app)
#   BASE_HREF=/ bash tooling/web/build_web.sh     # domínio próprio
#   PB_URL=https://... HUB_PUBLIC_URL=https://... bash tooling/web/build_web.sh
#
# Saída: build/web/ (estático; hospedar atrás de HTTPS com fallback SPA
# para index.html dentro da subrota e Content-Type application/wasm).
#
# NUNCA passar PAY_DEVICE_KEY aqui: bundle web é público. O checkout web
# vai pelo proxy autenticado do Hub (/api/payments/operator).
set -euo pipefail
cd "$(dirname "$0")/../.."

BASE_HREF="${BASE_HREF:-/app/}"
PB_URL="${PB_URL:-https://jalapao-pb.ipexdesenvolvimento.cloud}"
HUB_PUBLIC_URL="${HUB_PUBLIC_URL:-https://jalapao.triovia.org}"
FLUTTER="${FLUTTER:-flutter}"

if [ -n "${PAY_DEVICE_KEY:-}" ]; then
  echo "ERRO: PAY_DEVICE_KEY definida — segredo não entra em bundle web." >&2
  exit 1
fi

# Assets do Drift Wasm na versão travada no pubspec.lock (binários fora do
# git; baixados da release oficial do drift).
DRIFT_VERSION="$(awk '/^  drift:/{f=1} f && /version:/{gsub(/"/,"",$2); print $2; exit}' pubspec.lock)"
echo "drift $DRIFT_VERSION — baixando sqlite3.wasm + drift_worker.js"
mkdir -p web
for asset in sqlite3.wasm drift_worker.js; do
  curl -fsSL -o "web/$asset" \
    "https://github.com/simolus3/drift/releases/download/drift-${DRIFT_VERSION}/${asset}"
done

"$FLUTTER" pub get
"$FLUTTER" build web --release \
  --base-href="$BASE_HREF" \
  --dart-define=PB_URL="$PB_URL" \
  --dart-define=HUB_PUBLIC_URL="$HUB_PUBLIC_URL"

echo "OK: build/web (base-href $BASE_HREF)"
ls -la build/web/sqlite3.wasm build/web/drift_worker.js build/web/index.html
