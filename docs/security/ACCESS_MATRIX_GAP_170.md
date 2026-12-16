# Auditoria #170 — `ACCESS_MATRIX.md` × Regras Reais (e status de #206)

Data: 2026-12-15. Base: `main` @ `b7ee242` (+ entregas locais `agent/hub-tv-server-read` e `agent/pb-close-anon-access`).

## 1. Status de `#206` (Métricas tautológicas)

Verificado em `main` @ `b7ee242`: **já implementado no código e coberto por testes**.
- `occupancyRatio` e `dailyTurnover` retornam `null` quando a capacidade efetiva é ausente (`hub/src/lib/places-service.ts`, PR #251).
- Sem capacidade, a situação pública retorna `unknown` em vez de `calm` (`3c5f4c8`).
- Saídas estimadas não alimentam médias de permanência nem estimativa de espera (`db547ee`, `4477c65`), e a média do telão é ponderada por `avgDurationSamples` (`hub/src/lib/tv-insights.ts`, `58228ab`).

## 2. Comparativo `ACCESS_MATRIX.md` × Regras Reais (`#170`)

| Tema / Recurso | Previsto em `ACCESS_MATRIX.md` | Estado real observado (`main` + SEC-3) | Gap / Ação necessária |
|---|---|---|---|
| Papéis em `users.role` | 8 papéis (`operador`, `gerente`, `coordenador`, `pesquisador`, `agencia_guia`, `display_tv`, `turista`, `admin`) | Schema inclui também `gestor`, `lideranca_comunitaria` (AUD-5) e `agente_arrecadador` (PAY-7a/7c) | Atualizar §1 de `ACCESS_MATRIX.md` após aprovação na #13/#170 |
| R5 — Autenticação do Hub | Senha única compartilhada (`NEXT_PUBLIC_HUB_PASSWORD`) | `/painel` e `/pagamentos` usam sessão PocketBase via `/login` (`painel-access.ts`, `payments-rbac.ts`, `verifySessionWithPB`) | Atualizar §6 (R5) de `ACCESS_MATRIX.md` para refletir transição concluída |
| `display_tv` (`/tv`) | `R(agg, atr)` e `S(agg, atr)` sem PII | `agent/hub-tv-server-read`: `/api/tv`, `/api/tv/history` e `/api/tv/stream` (SSE) leem no servidor via `pb-service.ts` e removem PII | Integrar `agent/hub-tv-server-read` |
| `visits` / `place_visits` / `reservations` | `operador`: `C,U(atr)`, `R(atr)` (por atrativo); sem acesso anônimo | Em `main`, ainda abertas (`""`) para `list/view/create/update`; `delete` bloqueado (SEC-2). Em `agent/pb-close-anon-access` (SEC-3), exige `CONTA_COM_PAPEL` / `OPERACAO_CAMPO` | 1) Integrar SEC-3 após vincular 100% dos tablets `posto-NN`; 2) Etapa futura: restringir escopo `por place_id` para `operador`/`gerente` |
| `places` | `gerente`: `C,U(emp)` exceto `status`/`approved_at`; `coordenador`/`admin`: `A(ter)` | SEC-2 restringe `delete` a `coordenador`/`admin`; SEC-3 restringe `create/update` a `GESTAO` (`gestor`, `gerente`, `coordenador`, `admin`), sem bloqueio de campo `status`/`approved_at` para `gerente` | Em etapa futura, impedir alteração de `status`/`approved_at` por `gerente` na regra de `update` |
| `place_media` (CTB-1) | Mídia sob política e sem exposição de PII | `1797600000_ctb1_place_media.js`: fechada para anônimos; escrita só `hub-servico@`; leitura/moderação por `coordenador`/`admin` ou `gestor`/`gerente` do próprio `place` | Alinhado |
| Pagamentos (`/pagamentos`, `pay-api`) | Fora da matriz original; RBAC por empreendimento | `PAY-7c` (`payments-rbac.ts`): `agente_arrecadador` restrito a `users.place_id`; `gestor`/`admin` veem tudo | Documentar `agente_arrecadador` na `ACCESS_MATRIX.md` |

## 3. Próxima sequência recomendada (sem quebrar campo)

1. Integrar e publicar `agent/hub-tv-server-read` (`/api/tv` + `/api/tv/stream`).
2. Vincular 100% dos tablets em uso a `posto-NN` (`operador`) e aplicar SEC-3 (`agent/pb-close-anon-access`).
3. Após SEC-3 em produção, abrir tarefa específica para escopo `users.place_id` em `gerente`/`operador` e trava de `status`/`approved_at` em `places` para `gerente`, além da atualização documental da `ACCESS_MATRIX.md` (#13).
