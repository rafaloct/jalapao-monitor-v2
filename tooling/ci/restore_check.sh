#!/usr/bin/env bash
# restore_check.sh — verificacao pos-restore de pb_data (restore drill).
#
# Imprime uma linha PASS/FAIL/SKIP por verificacao e um resumo final; exit 0
# somente se nao houver FAIL. Uso tipico apos restaurar um backup do
# PocketBase (ver docs/operations/DOKPLOY_RUNBOOK.md §5.3/§5.4):
#
#   PB_URL=https://pb-jalapao-staging... \
#   PB_ADMIN_EMAIL=... PB_ADMIN_PASSWORD=... \
#   EXPECT_COUNTS="places=5,visits=131,place_visits=207" \
#   EXPECT_SUPERUSER_ABSENT=drill-marker@example.invalid \
#   ./tooling/ci/restore_check.sh
#
# Verificacoes:
#   health      GET $PB_URL/api/health → HTTP 200 + "API is healthy" (sempre)
#   su-auth     POST _superusers/auth-with-password (so com PB_ADMIN_*)
#   backups     GET /api/backups tem >= EXPECT_BACKUP_MIN itens (com auth)
#   count:<col> totalItems da collection == valor em EXPECT_COUNTS (com auth)
#   su-absent   email em EXPECT_SUPERUSER_ABSENT fora de _superusers (com auth)
#   su-present  email em EXPECT_SUPERUSER_PRESENT dentro de _superusers (com auth)
#
# Sem PB_ADMIN_EMAIL/PASSWORD as verificacoes autenticadas sao SKIP —
# o health check sozinho nao prova que o restore trouxe o estado certo.
# Senhas SOMENTE via variavel de ambiente, nunca em argv.
set -u

PB_URL="${PB_URL:-https://pb-jalapao-staging.ipexdesenvolvimento.cloud}"
PB_URL="${PB_URL%/}"
TIMEOUT="${RESTORE_CHECK_TIMEOUT:-15}"
EXPECT_COUNTS="${EXPECT_COUNTS:-}"
EXPECT_BACKUP_MIN="${EXPECT_BACKUP_MIN:-1}"
EXPECT_SUPERUSER_ABSENT="${EXPECT_SUPERUSER_ABSENT:-}"
EXPECT_SUPERUSER_PRESENT="${EXPECT_SUPERUSER_PRESENT:-}"

TMP_BODY="$(mktemp)" || { echo "ERRO: mktemp falhou" >&2; exit 2; }
trap 'rm -f "$TMP_BODY"' EXIT

PASS=0
FAIL=0
SKIP=0

pass() { printf '[PASS] %-22s %s\n' "$1" "$2"; PASS=$((PASS+1)); }
fail() { printf '[FAIL] %-22s %s\n' "$1" "$2"; FAIL=$((FAIL+1)); }
skip() { printf '[SKIP] %-22s %s\n' "$1" "$2"; SKIP=$((SKIP+1)); }

# json_field <campo-numero> — extrai "campo":<num> do corpo lido em TMP_BODY
json_num() { sed -n "s/.*\"$1\":\([0-9][0-9]*\).*/\1/p" "$TMP_BODY" | head -1; }

echo "== restore_check em ${PB_URL} (timeout ${TIMEOUT}s/request) =="

# --- 1) health -----------------------------------------------------------
code=$(curl -sS --max-time "$TIMEOUT" -o "$TMP_BODY" -w '%{http_code}' \
  "$PB_URL/api/health" 2>/dev/null)
if [ "$code" = "200" ] && grep -q "API is healthy" "$TMP_BODY"; then
  pass "health" "$PB_URL/api/health → HTTP 200"
else
  fail "health" "$PB_URL/api/health → HTTP ${code:-000} (esperado 200 + healthy)"
fi

# --- 2) auth de superuser (gate das verificacoes profundas) ---------------
TOKEN=""
if [ -z "${PB_ADMIN_EMAIL:-}" ] || [ -z "${PB_ADMIN_PASSWORD:-}" ]; then
  skip "su-auth" "PB_ADMIN_EMAIL/PASSWORD nao definidos — checks autenticados pulados"
else
  code=$(curl -sS --max-time "$TIMEOUT" -o "$TMP_BODY" -w '%{http_code}' \
    "$PB_URL/api/collections/_superusers/auth-with-password" \
    -H 'Content-Type: application/json' \
    -d "{\"identity\":\"$PB_ADMIN_EMAIL\",\"password\":\"$PB_ADMIN_PASSWORD\"}" 2>/dev/null)
  if [ "$code" = "200" ]; then
    TOKEN=$(sed -n 's/.*"token":"\([^"]*\)".*/\1/p' "$TMP_BODY" | head -1)
  fi
  if [ -n "$TOKEN" ]; then
    pass "su-auth" "$PB_ADMIN_EMAIL autenticou pos-restore"
  else
    fail "su-auth" "$PB_ADMIN_EMAIL → HTTP ${code:-000} (credencial invalida ou conta ausente?)"
  fi
fi

if [ -z "$TOKEN" ]; then
  for c in backups counts su-absent su-present; do
    skip "$c" "requer superuser autenticado"
  done
else
  # --- 3) backups listados (artefato restauravel existe) ------------------
  code=$(curl -sS --max-time "$TIMEOUT" -o "$TMP_BODY" -w '%{http_code}' \
    "$PB_URL/api/backups" -H "Authorization: $TOKEN" 2>/dev/null)
  nbackups=$(grep -o '"key"' "$TMP_BODY" | wc -l | tr -d ' ')
  if [ "$code" = "200" ] && [ "$nbackups" -ge "$EXPECT_BACKUP_MIN" ]; then
    pass "backups" "$nbackups zip(s) em pb_data/backups (min $EXPECT_BACKUP_MIN)"
  else
    fail "backups" "HTTP $code, $nbackups zip(s) (esperado >= $EXPECT_BACKUP_MIN)"
  fi

  # --- 4) contagens por collection (EXPECT_COUNTS="col=N,col2=N2") --------
  if [ -z "$EXPECT_COUNTS" ]; then
    skip "counts" "EXPECT_COUNTS nao definido"
  else
    OLDIFS=$IFS; IFS=','
    for pair in $EXPECT_COUNTS; do
      IFS=$OLDIFS
      col="${pair%%=*}"; want="${pair##*=}"
      code=$(curl -sS --max-time "$TIMEOUT" -o "$TMP_BODY" -w '%{http_code}' \
        "$PB_URL/api/collections/$col/records?perPage=1" \
        -H "Authorization: $TOKEN" 2>/dev/null)
      got=$(json_num totalItems)
      if [ "$code" = "200" ] && [ "$got" = "$want" ]; then
        pass "count:$col" "totalItems=$got"
      else
        fail "count:$col" "HTTP $code totalItems=${got:-?} (esperado $want)"
      fi
    done
    IFS=$OLDIFS
  fi

  # --- 5) superuser ausente/presente --------------------------------------
  if [ -n "$EXPECT_SUPERUSER_ABSENT" ] || [ -n "$EXPECT_SUPERUSER_PRESENT" ]; then
    code=$(curl -sS --max-time "$TIMEOUT" -o "$TMP_BODY" -w '%{http_code}' \
      "$PB_URL/api/collections/_superusers/records?perPage=100" \
      -H "Authorization: $TOKEN" 2>/dev/null)
    if [ "$code" != "200" ]; then
      fail "su-list" "HTTP $code ao listar _superusers"
    else
      if [ -n "$EXPECT_SUPERUSER_ABSENT" ]; then
        if grep -q "$EXPECT_SUPERUSER_ABSENT" "$TMP_BODY"; then
          fail "su-absent" "$EXPECT_SUPERUSER_ABSENT AINDA presente — restore nao reverteu?"
        else
          pass "su-absent" "$EXPECT_SUPERUSER_ABSENT ausente (mutacao revertida)"
        fi
      fi
      if [ -n "$EXPECT_SUPERUSER_PRESENT" ]; then
        if grep -q "$EXPECT_SUPERUSER_PRESENT" "$TMP_BODY"; then
          pass "su-present" "$EXPECT_SUPERUSER_PRESENT presente"
        else
          fail "su-present" "$EXPECT_SUPERUSER_PRESENT ausente"
        fi
      fi
    fi
  fi
fi

echo "----------------------------------------"
echo "resumo: $PASS PASS, $FAIL FAIL, $SKIP SKIP"
[ "$FAIL" -eq 0 ]
