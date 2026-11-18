#!/usr/bin/env bash
# J-3 — Evidência visual app↔PB staging via AWS Device Farm.
#
# Sobe o APK staging (arm64) para o projeto e2e-agents e agenda um run
# BUILTIN_EXPLORER em exatamente 1 device (pool j3-pixel8pro-1dev =
# Google Pixel 8 Pro, Android 14). Ao final, baixa screenshots/vídeo/logcat
# para tooling/staging/devicefarm/<run-suffix>/.
#
# Uso:
#   AWS_PROFILE=devicefarm tooling/staging/devicefarm_explorer.sh \
#     [build/app/outputs/flutter-apk/app-staging-debug.apk]
#
# Custos: 1 device/run, explorer com ~800 eventos (~10-20 min de device).
# Budget cap do projeto: US$50 (ver FILA, J-6).
set -euo pipefail

PROJECT_ARN="arn:aws:devicefarm:us-west-2:634781127625:project:185c3d85-a571-4de0-b3d0-5ea33b4606cf"
POOL_ARN="arn:aws:devicefarm:us-west-2:634781127625:devicepool:185c3d85-a571-4de0-b3d0-5ea33b4606cf/198283ff-66d0-4af7-b366-4bb3e0d1f1ce"
REGION="us-west-2"
PROFILE="${AWS_PROFILE:-devicefarm}"
APK="${1:-build/app/outputs/flutter-apk/app-staging-debug.apk}"
OUT_DIR="tooling/staging/devicefarm"

df() { aws devicefarm --profile "$PROFILE" --region "$REGION" "$@"; }

[ -f "$APK" ] || { echo "APK não encontrado: $APK" >&2; exit 1; }
command -v jq >/dev/null || { echo "jq é obrigatório" >&2; exit 1; }

echo "== create-upload ($APK) =="
upload_json=$(df create-upload --project-arn "$PROJECT_ARN" \
  --name "$(basename "$APK")" --type ANDROID_APP)
upload_arn=$(jq -r '.upload.arn' <<<"$upload_json")
upload_url=$(jq -r '.upload.url' <<<"$upload_json")
echo "uploadArn=$upload_arn"

echo "== PUT do APK (pode levar minutos) =="
curl -sS -T "$APK" "$upload_url" -o /dev/null

echo "== aguardando processamento do upload =="
for i in $(seq 1 60); do
  st=$(df get-upload --arn "$upload_arn" | jq -r '.upload.status')
  echo "  status=$st ($i)"
  [ "$st" = "SUCCEEDED" ] && break
  [ "$st" = "FAILED" ] && { df get-upload --arn "$upload_arn" | jq '.upload.metadata'; exit 1; }
  sleep 10
done
[ "$st" = "SUCCEEDED" ] || { echo "timeout no processamento do upload" >&2; exit 1; }

echo "== schedule-run BUILTIN_FUZZ/explorer (pool 1 device: Pixel 8 Pro) =="
# Nota: a API atual do Device Farm não expõe mais BUILTIN_EXPLORER — a
# capacidade de exploração automática (crawl + screenshots + vídeo) é o
# BUILTIN_FUZZ. Aceita os mesmos parâmetros (event_count/throttle/seed/
# app_packages_include).
run_arn=$(df schedule-run \
  --project-arn "$PROJECT_ARN" \
  --app-arn "$upload_arn" \
  --device-pool-arn "$POOL_ARN" \
  --name "j3-staging-explorer-$(date +%Y%m%d-%H%M)" \
  --test '{
      "type": "BUILTIN_FUZZ",
      "parameters": {
        "event_count": "'"${EVENT_COUNT:-800}"'",
        "throttle": "'"${THROTTLE:-400}"'",
        "app_packages_include": "br.gov.to.jalapao.jalapao_monitor.staging"
      }
    }' \
  --execution-configuration jobTimeoutMinutes=40 \
  | jq -r '.run.arn')
echo "runArn=$run_arn"

echo "== aguardando conclusão do run =="
for i in $(seq 1 120); do
  st=$(df get-run --arn "$run_arn" | jq -r '.run.status')
  echo "  status=$st ($i)"
  case "$st" in
    COMPLETED|ERRORED|STOPPED) break ;;
  esac
  sleep 30
done

run_dir="$OUT_DIR/$(basename "$run_arn")"
mkdir -p "$run_dir"
df get-run --arn "$run_arn" | jq '.run | {status,result,counters,totalJobs,completedJobs,deviceMinutes,billingMethod}' \
  | tee "$run_dir/run-summary.json"

echo "== list-artifacts por job =="
# Tipos aceitos: LOG|SCREENSHOT|FILE (o vídeo do run vem como FILE type=VIDEO).
df list-jobs --arn "$run_arn" | jq -r '.jobs[].arn' | while read -r job_arn; do
  job_dir="$run_dir/$(basename "$job_arn")"
  mkdir -p "$job_dir"
  for type in SCREENSHOT FILE LOG; do
    df list-artifacts --arn "$job_arn" --type "$type" 2>/dev/null \
      | jq -r '.artifacts[] | [.type, .name, .extension, .url] | @tsv' \
      | sort -u \
      | while IFS=$'\t' read -r atype name ext url; do
          [ -n "$url" ] || continue
          fname="${name}.${ext}"
          [ -s "$job_dir/$fname" ] || curl -sS "$url" -o "$job_dir/$fname"
        done
  done
done

echo "== artefatos em $run_dir =="
find "$run_dir" -type f | sort
