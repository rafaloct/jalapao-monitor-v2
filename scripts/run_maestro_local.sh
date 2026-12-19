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
#
# Descoberta dadb estabilizada (#383, provado em A/B reais 2026-12-19):
# 1. JVM precisa -Djava.net.preferIPv4Stack=true: sem isso ela conecta
#    ::ffff:127.0.0.1:5037, a conexão reseta nesta VM e a descoberta
#    volta vazia ("device was requested, but it is not connected").
# 2. Seriais offline (C/D) são isolados por proxy filtrado
#    (scripts/maestro_adb_filter_proxy.py) que expõe só o tablet alvo;
#    o Maestro é redirecionado 5037->proxy só no processo dele via
#    LD_PRELOAD (scripts/maestro_adb_redirect.c). O dono único/watchdog
#    não é tocado: nenhum kill-server/connect/disconnect é executado.
# 3. Instalação do driver via dadb falha neste caminho; instale os APKs
#    do driver uma vez com adb install (prompt USB no Xiaomi) e rode
#    com --no-reinstall-driver (padrão quando o driver já está no tablet).
set -euo pipefail

DEVICE="B"
FLOW=".maestro/operator_home_sync.yaml"
PACKAGE="br.gov.to.jalapao.jalapao_monitor.staging"
DRY_RUN=0
LOCK_WAIT="${FIELD_LOCK_WAIT:-180}"
ADB_OWNER_DIR="${ADB_OWNER_DIR:-$HOME/workspace/adb-owner}"
ADB_BIN="${ADB_BIN:-$HOME/workspace/tools/platform-tools/adb}"
MAESTRO_BIN="${MAESTRO_BIN:-maestro}"
command -v "$MAESTRO_BIN" >/dev/null 2>&1 || MAESTRO_BIN="$HOME/.maestro/bin/maestro"
NO_REINSTALL_DRIVER="${MAESTRO_NO_REINSTALL_DRIVER:-1}"
PROXY_PORT="${MAESTRO_ADB_PROXY_PORT:-15037}"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ARTIFACT_DIR="${FIELD_ARTIFACT_DIR:-artifacts/field/maestro}"

while [ $# -gt 0 ]; do
  case "$1" in
    --device) DEVICE="$2"; shift 2 ;;
    --flow) FLOW="$2"; shift 2 ;;
    --package) PACKAGE="$2"; shift 2 ;;
    --dry-run) DRY_RUN=1; shift ;;
    --no-reinstall-driver) NO_REINSTALL_DRIVER=1; shift ;;
    --reinstall-driver) NO_REINSTALL_DRIVER=0; shift ;;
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
  if [ -z "${JAVA_HOME:-}" ] && [ -d "$HOME/workspace/tools/jdk17" ]; then
    export JAVA_HOME="$HOME/workspace/tools/jdk17"
    export PATH="$JAVA_HOME/bin:$PATH"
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

  # Ambiente provado: IPv4 na JVM (descoberta dadb), UTF-8 (nome do fluxo
  # tem acento; sem isso InvalidPathException) e user.home com a chave
  # ADB já autorizada nos tablets (~/.android/adbkey).
  export LANG="${LANG:-C.UTF-8}" LC_ALL="${LC_ALL:-C.UTF-8}"
  export JAVA_TOOL_OPTIONS="-Duser.home=$HOME -Djava.net.preferIPv4Stack=true -Dfile.encoding=UTF-8 -Dsun.jnu.encoding=UTF-8"
  export MAESTRO_CLI_NO_ANALYTICS=1
  if [ -z "${ANDROID_HOME:-}" ] && [ -d "$HOME/workspace/jalapao-383-maestro/android-sdk" ]; then
    export ANDROID_HOME="$HOME/workspace/jalapao-383-maestro/android-sdk"
    export ANDROID_SDK_ROOT="$ANDROID_HOME"
  fi

  # Proxy filtrado: expõe só $SERIAL ao Maestro, isolando seriais offline.
  python3 -u "$SCRIPT_DIR/maestro_adb_filter_proxy.py" "$SERIAL" "$PROXY_PORT" \
    > "$OUT_DIR/proxy.log" 2>&1 &
  PROXY_PID=$!
  trap 'kill "$PROXY_PID" 2>/dev/null || true' EXIT
  sleep 1
  SHIM="$OUT_DIR/maestro_adb_redirect.so"
  gcc -shared -fPIC -o "$SHIM" "$SCRIPT_DIR/maestro_adb_redirect.c" -ldl

  REINSTALL_FLAG=""
  [ "$NO_REINSTALL_DRIVER" = "1" ] && REINSTALL_FLAG="--no-reinstall-driver"
  set +e
  LD_PRELOAD="$SHIM" MAESTRO_ADB_PROXY_PORT="$PROXY_PORT" \
    "$MAESTRO_BIN" -p android --device "$SERIAL" test $REINSTALL_FLAG "$FLOW" \
    --format junit --output "$OUT_DIR/junit.xml" \
    --debug-output "$OUT_DIR/maestro-debug" --flatten-debug-output
  MAESTRO_RC=$?
  set -e
  kill "$PROXY_PID" 2>/dev/null || true
  trap - EXIT
  capture_evidence depois
  if [ "$MAESTRO_RC" -ne 0 ]; then
    echo "Maestro tablet $DEVICE falhou rc=$MAESTRO_RC: $OUT_DIR" >&2
    exit "$MAESTRO_RC"
  fi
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
