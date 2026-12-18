# Auditoria #170 — `ACCESS_MATRIX.md` × Regras Reais (e status de #206)

Data: 2026-12-16. Base: `main` @ `2593b87` (após integração de #279, #289, #283, #284/SEC-3 e #285).

## 1. Status de `#206` (Métricas tautológicas)

Verificado em `main`: **já implementado no código e coberto por testes**.
- `occupancyRatio` e `dailyTurnover` retornam `null` quando a capacidade efetiva é ausente (`hub/src/lib/places-service.ts`, PR #251).
- Sem capacidade, a situação pública retorna `unknown` em vez de `calm` (`3c5f4c8`).
- Saídas estimadas não alimentam médias de permanência nem estimativa de espera (`db547ee`, `4477c65`), e a média do telão é ponderada por `avgDurationSamples` (`hub/src/lib/tv-insights.ts`, `58228ab`).

## 2. Comparativo `ACCESS_MATRIX.md` × Regras Reais (`#170`)

| Tema / Recurso | Previsto em `ACCESS_MATRIX.md` | Estado real observado (`main` + produção em 2026-12-16) | Gap / Ação necessária |
|---|---|---|---|
| Papéis em `users.role` | 8 papéis (`operador`, `gerente`, `coordenador`, `pesquisador`, `agencia_guia`, `display_tv`, `turista`, `admin`) | Schema inclui também `gestor`, `lideranca_comunitaria` (AUD-5) e `agente_arrecadador` (PAY-7a/7c) | Atualizar §1 de `ACCESS_MATRIX.md` após aprovação na #13/#170 |
| R5 — Autenticação do Hub | Senha única compartilhada (`NEXT_PUBLIC_HUB_PASSWORD`) | `/painel` e `/pagamentos` usam sessão PocketBase via `/login` (`painel-access.ts`, `payments-rbac.ts`, `verifySessionWithPB`); R5 marcado como resolvido em `ACCESS_MATRIX.md` | Alinhado |
| `display_tv` (`/tv`) | `R(agg, atr)` e `S(agg, atr)` sem PII | Integrado e publicado (#283): `/api/tv`, `/api/tv/history` e `/api/tv/stream` (SSE) leem no servidor via `pb-service.ts` e removem PII | Alinhado |
| `visits` / `place_visits` / `reservations` / `device_status` | `operador`: `C,U(atr)`, `R(atr)` (por atrativo); sem acesso anônimo | SEC-3 (`1797800000_sec3_fechar_acesso_anonimo.js`, #284) aplicada em produção após vinculação de `TAB-01` (`posto-01`) e `TAB-02` (`posto-02`): exige `CONTA_COM_PAPEL` / `OPERACAO_CAMPO` e preserva travas de `tablet_id` em `device_status` | Etapa futura: restringir escopo por `users.place_id` para `operador`/`gerente` |
| `places` | `gerente`: `C,U(emp)` exceto `status`/`approved_at`; `coordenador`/`admin`: `A(ter)` | SEC-2 restringe `delete` a `coordenador`/`admin`; SEC-3 preserva integralmente CLPI/AUD-5 no `up` e `down` (oculta `blocked_private_residence` e `restricted_community` fora de `lideranca_comunitaria`/`coordenador`/`admin`) e usa `GESTAO_OU_LIDERANCA` em `create`/`update` | Etapa futura: impedir alteração de `status`/`approved_at` por `gerente` na regra de `update` |
| `place_media` (CTB-1) | Mídia sob política e sem exposição de PII | `1797600000_ctb1_place_media.js`: fechada para anônimos; escrita só `hub-servico@`; leitura/moderação por `coordenador`/`admin` ou `gestor`/`gerente` do próprio `place` | Alinhado |
| Pagamentos (`/pagamentos`, `pay-api`) | Fora da matriz original; RBAC por empreendimento | `PAY-7c` (`payments-rbac.ts`): `agente_arrecadador` restrito a `users.place_id`; `gestor`/`admin` veem tudo; `/pagamentos` e `/api/payments/*` enviam `X-Device-Key` (#285) | Documentar `agente_arrecadador` na `ACCESS_MATRIX.md` |

## 3. Decisão #170 registrada (2026-12-18)

O mantenedor Rafael escolheu a **opção 1** da #170: emendar
`ACCESS_MATRIX.md` concedendo escrita territorial a `coordenador` e `admin`
nos recursos de governança operacional (`maintenance.*`, `incident.*`,
`decision.*`, `workflow.*`), com escopo, negativos N11/N12 e testes T11/T12
na matriz §3/§4/§7 e notas de governança nos três contratos. Base:
`main @ 6aab905`. Isto fechou a divergência **documental** matriz ×
contratos. A imposição em código veio depois, no PR #345 (merge
`e8a7076`, governança T11/T12) e no PR #350 (merge `022eb47`,
operacional T1/T2/T5 e leitura da confirmação): `api/app/auth.py` impõe
papel/escopo em todo `POST /v1/commands`, com testes em
`api/tests/test_commands_auth.py` e
`api/tests/test_commands_auth_operational.py`, executados no CI pelo
job `ci/api`; o que é imposto e o que segue aberto está em
`ACCESS_MATRIX.md` §3.1 (registro de tokens por env é scaffold
fail-closed, não o provisionamento §5; `device_id` segue sem conferência
contra credencial de dispositivo). Os gaps de papéis novos (`gestor`,
`lideranca_comunitaria`, `agente_arrecadador` na §1) e de escopo por
`place_id` no PocketBase seguem como tarefas próprias abaixo.

## 4. Próxima sequência recomendada (pós-SEC-3)

1. Expandir vinculação `posto-NN` para novos aparelhos da frota que entrarem em campo (via aba **Tablets** do `/painel`).
2. Abrir tarefa específica para escopo por `users.place_id` em `gerente`/`operador` e trava de `status`/`approved_at` em `places` para `gerente`.
3. Consolidar a atualização formal de `ACCESS_MATRIX.md` (§1 e §3) na #13/#170 com o mantenedor.
