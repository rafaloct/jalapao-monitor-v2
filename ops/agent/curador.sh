#!/usr/bin/env bash
# curador.sh — Agente curador de decisões do Jalapao Monitor v2.
# Roda via cron (WSL): revisa decisões pendentes em docs/decisions/ e itens
# marcados #curador na FILA, emite veredito APROVADO/REVISAR/BLOQUEAR com
# justificativa e persiste em docs/decisions/CURADORIA-<data>.md.
# Nunca altera código de produto — só docs/decisions/ e a linha #curador.
set -u
REPO_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$REPO_ROOT" || exit 1
LOG_DIR="logs"; mkdir -p "$LOG_DIR"
LOG="$LOG_DIR/curador-$(date +%F).log"
DATE=$(date +%F)

DEVIN_BIN="$(command -v devin || command -v devin.exe || true)"
[ -z "$DEVIN_BIN" ] && DEVIN_BIN="$(command -v devin.cmd || true)"
if [ -z "$DEVIN_BIN" ]; then
  for p in "/mnt/c/Users/Usuario/AppData/Local/Programs/Devin/resources/app/extensions/windsurf/devin/bin/devin.exe"; do
    [ -x "$p" ] && DEVIN_BIN="$p"
  done
fi
[ -z "$DEVIN_BIN" ] && { echo "$(date -Is) ERRO: devin CLI ausente" >> "$LOG"; exit 1; }

# Lock — uma curadoria por vez
exec 9>"$LOG_DIR/.curador.lock"
flock -n 9 || { echo "$(date -Is) Outra curadoria em andamento" >> "$LOG"; exit 0; }

# Coleta material de revisão
PENDING=$(grep -rlE "STATUS: *PENDENTE" docs/decisions/ 2>/dev/null | tr '\n' ' ')
CURADOR_ITEMS=$(grep -nE "^- \[ \].*#curador" FILA-AUTO-DESENVOLVIMENTO.md 2>/dev/null | head -20)

if [ -z "$PENDING" ] && [ -z "$CURADOR_ITEMS" ]; then
  echo "$(date -Is) Nada a curar." >> "$LOG"
  exit 0
fi

PROMPT_FILE="$LOG_DIR/.prompt-curador.txt"
cat > "$PROMPT_FILE" << PROMPT_EOF
Você é o agente CURADOR DE DECISÕES do Jalapao Monitor v2 (repo rafaloct/jalapao-monitor-v2, dir: $REPO_ROOT). AUTONOMY_ALLOWED=LOOP. Você NÃO implementa código de produto — só curadoria de decisões.

TAREFA:
1. Leia AGENTS.md, docs/operations/CICLO_AUTO_DESENVOLVIMENTO.md e docs/payments/PLANO-PAGAMENTOS-SPLIT.md (se existir).
2. Revise estes arquivos pendentes: $PENDING
3. Revise estes itens da fila marcados #curador:
$CURADOR_ITEMS
4. Para CADA decisão pendente emita veredito em docs/decisions/CURADORIA-$DATE.md:
   - id da decisão, veredito (APROVADO | APROVADO_COM_RESSALVA | REVISAR | BLOQUEAR), justificativa curta citando evidência (norma, spec, código, custo)
   - Critérios: coerência com normas verificadas (docs/research/NORMAS-VERIFICADAS-JALAPAO.md), não-exclusividade, LGPD, anti-conflito de ticket/voucher, custo, simplicidade de campo (conectividade intermitente)
   - Se a decisão exigir dado que só o mantenedor tem (credencial, preferência de negócio, CNPJ): veredito BLOQUEAR + pergunta exata para humano
5. Atualize cada arquivo revisado: STATUS: PENDENTE → STATUS: <veredito> + linha 'Curado em $DATE'.
6. NUNCA edite lib/, hub/src/, api/, ops/ de produto. Só docs/decisions/ e FILA se precisar anotar '#curador: <veredito resumido>'.
7. Stage cirúrgico: git add APENAS docs/decisions/ (+ FILA se anotou) → commit 'curadoria: <N> vereditos em $DATE' → push develop. PROIBIDO git add -A.
8. Imprima tabela-resumo dos vereditos ao final.
PROMPT_EOF

export DEVIN_PERMISSION_MODE=dangerous
"$DEVIN_BIN" -p "$(cat "$PROMPT_FILE")" \
  --model "${DEVIN_MODEL:-swe-2}" \
  --permission-mode dangerous \
  --respect-workspace-trust false \
  >> "$LOG" 2>&1
echo "$(date -Is) curadoria rc=$? material: $PENDING" >> "$LOG"
