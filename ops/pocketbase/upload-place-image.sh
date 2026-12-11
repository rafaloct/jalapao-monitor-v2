#!/usr/bin/env bash
# upload-place-image.sh — insere foto de atrativo via API do PocketBase (IMG-1).
#
# Os DOIS caminhos de insercao da imagem:
#
#   1. MANUAL — painel admin do PocketBase:
#        https://pb-jalapao.ipexdesenvolvimento.cloud/_/
#        colecao places → registro do atrativo → campo image → upload.
#
#   2. API/MCP — este script (ou qualquer cliente HTTP / agente MCP):
#        autentica como superuser e faz POST multipart com o arquivo.
#
# Uso:
#   PB_SUPERUSER_EMAIL=... PB_SUPERUSER_PASSWORD=... #   ./upload-place-image.sh <PLACE_ID_OU_NOME> <arquivo.jpg> [PB_URL]
#
# O campo aceita jpeg/png/webp ate 5 MB; thumbs 160x160 e 480x480 sao
# gerados automaticamente pelo PocketBase. Apos o upload, a foto aparece
# na lista da regiao do turista no ciclo de refresh de 60s — sem deploy.
set -euo pipefail

PLACE="${1:?informe o id ou nome exato do atrativo}"
FILE="${2:?informe o arquivo de imagem}"
PB="${3:-https://pb-jalapao.ipexdesenvolvimento.cloud}"

: "${PB_SUPERUSER_EMAIL:?defina PB_SUPERUSER_EMAIL}"
: "${PB_SUPERUSER_PASSWORD:?defina PB_SUPERUSER_PASSWORD}"

echo "1/3 autenticando superuser..."
TOKEN=$(curl -sf -X POST "$PB/api/collections/_superusers/auth-with-password"   -H 'Content-Type: application/json'   -d "{\"identity\":\"$PB_SUPERUSER_EMAIL\",\"password\":\"$PB_SUPERUSER_PASSWORD\"}"   | python3 -c 'import sys,json;print(json.load(sys.stdin)["token"])')

echo "2/3 resolvendo atrativo..."
if [[ "$PLACE" =~ ^[a-z0-9]{15}$ ]]; then
  RECID="$PLACE"
else
  RECID=$(curl -sf "$PB/api/collections/places/records?perPage=200"     | python3 -c "import sys,json;items=json.load(sys.stdin)[\"items\"];m=[r[\"id\"] for r in items if r[\"name\"]==\"$PLACE\"];print(m[0] if m else \"\")")
fi
[ -n "$RECID" ] || { echo "atrativo nao encontrado: $PLACE" >&2; exit 1; }

echo "3/3 enviando imagem para places/$RECID..."
curl -sf -X PATCH "$PB/api/collections/places/records/$RECID"   -H "Authorization: $TOKEN"   -F "image=@$FILE" > /dev/null

echo "ok — foto vinculada. Verifique: $PB/api/files/places/$RECID/<arquivo>?thumb=160x160"
