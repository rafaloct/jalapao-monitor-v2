#!/usr/bin/env bash
# loop-devin.sh — Loop autonomo de auto-desenvolvimento do Jalapao Monitor v2.
# Agente: Devin CLI (SWE-2). Protocolo: docs/operations/CICLO_AUTO_DESENVOLVIMENTO.md
# Fila: FILA-AUTO-DESENVOLVIMENTO.md (primeira '- [ ]' de Pendente, sem #manual).
#
# Uso:  ./loop-devin.sh            (roda ate fila vazia / MAX_CYCLES / 3 falhas)
#       MAX_CYCLES=10 ./loop-devin.sh
#       DEVIN_MODEL=swe-2-high ./loop-devin.sh
#
# Funciona em Linux (codespace) e Git Bash/Windows. Requer: git, gh autenticado,
# devin CLI no PATH, e toolchain do repo (flutter para tarefas Dart).

set -u
cd "$(dirname "$0")"
REPO_ROOT="$PWD"
FILA="FILA-AUTO-DESENVOLVIMENTO.md"
PROTOCOL="docs/operations/CICLO_AUTO_DESENVOLVIMENTO.md"
LOG_DIR="logs"
MODEL="${DEVIN_MODEL:-swe-2-max}"
MAX_CYCLES="${MAX_CYCLES:-50}"
MAX_RETRIES=3
FAIL_COUNT=0
CYCLE=0

mkdir -p "$LOG_DIR"
DATE=$(date +%Y%m%d)
LOG="$LOG_DIR/fila-devin-$DATE.log"
PROMPT_FILE="$LOG_DIR/.prompt-ciclo.txt"

export PATH="$HOME/.local/bin:$PATH:/c/Users/Usuario/.local/bin"

DEVIN_BIN="$(command -v devin || command -v devin.exe || true)"
# WSL: .cmd e batch (bash nao executa) — preferir o .exe empacotado
if [ -z "$DEVIN_BIN" ] && grep -qi microsoft /proc/version 2>/dev/null; then
  for p in "/mnt/c/Users/Usuario/AppData/Local/Programs/Devin/resources/app/extensions/windsurf/devin/bin/devin.exe"; do
    [ -x "$p" ] && DEVIN_BIN="$p" && break
  done
fi
[ -z "$DEVIN_BIN" ] && DEVIN_BIN="$(command -v devin.cmd || true)"
if [ -z "$DEVIN_BIN" ]; then
  echo "ERRO: devin CLI nao encontrado no PATH" | tee -a "$LOG"
  exit 1
fi

# Lock anti-dupla-instancia (flock existe no Linux; opcional no Git Bash)
if command -v flock >/dev/null 2>&1; then
  exec 9>"$LOG_DIR/.fila-devin.lock"
  flock -n 9 || { echo "Outro loop-devin.sh ja esta rodando." | tee -a "$LOG"; exit 1; }
fi

log() { echo "[$(date -Iseconds)] $*" | tee -a "$LOG"; }

count_pending() {
  awk '/^## Pendente/{f=1;next} /^## /{f=0} f && /^- \[ \]/ && $0 !~ /#manual/' "$FILA" | grep -c .
}

next_task() {
  awk '/^## Pendente/{f=1;next} /^## /{f=0} f && /^- \[ \]/ && $0 !~ /#manual/' "$FILA" | head -1
}

task_line_no() {
  grep -nF -e "$1" "$FILA" | head -1 | cut -d: -f1
}

log "Loop Devin iniciado. Modelo: $MODEL. $(count_pending) tarefa(s) pendente(s). Protocolo: $PROTOCOL"

while [ "$CYCLE" -lt "$MAX_CYCLES" ]; do
  PENDING=$(count_pending)
  if [ "$PENDING" -eq 0 ]; then
    log "Fila vazia — tudo concluido ou bloqueado (#manual). Encerrando."
    break
  fi

  TASK=$(next_task)
  LINENO=$(task_line_no "$TASK")
  CYCLE=$((CYCLE+1))
  log "── Ciclo $CYCLE · linha $LINENO · restam $PENDING · FAIL=$FAIL_COUNT ──"
  log "Tarefa: $TASK"

  cat > "$PROMPT_FILE" << PROMPT_EOF
Voce e o agente de AUTO-DESENVOLVIMENTO do Jalapao Monitor v2
(repo rafaloct/jalapao-monitor-v2, diretorio atual: $REPO_ROOT).
Voce e Devin CLI com SWE-2 operando no modo LOOP autorizado por
AUTONOMY_ALLOWED=LOOP (ver AGENTS.md, secao "Modo LOOP autonomo").

ANTES DE TUDO leia 'AGENTS.md', '$PROTOCOL' e '$FILA'.

TAREFA DESTE CICLO (linha $LINENO da fila):
$TASK

REGRAS DESTE CICLO:
- Trabalhe SOMENTE nesta tarefa.
- Branch de trabalho: develop. Antes de comecar: git checkout develop && git pull origin develop (se develop nao existir, crie a partir de origin/main).
- Se a tarefa exigir acao humana (segredo, dashboard, credencial ausente, hardware, dados reais, decisao de produto): NAO improvise — mova a linha para 'Bloqueadas — exigem humano' da fila, adicione '#manual' e o motivo, commite apenas isso em develop, faca push e encerre o ciclo.
- Se a tarefa JA estiver implementada, nao refaca: valide com testes e apenas conclua a marcacao.
- Ao concluir: marque '- [x]' NA MESMA LINHA do arquivo '$FILA' com sufixo ' → commit <sha-curto>'.
- Stage cirurgico: 'git add' APENAS dos arquivos da tarefa + o arquivo da fila. PROIBIDO 'git add -A' ou 'git add .' (ha arquivos nao relacionados no working tree).
- Nunca commitar: .env*, chaves, tokens, segredos, dados pessoais.
- Verificacao conforme protocolo secao 3 (flutter analyze/test, hub build, ou validacao doc/config). Registre comandos e exit codes; use NOT_RUN/BLOCKED quando nao executar — nunca declare PASS sem evidencia.
- Fluxo de entrega: commit em develop → git push origin develop → garantir PR develop→main aberto (gh pr create se necessario) → aguardar checks (gh pr checks).
- MERGE: se TODOS os checks verdes, execute 'gh pr merge --merge'. O ruleset 'main-human-review' foi DESATIVADO pelo mantenedor (2026-11-18): o merge em main e autonomo como no Desenvolve TO. Se ainda assim o merge for bloqueado por policy, deixe o PR aberto, registre o motivo e NAO tente de novo, NAO use --admin, NAO contorne.
- Se CI falhar: corrija em develop ou reverta o commit; NUNCA mergear com check vermelho, NUNCA usar --admin ou bypass.
- O merge em main pode disparar deploy Dokploy — e o comportamento desejado; nao faca deploy manual.
- Se encontrar contradicao entre issue/ADR/codigo, registre a divergencia e execute apenas a parte independente permitida.
- Ao final imprima o resumo do ciclo conforme protocolo secao 6 (frente, arquivos, testes, PR/merge, proxima tarefa).
PROMPT_EOF

# NOTA: --permission-mode NAO se propaga ao processo filho ACP no Windows;
# DEVIN_PERMISSION_MODE=dangerous no ambiente e o que efetivamente aprova
# todas as tools em modo print (-p). Sem isso, tool calls que exigem
# confirmacao sao rejeitadas e a sessao morre apos ~10s.
export DEVIN_PERMISSION_MODE=dangerous

"$DEVIN_BIN" -p "$(cat "$PROMPT_FILE")" \
    --model "$MODEL" \
    --permission-mode dangerous \
    --respect-workspace-trust false \
    >> "$LOG" 2>&1
  RC=$?

  AFTER=$(count_pending)
  if [ "$AFTER" -ge "$PENDING" ]; then
    FAIL_COUNT=$((FAIL_COUNT+1))
    log "Aviso: nenhuma tarefa marcada neste ciclo ($FAIL_COUNT/$MAX_RETRIES). devin exit=$RC"
    if [ "$FAIL_COUNT" -ge "$MAX_RETRIES" ]; then
      log "Erro: agente travou em $MAX_RETRIES ciclos sem progresso. Encerrando."
      break
    fi
  else
    FAIL_COUNT=0
    log "Ciclo $CYCLE concluido: fila $PENDING → $AFTER (devin exit=$RC)."
  fi

  sleep 3
done

log "Loop encerrado apos $CYCLE ciclo(s). Restam $(count_pending) tarefa(s) na fila."
