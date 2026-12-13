#!/usr/bin/env bash
# Tablet físico ↔ PocketBase LOCAL de teste pelo cabo USB (adb reverse).
#
# Só toca no pacote do flavor e2e (br.gov.to.jalapao.jalapao_monitor.e2e):
# o app de campo instalado no mesmo tablet (pacote sem sufixo) não é
# instalado, limpo, parado nem desinstalado por este script. Executar em
# tablet de campo exige autorização própria (AGENTS.md).
#
# Uso:
#   tooling/e2e-chain/tablet.sh dispositivos
#   tooling/e2e-chain/tablet.sh build                 # APK e2e (PB = 127.0.0.1:8090)
#   tooling/e2e-chain/tablet.sh instalar  [serial]    # instala/atualiza o APK e2e
#   tooling/e2e-chain/tablet.sh conectar  [serial]    # adb reverse 8090 (+ hub 3101)
#   tooling/e2e-chain/tablet.sh rede-off  [serial]    # derruba o caminho até o PB
#   tooling/e2e-chain/tablet.sh rede-on   [serial]    # restaura o caminho até o PB
#   tooling/e2e-chain/tablet.sh abrir     [serial]    # abre o app e2e
#   tooling/e2e-chain/tablet.sh limpar    [serial]    # zera Hive/estado SÓ do app e2e
#   tooling/e2e-chain/tablet.sh hora      [serial]    # relógio do tablet x BRT da máquina
#   tooling/e2e-chain/tablet.sh estado    [serial]    # reverses ativos + pacote e2e
#
# Com mais de um tablet no cabo, informe o serial (ou ANDROID_SERIAL).
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
PKG="br.gov.to.jalapao.jalapao_monitor.e2e"
PB_PORT="${E2E_PB_PORT:-8090}"
HUB_PORT="${E2E_PORT:-3101}"
APK="$ROOT/build/app/outputs/flutter-apk/app-e2e-release.apk"

die() { echo "[e2e-tablet] ERRO: $*" >&2; exit 1; }
log() { echo "[e2e-tablet] $*"; }

ADB_ARGS=()
use_serial() {
  local s="${1:-${ANDROID_SERIAL:-}}"
  command -v adb >/dev/null || die "adb não encontrado (Android platform-tools)"
  if [ -z "$s" ]; then
    local n; n=$(adb devices | awk 'NR>1 && $2=="device"' | wc -l)
    [ "$n" = 1 ] || die "$n dispositivos conectados — informe o serial (tablet.sh dispositivos)"
  else
    ADB_ARGS=(-s "$s")
  fi
}
adbx() { adb "${ADB_ARGS[@]}" "$@"; }

reverse_on() {
  adbx reverse "tcp:${PB_PORT}" "tcp:${PB_PORT}" >/dev/null
  # Hub local (opcional): abre /fila e /atrativos no navegador do próprio tablet.
  adbx reverse "tcp:${HUB_PORT}" "tcp:${HUB_PORT}" >/dev/null
}

cmd="${1:-}"; shift || true
case "$cmd" in
  dispositivos)
    adb devices -l ;;
  build)
    command -v flutter >/dev/null || die "flutter não encontrado"
    cd "$ROOT"
    # Endpoints do build e2e (sem segredo): PB local; pay-api em porta sem
    # servidor (degrada para offline em vez de cair na produção, que é o
    # default do código); QR da fila aponta para o hub local.
    flutter build apk --release --flavor e2e --dart-define-from-file="$HERE/app-e2e.json"
    log "APK: $APK" ;;
  instalar)
    use_serial "${1:-}"
    [ -f "$APK" ] || die "APK e2e não encontrado — rode 'tablet.sh build' antes"
    # Confere o pacote dentro do APK antes de instalar: nunca o app de campo.
    if command -v aapt >/dev/null; then
      got=$(aapt dump badging "$APK" | sed -n "s/^package: name='\([^']*\)'.*/\1/p")
      [ "$got" = "$PKG" ] || die "APK é do pacote '$got', esperado '$PKG'"
    fi
    adbx install -r "$APK"
    log "instalado $PKG (o app de campo, se houver, não foi tocado)" ;;
  conectar)
    use_serial "${1:-}"
    curl -sf "http://127.0.0.1:${PB_PORT}/api/health" >/dev/null \
      || die "PB local fora do ar em 127.0.0.1:${PB_PORT} — rode 'pb-local.sh up base' antes"
    reverse_on
    adbx reverse --list
    log "tablet → 127.0.0.1:${PB_PORT} chega ao PB local pelo cabo" ;;
  rede-off)
    use_serial "${1:-}"
    adbx reverse --remove "tcp:${PB_PORT}" 2>/dev/null || true
    log "caminho até o PB removido: o app e2e fica sem servidor (Wi-Fi do tablet intacto)" ;;
  rede-on)
    use_serial "${1:-}"
    reverse_on
    log "caminho até o PB restaurado — o próximo ciclo de sync (≤30 s) deve enviar a outbox" ;;
  abrir)
    use_serial "${1:-}"
    adbx shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 >/dev/null
    log "app e2e aberto" ;;
  limpar)
    use_serial "${1:-}"
    adbx shell pm list packages | grep -qx "package:${PKG}" || die "$PKG não está instalado"
    adbx shell pm clear "$PKG"
    log "estado local do app e2e zerado (Hive, preferências, secure storage)" ;;
  hora)
    use_serial "${1:-}"
    echo "tablet: $(adbx shell date '+%Y-%m-%d %H:%M:%S %Z' | tr -d '\r')"
    echo "BRT:    $(TZ=America/Sao_Paulo date '+%Y-%m-%d %H:%M:%S %Z')" ;;
  estado)
    use_serial "${1:-}"
    adbx reverse --list || true
    adbx shell pm list packages | grep "jalapao_monitor" || log "nenhum pacote jalapao_monitor" ;;
  *)
    sed -n '2,24p' "$0"; exit 2 ;;
esac
