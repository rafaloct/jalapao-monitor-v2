#!/usr/bin/env bash
# Monta os comerciais em vídeo a partir das peças estáticas já geradas por
# build-assets.mjs. Só capturas reais, sem áudio; os arquivos ficam no
# repositório e não são publicados em serviço externo.
set -euo pipefail
cd "$(dirname "$0")/../../docs/brand/comerciais"

montar() { # saída, tamanho, peças...
  local out=$1 size=$2; shift 2
  local args=() filter="" n=$# i=0 prev
  for f in "$@"; do args+=(-loop 1 -t 4 -i "$f"); done
  prev="[0:v]"
  for ((i = 1; i < n; i++)); do
    filter+="${prev}[${i}:v]xfade=transition=fade:duration=0.6:offset=$(awk "BEGIN{print $i*3.4}")[v${i}];"
    prev="[v${i}]"
  done
  filter+="${prev}scale=${size},format=yuv420p[out]"
  ffmpeg -v error -y "${args[@]}" -filter_complex "$filter" -map "[out]" \
    -r 30 -c:v libx264 -preset slow -crf 20 -movflags +faststart -an "$out"
}

montar operadores-1080x1080.mp4 1080:1080 \
  operador-fervedouro-1080x1080.png operador-restaurante-1080x1080.png telao-1080x1080.png
montar turista-guia-1080x1920.mp4 1080:1920 \
  turista-story-1080x1920.png guia-story-1080x1920.png
