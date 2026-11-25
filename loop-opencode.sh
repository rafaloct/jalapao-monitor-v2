#!/usr/bin/env bash
# loop-opencode.sh — Drena a fila de auto-desenvolvimento do Jalapao Monitor v2
# usando OpenCode + Amazon Bedrock Nova Pro (LLM proprio AWS, sem depender de agy).
#
# Fila (fonte unica de verdade):
#   FILA-AUTO-DESENVOLVIMENTO.md
# Protocolo do agente (guardrails):
#   docs/operations/CICLO_AUTO_DESENVOLVIMENTO.md
#
# Uso:
#   ./loop-agy.sh                     # foreground
#   tmux new -s fila-agy './loop-agy.sh'
#   nohup ./loop-agy.sh >/dev/null 2>&1 &
#
# Tags na fila: #manual = exige humano (ignorada) · #P0..#P3 = prioridade.
# O agente marca '- [x]' na mesma linha com ' → commit <sha>' ao concluir.
# Modelo: amazon-bedrock/us.amazon.nova-pro-v1:0 (override: OC_MODEL=... ./loop-opencode.sh)
# Requer: ~/.aws/credentials perfil [bedrock] + opencode em ~/.opencode/bin

set -u
export PATH="$HOME/.opencode/bin:$HOME/.local/bin:$PATH"
export AWS_PROFILE=bedrock
export AWS_REGION=us-east-1

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$REPO_ROOT" || exit 1

QUEUE='FILA-AUTO-DESENVOLVIMENTO.md'
PROTOCOL='docs/operations/CICLO_AUTO_DESENVOLVIMENTO.md'
AGENTS='AGENTS.md'
LOG_DIR='logs'
LOG_FILE="$LOG_DIR/fila-opencode-$(date +%Y%m%d).log"
LOCK_FILE='/tmp/loop-fila-opencode-jalapao.lock'
OC_MODEL="${OC_MODEL:-amazon-bedrock/us.amazon.nova-pro-v1:0}"
MAX_FAIL=2
MAX_CYCLES=100
CYCLE=0
FAIL=0

mkdir -p "$LOG_DIR"
exec 9>"$LOCK_FILE"
if ! flock -n 9; then
  echo "[$(date -Is)] Outra instancia do loop ja esta rodando ($LOCK_FILE). Saindo."
  exit 1
fi

log() { echo "[$(date -Is)] $*" | tee -a "$LOG_FILE"; }

pending_count() {
  local n
  n=$(grep -E '^[[:space:]]*-[[:space:]]*\[ \]' "$QUEUE" 2>/dev/null | grep -vc '#manual' || true)
  echo "${n:-0}"
}

next_task() {
  grep -nE '^[[:space:]]*-[[:space:]]*\[ \]' "$QUEUE" 2>/dev/null | grep -v '#manual' | head -1
}

if [ ! -f "$QUEUE" ]; then
  log "ERRO: fila nao encontrada em $QUEUE"
  exit 1
fi
if [ ! -f "$PROTOCOL" ]; then
  log "ERRO: protocolo nao encontrado em $PROTOCOL"
  exit 1
fi

REMAINING=$(pending_count)
log "Loop opencode iniciado (modelo $OC_MODEL, AWS Bedrock). $REMAINING tarefa(s) pendente(s). Protocolo: $PROTOCOL"

while [ "$CYCLE" -lt "$MAX_CYCLES" ]; do
  CYCLE=$((CYCLE + 1))
  REMAINING=$(pending_count)

  if [ "$REMAINING" -eq 0 ]; then
    log "Fila vazia — tudo concluido ou bloqueado (#manual). Encerrando."
    break
  fi

  LINE=$(next_task)
  if [ -z "$LINE" ]; then
    log "ERRO: pending_count=$REMAINING mas nenhuma linha capturavel. Encerrando."
    break
  fi

  LINENO="${LINE%%:*}"
  TASK_RAW="${LINE#*:}"
  TASK_TEXT="$(printf '%s' "$TASK_RAW" | sed -E 's/^[[:space:]]*-[[:space:]]*\[[ xX!]\][[:space:]]*//')"

  log "── Ciclo $CYCLE · linha $LINENO · restam $REMAINING · FAIL=$FAIL ──"
  log "Tarefa: $TASK_TEXT"

  PROMPT=$(cat <<EOF
Voce e o agente de AUTO-DESENVOLVIMENTO do Jalapao Monitor v2.
ANTES DE TUDO leia '$AGENTS', '$PROTOCOL' e a spec referenciada na tarefa, e siga o protocolo completo incluindo TODOS os guardrails inegociaveis (flutter analyze/test verdes, contratos de eventos intactos, schema PocketBase intocado, segredos, escopo humano, merge em main somente com CI verde).

Skills obrigatorias instaladas em ~/.gemini/antigravity-cli/skills/: design-taste-frontend e brainstorming — carregue-as antes de qualquer decisao de UI.

TAREFA DESTE CICLO (linha $LINENO da fila '$QUEUE'):
$TASK_TEXT
(As tags #P0-3/#manual/#app/#hub/#docs no fim da linha sao metadados de roteamento — nao fazem parte da tarefa.)

REGRAS DESTE CICLO:
- Trabalhe SOMENTE nesta tarefa.
- Se ela exigir acao humana (segredo, dashboard externo, hardware, decisao de produto), NAO improvise: mova a linha para 'Bloqueadas — exigem humano' da fila, adicione '#manual', registre o motivo no log do ciclo e encerre.
- Se a tarefa JA estiver implementada, nao refaca: valide com testes e apenas conclua a marcacao.
- Ao concluir: marque '- [x]' NA MESMA LINHA do arquivo '$QUEUE' com sufixo ' → commit <sha-curto>'.
- Stage cirurgico: 'git add' APENAS dos arquivos da tarefa + o arquivo da fila. PROIBIDO 'git add -A' ou 'git add .' (ha arquivos nao relacionados no working tree).
- Nunca commitar: segredos, .env, chaves/tokens, dados pessoais reais.
- Fluxo: commit em develop → push → PR develop→main → merge autonomo somente se CI verde (6 checks).
- Para tarefas de UI: siga o protocolo de critica visual da spec (screenshots antes/depois + rubrica + evidencia em docs/evidence/ui-redesign/). Voce tem visao nativa — ABRA os PNGs gerados e critique de verdade antes de marcar concluido.
- Ao final imprima o resumo do ciclo: frente, arquivos, testes, PR/merge, evidencias.
EOF
)

  START_SHA=$(git rev-parse HEAD 2>/dev/null || echo "")
  "$HOME/.opencode/bin/opencode" run -m "$OC_MODEL" "$PROMPT" 2>&1 | tee -a "$LOG_FILE"
  RC=${PIPESTATUS[0]}
  NEW_COMMITS=0
  [ -n "$START_SHA" ] && NEW_COMMITS=$(git rev-list --count "${START_SHA}..HEAD" 2>/dev/null || echo 0)

  AFTER=$(pending_count)
  if [ "$AFTER" -lt "$REMAINING" ] || [ "$NEW_COMMITS" -gt 0 ]; then
    FAIL=0
    log "Ciclo $CYCLE concluido: fila $REMAINING → $AFTER (+$NEW_COMMITS commits, opencode exit=$RC)."
  else
    FAIL=$((FAIL + 1))
    log "AVISO ciclo $CYCLE: fila nao avancou ($REMAINING → $AFTER, +$NEW_COMMITS commits, opencode exit=$RC, FAIL=$FAIL/$MAX_FAIL)."
    if [ "$FAIL" -ge "$MAX_FAIL" ]; then
      log "ERRO: agente travou na mesma tarefa $MAX_FAIL vezes. Encerrando para revisao humana."
      break
    fi
  fi

  sleep 5
done

log "Loop encerrado apos $CYCLE ciclo(s). Restam $(pending_count) tarefa(s) na fila."
