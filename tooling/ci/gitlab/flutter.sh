#!/usr/bin/env bash
# Instala o Flutter pinado (tarball oficial + sha256) e roda os três checks do
# app. Todos rodam mesmo se um falhar; qualquer falha reprova o job.
set -euo pipefail

VERSAO=3.47.7
SHA256=af7455f540df951184c7953fbe3cf884766e7541dacf8571f9f582db03dd6230
ARQUIVO="flutter_linux_${VERSAO}-stable.tar.xz"
URL="https://storage.googleapis.com/flutter_infra_release/releases/stable/linux/${ARQUIVO}"
DOWNLOADS="${DOWNLOADS:-/tmp/flutter}"
SDK_DIR="${SDK_DIR:-/opt/flutter-sdk}"

cd "$(dirname "$0")/../../.."
mkdir -p "$DOWNLOADS" "$SDK_DIR"
confere() { echo "$SHA256  $DOWNLOADS/$ARQUIVO" | sha256sum -c --status; }
if ! confere 2>/dev/null; then
  curl -fsSL --retry 3 -o "$DOWNLOADS/$ARQUIVO" "$URL"
  confere || { echo "sha256 do Flutter não confere" >&2; exit 1; }
fi
tar -xJf "$DOWNLOADS/$ARQUIVO" -C "$SDK_DIR" --no-same-owner
export PATH="$SDK_DIR/flutter/bin:$PATH"
git config --global --add safe.directory "$SDK_DIR/flutter"
git config --global --add safe.directory "$PWD"
flutter config --no-analytics >/dev/null

# Sem o lock íntegro nada do que vem depois é reproduzível.
bash tooling/ci/lock_check.sh

falhas=()
passo() {
  local nome="$1"; shift
  echo "== $nome"
  "$@" || falhas+=("$nome")
}
passo format bash tooling/ci/format_ratchet.sh
passo analyze bash tooling/ci/analyze_ratchet.sh
passo testes flutter test

if [ "${#falhas[@]}" -gt 0 ]; then
  echo "REPROVADO: ${falhas[*]}" >&2
  exit 1
fi
