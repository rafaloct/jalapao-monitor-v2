#!/usr/bin/env bash
# Wrapper único de teste de campo em tablet físico (Jalapão Monitor).
#
# Arquitetura (dono único do ADB):
# - A conexão com cada tablet pertence ao dono único (na VM Muse:
#   ~/workspace/adb-owner — forwarder 127.0.0.1:15551..15554 -> tailnet:5555
#   + watchdog). Este script NUNCA roda adb kill-server/connect/disconnect/
#   tcpip/pair; ele só usa o serial já conectado.
# - Um flock por aparelho serializa a SESSÃO inteira: dois agentes não
#   tocam o mesmo tablet ao mesmo tempo; aparelhos diferentes rodam em
#   paralelo (locks distintos).
# - Mock GPS só no pacote .staging (MockLocationReceiver do flavor staging).
#   Pacote de produção é recusado.
# - Rede cortada com --offline é restaurada no fim, mesmo em falha (trap).
# - Evidência: screenshot + árvore de acessibilidade antes/depois em
#   artifacts/field/ (fora do git).
#
# Uso:
#   scripts/run_field_test.sh --device B --lat -10.5469 --lon -46.4211
#   scripts/run_field_test.sh --device A --offline \
#       --test integration_test/campo_test.dart
#   scripts/run_field_test.sh --device B --clear-gps
#   scripts/run_field_test.sh --dry-run --device C --lat -10.5 --lon -46.4
set -euo pipefail

DEVICE="B"
LAT=""
LON=""
ACC="3.5"
ALT=""
CLEAR_GPS=0
OFFLINE=0
TEST_TARGET=""
PACKAGE="br.gov.to.jalapao.jalapao_monitor.staging"
DRY_RUN=0
SCREENSHOT=1
LOCK_WAIT="${FIELD_LOCK_WAIT:-180}"
ADB_OWNER_DIR="${ADB_OWNER_DIR:-$HOME/workspace/adb-owner}"
ADB_BIN="${ADB_BIN:-$HOME/workspace/tools/platform-tools/adb}"
ARTIFACT_DIR="${FIELD_ARTIFACT_DIR:-artifacts/field}"

usage() {
  sed -n '2,30p' "$0"
}

while [ $# -gt 0 ]; do
  case "$1" in
    --device) DEVICE="$2"; shift 2 ;;
    --lat) LAT="$2"; shift 2 ;;
    --lon) LON="$2"; shift 2 ;;
    --acc) ACC="$2"; shift 2 ;;
    --alt) ALT="$2"; shift 2 ;;
    --clear-gps) CLEAR_GPS=1; shift ;;
    --offline) OFFLINE=1; shift ;;
    --test) TEST_TARGET="$2"; shift 2 ;;
    --package) PACKAGE="$2"; shift 2 ;;
    --no-screenshot) SCREENSHOT=0; shift ;;
    --dry-run) DRY_RUN=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "argumento desconhecido: $1" >&2; usage >&2; exit 2 ;;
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
  *)
    echo "recusado: mock GPS/campo só no pacote .staging (recebido: $PACKAGE)" >&2
    exit 2
    ;;
esac

if [ "$CLEAR_GPS" -eq 0 ] && { [ -n "$LAT" ] || [ -n "$LON" ]; }; then
  if [ -z "$LAT" ] || [ -z "$LON" ]; then
    echo "--lat e --lon são obrigatórios juntos" >&2
    exit 2
  fi
  awk -v lat="$LAT" -v lon="$LON" -v acc="$ACC" 'BEGIN {
    if (lat < -90 || lat > 90) { print "lat fora de -90..90: " lat > "/dev/stderr"; exit 2 }
    if (lon < -180 || lon > 180) { print "lon fora de -180..180: " lon > "/dev/stderr"; exit 2 }
    if (acc <= 0 || acc > 1000) { print "acc fora de 0..1000: " acc > "/dev/stderr"; exit 2 }
  }'
fi

run() {
  if [ "$DRY_RUN" -eq 1 ]; then
    printf '+ %s\n' "$*"
  else
    "$@"
  fi
}

adb_dev() {
  run "$ADB_BIN" -s "$SERIAL" "$@"
}

STAMP="$(date +%Y%m%d-%H%M%S)"
NETWORK_CUT=0

restore_network() {
  if [ "$NETWORK_CUT" -eq 1 ]; then
    echo "restaurando rede do tablet $DEVICE"
    adb_dev shell svc wifi enable || true
    adb_dev shell svc data enable || true
    NETWORK_CUT=0
  fi
}
trap restore_network EXIT

capture_evidence() {
  local label="$1"
  [ "$SCREENSHOT" -eq 1 ] || return 0
  if [ "$DRY_RUN" -eq 1 ]; then
    echo "+ screenshot/árvore $label -> $ARTIFACT_DIR/$DEVICE-$STAMP-$label.{png,xml}"
    return 0
  fi
  mkdir -p "$ARTIFACT_DIR"
  "$ADB_BIN" -s "$SERIAL" exec-out screencap -p \
    > "$ARTIFACT_DIR/$DEVICE-$STAMP-$label.png" || true
  "$ADB_BIN" -s "$SERIAL" shell uiautomator dump /sdcard/field-window.xml \
    >/dev/null 2>&1 || true
  "$ADB_BIN" -s "$SERIAL" exec-out cat /sdcard/field-window.xml \
    > "$ARTIFACT_DIR/$DEVICE-$STAMP-$label.xml" 2>/dev/null || true
  echo "evidência $label: $ARTIFACT_DIR/$DEVICE-$STAMP-$label.png"
}

main() {
  echo "tablet $DEVICE serial=$SERIAL pacote=$PACKAGE"
  if [ "$DRY_RUN" -eq 0 ]; then
    state="$("$ADB_BIN" -s "$SERIAL" get-state 2>/dev/null || echo offline)"
    if [ "$state" != "device" ]; then
      echo "tablet $DEVICE não está 'device' (estado: $state)." >&2
      echo "O watchdog do dono único reconecta; não rode adb connect/kill-server." >&2
      echo "Se nunca escutou 5555: conectar 1x (USB/depuração sem fio) e o" >&2
      echo "dono roda 'adb tcpip 5555' uma única vez. Ver docs/operations/FIELD_HARNESS.md" >&2
      exit 1
    fi
    echo "modelo: $("$ADB_BIN" -s "$SERIAL" shell getprop ro.product.model | tr -d '\r')"
    echo "android: $("$ADB_BIN" -s "$SERIAL" shell getprop ro.build.version.release | tr -d '\r')"
    "$ADB_BIN" -s "$SERIAL" shell dumpsys battery | grep -E 'level:|status:' || true
    "$ADB_BIN" -s "$SERIAL" shell dumpsys package "$PACKAGE" \
      | grep -E 'versionName|versionCode' | head -2 || true
  fi

  capture_evidence antes

  if [ "$CLEAR_GPS" -eq 1 ]; then
    adb_dev shell am broadcast \
      -n "$PACKAGE/.MockLocationReceiver" \
      -a br.gov.to.jalapao.jalapao_monitor.SIMULAR_GPS_CAMPO \
      --ez clear true
    echo "mock GPS removido no tablet $DEVICE"
  elif [ -n "$LAT" ]; then
    # Autoriza o staging como app de localização fictícia e concede a
    # permissão de localização que o geolocator exige.
    adb_dev shell appops set "$PACKAGE" android:mock_location allow
    adb_dev shell pm grant "$PACKAGE" android.permission.ACCESS_FINE_LOCATION || true
    adb_dev shell pm grant "$PACKAGE" android.permission.ACCESS_COARSE_LOCATION || true
    extra=()
    [ -n "$ALT" ] && extra+=(--ed alt "$ALT")
    adb_dev shell am broadcast \
      -n "$PACKAGE/.MockLocationReceiver" \
      -a br.gov.to.jalapao.jalapao_monitor.SIMULAR_GPS_CAMPO \
      --ed lat "$LAT" --ed lon "$LON" --ef acc "$ACC" "${extra[@]}"
    echo "mock GPS lat=$LAT lon=$LON acc=$ACC no tablet $DEVICE"
  fi

  if [ "$OFFLINE" -eq 1 ]; then
    echo "cortando rede (wifi+dados) — restaura no fim mesmo em falha"
    adb_dev shell svc wifi disable
    adb_dev shell svc data disable || true
    NETWORK_CUT=1
  fi

  if [ -n "$TEST_TARGET" ]; then
    # O serial já conectado é o destino; flutter não deve gerenciar o
    # daemon ADB (nada de kill-server/connect aqui).
    run flutter test "$TEST_TARGET" -d "$SERIAL" --flavor staging
  fi

  capture_evidence depois
  restore_network
  trap - EXIT
  echo "campo tablet $DEVICE concluído"
}

if [ "$DRY_RUN" -eq 1 ]; then
  main
  exit 0
fi

# Lock de sessão por aparelho. Usa o mesmo arquivo de lock do dono único
# (adb-owner/locks/<DEV>.lock) para também serializar contra comandos
# avulsos via ~/workspace/adb-owner/tablet; por isso, dentro da sessão o
# adb é chamado direto no serial (o wrapper tablet tentaria o mesmo lock).
LOCK_DIR="$ADB_OWNER_DIR/locks"
mkdir -p "$LOCK_DIR"
exec 200>"$LOCK_DIR/$DEVICE.lock"
if ! flock -w "$LOCK_WAIT" 200; then
  echo "timeout (${LOCK_WAIT}s) aguardando tablet $DEVICE — outra sessão em uso" >&2
  exit 1
fi
main
