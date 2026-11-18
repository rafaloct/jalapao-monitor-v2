#!/usr/bin/env bash
# J-6 — integration_test do app Flutter em device físico via AWS Device Farm.
#
# Sobe uploads no projeto e2e-agents e agenda um run INSTRUMENTATION:
#   1. ANDROID_APP — APK staging cujo entrypoint Dart é o arquivo de teste
#      (build: ./gradlew app:assembleStagingDebug -Ptarget=<test> -Pdart-defines=...)
#   2. INSTRUMENTATION_TEST_PACKAGE — APK androidTest com MainActivityTest/
#      FlutterTestRunner (build: ./gradlew app:assembleStagingDebugAndroidTest)
#   3. INSTRUMENTATION_TEST_SPEC (se fornecido) — YAML de custom environment.
#
# IMPORTANTE — modo standard NÃO funciona com integration_test: o
# dex-test-parser exige um método JUnit estático e o DF agenda
# `am instrument -e class X#m` por método, que nunca casa com a description
# dinâmica do FlutterTestRunner ("Flutter Tests") → "OK (0 tests)". Sempre
# usar custom environment (tooling/staging/devicefarm_instrumentation.spec.yaml).
#
# Uso:
#   AWS_PROFILE=devicefarm tooling/staging/devicefarm_instrumentation.sh \
#     <app-apk> <test-apk> [spec.yaml] [pool-arn] [run-name]
#
# Pools criados: j3-pixel8pro-1dev (phone A14), j6-tab-s8-1dev (tablet A12).
# Custos: 1 device/run. Budget cap do projeto: US$50 (ver FILA, J-6).
set -euo pipefail

PROJECT_ARN="arn:aws:devicefarm:us-west-2:634781127625:project:185c3d85-a571-4de0-b3d0-5ea33b4606cf"
DEFAULT_POOL="arn:aws:devicefarm:us-west-2:634781127625:devicepool:185c3d85-a571-4de0-b3d0-5ea33b4606cf/4cc29efc-3fef-493d-98d0-c283770f77d0" # j6-tab-s8-1dev
REGION="us-west-2"
PROFILE="${AWS_PROFILE:-devicefarm}"
APP_APK="${1:?usage: $0 <app-apk> <test-apk> [spec.yaml] [pool-arn] [run-name]}"
TEST_APK="${2:?usage: $0 <app-apk> <test-apk> [spec.yaml] [pool-arn] [run-name]}"
SPEC="${3:-tooling/staging/devicefarm_instrumentation.spec.yaml}"
POOL_ARN="${4:-$DEFAULT_POOL}"
RUN_NAME="${5:-j6-instrumentation-$(date +%Y%m%d-%H%M)}"
OUT_DIR="tooling/staging/devicefarm/raw"

df() { aws devicefarm --profile "$PROFILE" --region "$REGION" "$@"; }

[ -f "$APP_APK" ] || { echo "app APK não encontrado: $APP_APK" >&2; exit 1; }
[ -f "$TEST_APK" ] || { echo "test APK não encontrado: $TEST_APK" >&2; exit 1; }
command -v jq >/dev/null || { echo "jq é obrigatório" >&2; exit 1; }

upload_and_wait() {
  local file="$1" type="$2"
  local j arn url st
  j=$(df create-upload --project-arn "$PROJECT_ARN" --name "$(basename "$file")" --type "$type")
  arn=$(jq -r '.upload.arn' <<<"$j")
  url=$(jq -r '.upload.url' <<<"$j")
  echo "== PUT $file ($type) ==" >&2
  curl -sS -T "$file" "$url" -o /dev/null
  for i in $(seq 1 60); do
    st=$(df get-upload --arn "$arn" | jq -r '.upload.status')
    echo "  upload $type status=$st ($i)" >&2
    [ "$st" = "SUCCEEDED" ] && break
    [ "$st" = "FAILED" ] && { df get-upload --arn "$arn" | jq '.upload.metadata' >&2; return 1; }
    sleep 10
  done
  [ "$st" = "SUCCEEDED" ] || { echo "timeout no processamento do upload $type" >&2; return 1; }
  echo "$arn"
}

APP_ARN=$(upload_and_wait "$APP_APK" ANDROID_APP)
echo "appArn=$APP_ARN"
TEST_ARN=$(upload_and_wait "$TEST_APK" INSTRUMENTATION_TEST_PACKAGE)
echo "testArn=$TEST_ARN"

SPEC_JSON=""
if [ -n "$SPEC" ] && [ -f "$SPEC" ]; then
  SPEC_ARN=$(upload_and_wait "$SPEC" INSTRUMENTATION_TEST_SPEC)
  echo "specArn=$SPEC_ARN"
  SPEC_JSON=", \"testSpecArn\": \"$SPEC_ARN\""
fi

echo "== schedule-run INSTRUMENTATION (1 device) =="
run_arn=$(df schedule-run \
  --project-arn "$PROJECT_ARN" \
  --app-arn "$APP_ARN" \
  --device-pool-arn "$POOL_ARN" \
  --name "$RUN_NAME" \
  --test "{\"type\": \"INSTRUMENTATION\", \"testPackageArn\": \"$TEST_ARN\"$SPEC_JSON}" \
  --execution-configuration jobTimeoutMinutes=60,videoCapture=true \
  | jq -r '.run.arn')
echo "runArn=$run_arn"

echo "== aguardando conclusão do run =="
st="UNKNOWN"
for i in $(seq 1 180); do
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
  # Extrai Customer Artifacts.zip (instrument.log, shot-*.png, logcat-tail.txt)
  find "$job_dir" -name "*.zip" -exec unzip -o -q {} -d {}.x \;
done

echo "== artefatos em $run_dir =="
find "$run_dir" -type f | sort
