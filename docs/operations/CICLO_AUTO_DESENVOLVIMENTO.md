# Ciclo Auto-desenvolvimento — Jalapão Monitor v2

Protocolo do loop autônomo autorizado por `AUTONOMY_ALLOWED=LOOP` (ver
`AGENTS.md` §"Modo LOOP autônomo"). O executor é o **Devin CLI com modelo
SWE-2**, invocado por `loop-devin.sh` — não o AGY.

## Visão geral do ciclo

```
OBSERVAR → ESCOLHER 1 TAREFA → IMPLEMENTAR → VERIFICAR → ENTREGAR → DOCUMENTAR
```

Cada ciclo trabalha **uma única tarefa** da fila
`FILA-AUTO-DESENVOLVIMENTO.md` (primeira `- [ ]` de "Pendente").

## 1. Antes de implementar

1. `git fetch origin && git checkout -b agent/<tarefa> origin/main` —
   trabalhar sempre numa branch `agent/*` criada a partir de `main`
   atualizado. `develop` não é mais branch de integração (2026-12-13).
2. Ler a linha da tarefa na fila e os arquivos que ela referencia.
3. Quando a tarefa tocar issues/ADRs, ler a issue no GitHub
   (`gh issue view <n>`) e os docs de coordenação indicados no AGENTS.md.

## 2. Implementação

- Diff mínimo que resolve a tarefa de ponta a ponta. Sem big-bang rewrite.
- Regras invioláveis do repo permanecem: `tz.ts`/`America/Sao_Paulo` no Hub,
  `pb.autoCancellation(false)`, Hive preservado, adapters Hive gerados não
  se tocam, sem segredos em código.
- Não atualizar dependências nem código fora do escopo para "obter verde".

## 3. Verificação (gate antes de commitar)

Conforme o tipo de mudança:

- **Dart/Flutter:** `flutter pub get` → `flutter analyze` →
  `flutter test test/models`. Comparar com o baseline documentado; não
  introduzir novos erros/warnings além do ratchet do CI.
- **Hub (TypeScript):** `cd hub && npm ci && npm run build` (ou `npx tsc
  --noEmit` se build completo for inviável no ambiente).
- **Docs/config:** validar YAML/JSON, links locais e ausência de alteração
  funcional.
- **CI ratchets:** `tooling/ci/analyze_ratchet.sh` e
  `tooling/ci/format_ratchet.sh` não podem piorar (baselines 103/24).

Se a ferramenta não existir no ambiente (`NOT_RUN`), registrar explicitamente
— nunca declarar PASS sem execução.

## 4. Entrega

1. **Stage cirúrgico:** `git add` apenas dos arquivos da tarefa + a linha da
   fila. PROIBIDO `git add -A` / `git add .`.
2. Commit na branch `agent/<tarefa>` com mensagem descritiva →
   `git push -u origin agent/<tarefa>`.
3. Abrir PR `agent/<tarefa> → main` com `gh pr create`.
4. **Merge:** quando o PR acumular commits, aguardar CI (`gh pr checks`).
   - Se **todos** os checks verdes, tentar `gh pr merge --merge`.
   - O ruleset `main-human-review` exige **1 aprovação humana**: se o merge
     for bloqueado por revisão/policy, isso é o comportamento esperado —
     deixar o PR aberto, registrar "aguardando aprovação humana" no resumo
     do ciclo e **não** tentar novamente. O mantenedor aprova/mergeia.
   - Se CI falhar: corrigir na branch da tarefa ou reverter o commit problemático;
     NUNCA mergear com check vermelho, NUNCA `--admin`/bypass.
5. Marcar a tarefa `- [x]` na fila com ` → commit <sha-curto>` no mesmo PR
   da tarefa (ou num PR curto de docs, se o PR já tiver sido mesclado).

## 5. Quando a tarefa exige humano

Se a tarefa depender de segredo, dashboard externo, credencial ausente,
hardware de campo, dados reais ou decisão de produto:

1. NÃO improvisar nem contornar.
2. Mover a linha para "Bloqueadas — exigem humano" em
   `FILA-AUTO-DESENVOLVIMENTO.md`, adicionar `#manual` e o motivo.
3. Commitar só a movimentação da fila numa branch `agent/*` e abrir PR para `main`.
4. Encerrar o ciclo e imprimir o resumo.

## 6. Resumo do ciclo (obrigatório)

Ao final, imprimir:

```
Ciclo N · tarefa: <linha da fila>
arquivos: <lista>
testes: <comandos + PASS/FAIL/NOT_RUN>
PR: <url do PR agent/* → main>
merge em main: <feito/aguardando CI/não aplicável>
consumo AWS: <se aplicável>
próxima tarefa: <linha>
```

## 7. Limites operacionais

- `MAX_CYCLES` por execução do script (default 50); fila vazia → encerra.
- `MAX_RETRIES=3` ciclos sem progresso (tarefa não marcada) → encerra.
- Logs em `logs/fila-devin-YYYYMMDD.log`; lock via `logs/.fila-devin.lock`.
- O loop não fecha issues, não promove epics, não toca em `#manual`.
- Sessões Devin são stateless por ciclo — o prompt carrega todo o contexto;
  o estado persistente é o git + a fila.
