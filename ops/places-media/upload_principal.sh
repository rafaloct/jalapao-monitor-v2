#!/usr/bin/env bash
# upload_principal.sh — envia a foto principal de cada atrativo para
# places.image, a partir de principal-photos.tsv (gerado por import_pack.py).
#
# Uso (no host do PocketBase, para a senha não sair dele):
#   PB_SUPERUSER_EMAIL=... PB_SUPERUSER_PASSWORD=... \
#     ./upload_principal.sh <pasta-atrativos-do-pacote> <principal-photos.tsv> [PB_URL]
#
# Idempotente: pula local que já tem foto; local inexistente vira aviso.
set -euo pipefail

DIR="${1:?pasta atrativos/ do pacote}"
TSV="${2:?principal-photos.tsv}"
PB="${3:-http://127.0.0.1:8090}"
: "${PB_SUPERUSER_EMAIL:?}" "${PB_SUPERUSER_PASSWORD:?}"

TOKEN=$(curl -sf -X POST "$PB/api/collections/_superusers/auth-with-password" \
  -H 'Content-Type: application/json' \
  --data-binary @- <<EOF | python3 -c 'import sys,json;print(json.load(sys.stdin)["token"])'
{"identity":"$PB_SUPERUSER_EMAIL","password":"$PB_SUPERUSER_PASSWORD"}
EOF
)

ok=0; skip=0; miss=0
while IFS=$'\t' read -r id rel; do
  [ -n "$id" ] || continue
  cur=$(curl -s -H "Authorization: $TOKEN" "$PB/api/collections/places/records/$id?fields=image" || true)
  if ! echo "$cur" | grep -q '"image"'; then
    echo "ausente: $id"; miss=$((miss+1)); continue
  fi
  if echo "$cur" | grep -q '"image":"[^"]'; then skip=$((skip+1)); continue; fi
  curl -sf -X PATCH -H "Authorization: $TOKEN" \
    -F "image=@$DIR/$rel" "$PB/api/collections/places/records/$id" >/dev/null
  ok=$((ok+1))
done < "$TSV"
echo "enviadas=$ok ja_tinham=$skip ausentes=$miss"
