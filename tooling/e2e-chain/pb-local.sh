#!/usr/bin/env bash
# PocketBase LOCAL de teste para o e2e da cadeia tablet → PB → Hub.
#
# - Binário oficial da MESMA versão da imagem de produção
#   (ops/dokploy/pocketbase.Dockerfile), baixado do GitHub Releases e
#   conferido contra o checksums.txt publicado no release.
# - Schema = ops/pocketbase/pb_migrations (as mesmas migrations do deploy).
# - Dados 100% sintéticos (seed.mjs). Nada é lido de produção.
# - Escuta só em 127.0.0.1: os tablets chegam pelo cabo (adb reverse).
#
# Uso:
#   tooling/e2e-chain/pb-local.sh up [base|tablet|situacao]   # apaga, migra, semeia, sobe
#   tooling/e2e-chain/pb-local.sh seed [base|tablet|situacao] # resemeia o PB no ar
#   tooling/e2e-chain/pb-local.sh pausar    # derruba o servidor, preserva os dados
#   tooling/e2e-chain/pb-local.sh retomar   # volta com os mesmos dados
#   tooling/e2e-chain/pb-local.sh status
#   tooling/e2e-chain/pb-local.sh down
#
# Variáveis: E2E_PB_PORT (8090), E2E_PB_VERSION (lida do Dockerfile),
#            E2E_PB_BIN (binário já baixado, pula o download),
#            E2E_MANAGER_PASSWORD (senha efêmera do gestor local; gerada e
#            impressa por up/seed quando ausente — nunca a de staging).
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
CACHE="$HERE/.cache"
PORT="${E2E_PB_PORT:-8090}"
ADDR="127.0.0.1:${PORT}"
URL="http://${ADDR}"
DATA="$CACHE/pb_data"
LOG="$CACHE/pb.log"
PIDFILE="$CACHE/pb.pid"
MIGRATIONS="$ROOT/ops/pocketbase/pb_migrations"

# Credenciais SINTÉTICAS de um banco descartável (domínio .invalid, RFC 2606).
# Não valem em nenhum outro lugar; repetidas em seed.mjs e no Playwright.
# A senha do gestor sintético NÃO fica aqui: ver seed() abaixo.
export E2E_ADMIN_EMAIL="e2e-admin@example.invalid"
export E2E_ADMIN_PASS="e2e-superuser-sintetico"

log() { echo "[e2e-pb] $*"; }
die() { echo "[e2e-pb] ERRO: $*" >&2; exit 1; }

pb_version() {
  if [ -n "${E2E_PB_VERSION:-}" ]; then echo "$E2E_PB_VERSION"; return; fi
  local v
  v=$(sed -n 's/^FROM pocketbase\/pocketbase:\([0-9.]*\).*/\1/p' "$ROOT/ops/dokploy/pocketbase.Dockerfile")
  [ -n "$v" ] || die "versão do PocketBase não encontrada em ops/dokploy/pocketbase.Dockerfile"
  echo "$v"
}

pb_bin() {
  if [ -n "${E2E_PB_BIN:-}" ]; then echo "$E2E_PB_BIN"; return; fi
  local ver os arch dir zip base
  ver=$(pb_version)
  case "$(uname -s)" in Linux) os=linux ;; Darwin) os=darwin ;; *) die "SO não suportado: $(uname -s)" ;; esac
  case "$(uname -m)" in x86_64|amd64) arch=amd64 ;; aarch64|arm64) arch=arm64 ;; *) die "arquitetura não suportada: $(uname -m)" ;; esac
  dir="$CACHE/pocketbase-${ver}-${os}_${arch}"
  if [ ! -x "$dir/pocketbase" ]; then
    zip="pocketbase_${ver}_${os}_${arch}.zip"
    base="https://github.com/pocketbase/pocketbase/releases/download/v${ver}"
    mkdir -p "$dir.tmp"
    log "baixando $zip (release oficial v${ver})" >&2
    curl -sSfL -o "$dir.tmp/$zip" "$base/$zip"
    curl -sSfL -o "$dir.tmp/checksums.txt" "$base/checksums.txt"
    local want got
    want=$(awk -v f="$zip" '$2==f {print $1}' "$dir.tmp/checksums.txt")
    [ -n "$want" ] || die "$zip ausente do checksums.txt do release"
    if command -v sha256sum >/dev/null; then got=$(sha256sum "$dir.tmp/$zip" | awk '{print $1}')
    else got=$(shasum -a 256 "$dir.tmp/$zip" | awk '{print $1}'); fi
    [ "$want" = "$got" ] || die "checksum não confere para $zip (esperado $want, obtido $got)"
    unzip -q -o "$dir.tmp/$zip" pocketbase -d "$dir.tmp"
    chmod +x "$dir.tmp/pocketbase"
    rm -rf "$dir" && mv "$dir.tmp" "$dir"
  fi
  echo "$dir/pocketbase"
}

running() { [ -f "$PIDFILE" ] && kill -0 "$(cat "$PIDFILE")" 2>/dev/null; }

down() {
  if running; then
    log "encerrando PB (pid $(cat "$PIDFILE"))"
    kill "$(cat "$PIDFILE")" 2>/dev/null || true
    for _ in $(seq 1 20); do running || break; sleep 0.5; done
  fi
  rm -f "$PIDFILE"
}

seed() {
  local cenario="${1:-situacao}"
  # Senha do gestor sintético local: efêmera gerada aqui quando o ambiente
  # não traz uma (run-cadeia.sh exporta a dele para o Playwright reusar).
  # Impressa só neste caso, para o login manual no tablet — vale apenas
  # neste PB descartável de loopback; nunca é a senha de staging.
  # Reseed gera outra e o upsert do seed.mjs rotaciona a conta local.
  if [ -z "${E2E_MANAGER_PASSWORD:-}" ] && [ -z "${TEST_GESTOR_PASSWORD:-}" ]; then
    E2E_MANAGER_PASSWORD="$(openssl rand -hex 18 2>/dev/null || head -c 18 /dev/urandom | od -An -tx1 | tr -d ' \n')"
    export E2E_MANAGER_PASSWORD
    log "senha efêmera do gestor local (só este PB): $E2E_MANAGER_PASSWORD"
  fi
  E2E_PB_URL="$URL" node "$HERE/seed.mjs" "$cenario"
}

up() {
  local cenario="${1:-situacao}"
  command -v node >/dev/null || die "node (>=18) é necessário para semear"
  command -v unzip >/dev/null || die "unzip é necessário para extrair o binário"
  local bin; bin=$(pb_bin)
  down
  # Porta ocupada por outro processo = risco de semear/testar o servidor errado.
  if curl -s -o /dev/null "$URL/api/health"; then
    die "porta $PORT já responde (outro PocketBase?). Encerre-o ou use E2E_PB_PORT."
  fi
  rm -rf "$DATA"; mkdir -p "$DATA"
  log "PocketBase $("$bin" --version 2>/dev/null | awk '{print $NF}') — migrations de ops/pocketbase/pb_migrations"
  "$bin" migrate up --dir="$DATA" --migrationsDir="$MIGRATIONS" >"$CACHE/migrate.log" 2>&1 \
    || { cat "$CACHE/migrate.log"; die "migrate up falhou"; }
  "$bin" superuser upsert "$E2E_ADMIN_EMAIL" "$E2E_ADMIN_PASS" --dir="$DATA" >/dev/null
  "$bin" serve --http="$ADDR" --dir="$DATA" --migrationsDir="$MIGRATIONS" >"$LOG" 2>&1 &
  echo $! >"$PIDFILE"
  for i in $(seq 1 40); do
    curl -sf "$URL/api/health" >/dev/null 2>&1 && break
    sleep 0.5
    [ "$i" = 40 ] && { tail -30 "$LOG"; die "PB não respondeu em $URL"; }
  done
  log "no ar em $URL (pid $(cat "$PIDFILE"), log $LOG)"
  seed "$cenario"
  log "painel admin local: $URL/_/  ($E2E_ADMIN_EMAIL / $E2E_ADMIN_PASS — sintético)"
}

# Para o servidor SEM apagar dados (servidor fora do ar, roteiro N-05);
# `retomar` volta com o mesmo pb_data.
retomar() {
  running && { log "já está no ar"; return; }
  [ -d "$DATA" ] || die "sem dados — rode 'up' antes"
  local bin; bin=$(pb_bin)
  "$bin" serve --http="$ADDR" --dir="$DATA" --migrationsDir="$MIGRATIONS" >>"$LOG" 2>&1 &
  echo $! >"$PIDFILE"
  for _ in $(seq 1 40); do curl -sf "$URL/api/health" >/dev/null 2>&1 && break; sleep 0.5; done
  log "retomado em $URL (mesmos dados)"
}

status() {
  if running && curl -sf "$URL/api/health" >/dev/null; then
    log "no ar em $URL (pid $(cat "$PIDFILE"))"
  else
    log "fora do ar"; return 1
  fi
}

mkdir -p "$CACHE"
case "${1:-}" in
  up) up "${2:-situacao}" ;;
  seed) running || die "PB local não está no ar — rode 'up' antes"; seed "${2:-situacao}" ;;
  down) down ;;
  pausar) down; log "fora do ar (dados preservados — 'retomar' volta)" ;;
  retomar) retomar ;;
  status) status ;;
  bin) pb_bin ;;
  *) sed -n '2,22p' "$0"; exit 2 ;;
esac
