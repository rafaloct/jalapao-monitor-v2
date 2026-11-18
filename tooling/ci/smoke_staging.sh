#!/usr/bin/env bash
# smoke_staging.sh — smoke check pos-deploy dos ambientes staging/producao.
#
# Imprime uma linha PASS/FAIL por endpoint e um resumo final; exit 0 somente
# se TODOS passarem. Uso: ./tooling/ci/smoke_staging.sh (rodar apos deploy
# no Dokploy ou para validar o mapa de ambientes — ENVIRONMENTS.md §1.1).
#
# Cobertura:
#   PB staging    GET <pb-staging>/api/health  → HTTP 200 + corpo "API is healthy"
#   PB producao   GET <pb-prod>/api/health     → idem
#   Hub staging   GET <hub-staging>/           → HTTP 200
#   Hub producao  GET <hub-prod>/              → HTTP 200
#
# Overrides (backend sintetico/local, seed_ci.sh):
#   PB_STAGING_URL PB_PROD_URL HUB_STAGING_URL HUB_PROD_URL SMOKE_TIMEOUT
set -u

PB_STAGING_URL="${PB_STAGING_URL:-https://pb-jalapao-staging.ipexdesenvolvimento.cloud}"
PB_PROD_URL="${PB_PROD_URL:-https://pb-jalapao.ipexdesenvolvimento.cloud}"
HUB_STAGING_URL="${HUB_STAGING_URL:-https://jalapao-staging.ipexdesenvolvimento.cloud}"
HUB_PROD_URL="${HUB_PROD_URL:-https://jalapao.ipexdesenvolvimento.cloud}"
TIMEOUT="${SMOKE_TIMEOUT:-15}"

TMP_BODY="$(mktemp)" || { echo "ERRO: mktemp falhou" >&2; exit 2; }
trap 'rm -f "$TMP_BODY"' EXIT

PASS=0
FAIL=0

# check_endpoint <rotulo> <url> <http_esperado> [padrao-no-corpo]
check_endpoint() {
  local label="$1" url="$2" want="$3" pattern="${4:-}"
  local code rc body detail ok=1

  code=$(curl -sS --max-time "$TIMEOUT" -o "$TMP_BODY" -w '%{http_code}' "$url" 2>/dev/null)
  rc=$?

  if [ $rc -ne 0 ] || [ -z "$code" ] || [ "$code" = "000" ]; then
    printf '[FAIL] %-12s %-72s curl rc=%s\n' "$label" "$url" "$rc"
    FAIL=$((FAIL+1))
    return
  fi

  body=$(cat "$TMP_BODY")
  if [ "$code" != "$want" ]; then
    ok=0
    detail="HTTP $code (esperado $want)"
  elif [ -n "$pattern" ] && ! printf '%s' "$body" | grep -qi "$pattern"; then
    ok=0
    detail="HTTP $code mas corpo sem /$pattern/"
  else
    detail="HTTP $code"
  fi

  if [ $ok -eq 1 ]; then
    printf '[PASS] %-12s %-72s %s\n' "$label" "$url" "$detail"
    PASS=$((PASS+1))
  else
    printf '[FAIL] %-12s %-72s %s\n' "$label" "$url" "$detail"
    FAIL=$((FAIL+1))
  fi
}

echo "== smoke staging/producao (timeout ${TIMEOUT}s/request) =="
check_endpoint "pb-staging"  "${PB_STAGING_URL%/}/api/health" 200 "API is healthy"
check_endpoint "pb-prod"     "${PB_PROD_URL%/}/api/health"    200 "API is healthy"
check_endpoint "hub-staging" "${HUB_STAGING_URL%/}/"          200
check_endpoint "hub-prod"    "${HUB_PROD_URL%/}/"             200

echo "----------------------------------------"
echo "resumo: $PASS PASS, $FAIL FAIL"
[ "$FAIL" -eq 0 ]
