#!/usr/bin/env bash
# Testes do wrapper de campo sem tocar tablet (dry-run + validações).
set -euo pipefail
cd "$(dirname "$0")/.."

fail=0
check() {
  local name="$1"; shift
  if "$@"; then echo "ok - $name"; else echo "FALHOU - $name"; fail=1; fi
}

out="$(scripts/run_field_test.sh --dry-run --device B --lat -10.5469 --lon -46.4211)"
check "dry-run mock GPS B" grep -q "MockLocationReceiver" <<<"$out"
check "dry-run serial B" grep -q "127.0.0.1:15552" <<<"$out"
check "dry-run sem connect/kill" bash -c '! grep -Eq "kill-server|adb connect" <<<"$1"' _ "$out"

out="$(scripts/run_field_test.sh --dry-run --device A --offline --test integration_test/campo_test.dart)"
check "dry-run offline+teste A" grep -q "svc wifi disable" <<<"$out"
check "dry-run flutter staging" grep -q "flutter test integration_test/campo_test.dart -d 127.0.0.1:15551 --flavor staging" <<<"$out"

check "recusa pacote produção" bash -c \
  '! scripts/run_field_test.sh --dry-run --device B --package br.gov.to.jalapao.jalapao_monitor --lat 0 --lon 0 2>/dev/null'
check "recusa lat inválida" bash -c \
  '! scripts/run_field_test.sh --dry-run --device B --lat -91 --lon 0 2>/dev/null'
check "recusa lon inválida" bash -c \
  '! scripts/run_field_test.sh --dry-run --device B --lat 0 --lon 181 2>/dev/null'
check "recusa device inválido" bash -c \
  '! scripts/run_field_test.sh --dry-run --device Z --lat 0 --lon 0 2>/dev/null'
check "clear-gps dry-run" bash -c \
  'scripts/run_field_test.sh --dry-run --device C --clear-gps | grep -q "clear true"'

exit "$fail"
