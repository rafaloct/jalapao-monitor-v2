#!/usr/bin/env bash
# Maestro local/self-hosted nos tablets físicos (#383).
#
# Um dono por tablet: usa o mesmo lock do ADB dono único
# (~/workspace/adb-owner/locks/<DEV>.lock) e o serial já conectado.
# Nunca roda adb kill-server/connect/disconnect/tcpip/pair.
# Somente pacote .staging e fluxos somente leitura por padrão.
#
# Uso:
#   bash scripts/run_maestro_local.sh --device B
#   bash scripts/run_maestro_local.sh --device A --flow .maestro/operator_navigation.yaml
#   bash scripts/run_maestro_local.sh --device B --dry-run
set -euo pipefail

DEVICE="B"
FLOW=".maestro/operator_home_sync.yaml"
PACKAGE="br.gov.to.jalapao.jalapao_monitor.staging"
DRY_RUN=0
LOCK_WAIT="${FIELD_LOCK_WAIT:-180}"
ADB_OWNER_DIR="${ADB_OWNER_DIR:-$HOME/workspace/adb-owner}"
ADB_BIN="${ADB_BIN:-$HOME/workspace/tools/platform-tools/adb}"
MAESTRO_BIN="${MAESTRO_BIN:-maestro}"
ARTIFACT_DIR="${FIELD_ARTIFACT_DIR:-artifacts/field/maestro}"

while [ $# -gt 0 ]; do
  case "$1" in
    --device) DEVICE="$2"; shift 2 ;;
    --flow) FLOW="$2"; shift 2 ;;
    --package) PACKAGE="$2"; shift 2 ;;
    --dry-run) DRY_RUN=1; shift ;;
    -h|--help) sed -n '2,16p' "$0"; exit 0 ;;
    *) echo "argumento desconhecido: $1" >&2; exit 2 ;;
  esac
done

case "$DEVICE" in
  A) PORT=15551 ;;
  B) PORT=15552 ;;
  D) PORT=15553 ;;
  C) PORT=15554 ;;
  *) echo "device inválido: $DEVICE (use A|B|C|D)" >&2; exit 2 ;;
esac
SERIAL="127.0.0.1:$PORT"

case "$PACKAGE" in
  *.staging) ;;
  *) echo "recusado: Maestro de campo só no pacote .staging (recebido: $PACKAGE)" >&2; exit 2 ;;
esac

if [ ! -f "$FLOW" ]; then
  echo "fluxo não encontrado: $FLOW" >&2
  exit 2
fi

STAMP="$(date +%Y%m%d-%H%M%S)"
OUT_DIR="$ARTIFACT_DIR/$DEVICE-$STAMP"

capture_evidence() {
  local label="$1"
  if [ "$DRY_RUN" -eq 1 ]; then
    echo "+ evidência $label -> $OUT_DIR/$label.{png,xml}"
    return 0
  fi
  mkdir -p "$OUT_DIR"
  "$ADB_BIN" -s "$SERIAL" exec-out screencap -p > "$OUT_DIR/$label.png" || true
  "$ADB_BIN" -s "$SERIAL" shell uiautomator dump /sdcard/maestro-window.xml >/dev/null 2>&1 || true
  "$ADB_BIN" -s "$SERIAL" exec-out cat /sdcard/maestro-window.xml > "$OUT_DIR/$label.xml" 2>/dev/null || true
  echo "evidência $label: $OUT_DIR/$label.png"
}

main() {
  echo "tablet $DEVICE serial=$SERIAL pacote=$PACKAGE fluxo=$FLOW"
  if [ "$DRY_RUN" -eq 1 ]; then
    echo "+ $MAESTRO_BIN --device $SERIAL test $FLOW"
    capture_evidence antes
    capture_evidence depois
    echo "dry-run Maestro concluído (nenhum toque no aparelho)"
    return 0
  fi

  if ! command -v "$MAESTRO_BIN" >/dev/null 2>&1; then
    echo "Maestro CLI não encontrada (MAESTRO_BIN=$MAESTRO_BIN)." >&2
    echo "Instale a CLI oficial e Java 17+; ver docs/operations/MAESTRO_MCP_LOCAL.md" >&2
    exit 1
  fi
  if ! command -v java >/dev/null 2>&1; then
    echo "Java não encontrado; Maestro 2.x exige Java 17+ com JAVA_HOME." >&2
    exit 1
  fi

  state="$("$ADB_BIN" -s "$SERIAL" get-state 2>/dev/null || echo offline)"
  if [ "$state" != "device" ]; then
    echo "tablet $DEVICE não está 'device' (estado: $state)." >&2
    echo "O watchdog do dono único reconecta; não rode adb connect/kill-server." >&2
    exit 1
  fi
  echo "modelo: $("$ADB_BIN" -s "$SERIAL" shell getprop ro.product.model | tr -d '\r')"
  echo "android: $("$ADB_BIN" -s "$SERIAL" shell getprop ro.build.version.release | tr -d '\r')"
  "$ADB_BIN" -s "$SERIAL" shell dumpsys battery | grep -E 'level:|status:' || true
  "$ADB_BIN" -s "$SERIAL" shell dumpsys package "$PACKAGE" \
    | grep -E 'versionName|versionCode' | head -2 || true

  capture_evidence antes
  mkdir -p "$OUT_DIR"
  "$MAESTRO_BIN" --device "$SERIAL" test "$FLOW" \
    --format junit --output "$OUT_DIR/junit.xml"
  capture_evidence depois
  echo "Maestro tablet $DEVICE concluído: $OUT_DIR"
}

if [ "$DRY_RUN" -eq 1 ]; then
  main
  exit 0
fi

LOCK_DIR="$ADB_OWNER_DIR/locks"
mkdir -p "$LOCK_DIR"
exec 200>"$LOCK_DIR/$DEVICE.lock"
if ! flock -w "$LOCK_WAIT" 200; then
  echo "timeout (${LOCK_WAIT}s) aguardando tablet $DEVICE — outra sessão em uso" >&2
  exit 1
fi
main
