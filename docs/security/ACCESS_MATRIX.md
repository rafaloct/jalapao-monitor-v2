# Matriz de acesso — papel × recurso × ação

- **Status:** `APROVADO` — ata de decisão registrada pelo mantenedor na
  [Issue #13](https://github.com/rafaloct/jalapao-monitor-v2/issues/13)
  (2026-10-06): matriz de acesso e modelo de provisionamento §5 aprovados
  na versão entregue pelo [PR #29](https://github.com/rafaloct/jalapao-monitor-v2/pull/29)
  (merge `793958c`). Decisões D1–D4 e D6–D7 aprovadas por Rafael em 2026-12-19 (ata LGPD); implementação pendente onde aplicável (§8).
- **Tarefa de elaboração:** [Issue #19](https://github.com/rafaloct/jalapao-monitor-v2/issues/19)
- **Base:** `main @ a6d9bfe1507f9d75e6d4a872c17501c435204634`; reconciliada com a
  ADR 0001 (`docs/adr/0001-authoritative-backend.md`, [PR #28](https://github.com/rafaloct/jalapao-monitor-v2/pull/28)).
- **Escopo:** definição de acesso. Não altera usuários, regras de banco, segredos
  ou dispositivos.
- **Emenda #170 (2026-12-18):** decisão do mantenedor Rafael, opção 1 da
  [Issue #170](https://github.com/rafaloct/jalapao-monitor-v2/issues/170) —
  **emendar esta matriz** para conceder escrita territorial a `coordenador` e
  `admin` nos recursos de governança operacional dos contratos de comandos
  (§3, linhas `maintenance.*`/`incident.*`/`decision.*`/`workflow.*`), em vez
  de restringir os contratos a `admin`. Base da emenda: `main @ 6aab905`.
  A imposição em código foi entregue no
  [PR #345](https://github.com/rafaloct/jalapao-monitor-v2/pull/345)
  (merge `e8a7076`, commit `3d9f5b8`, governança T11/T12) e no
  [PR #350](https://github.com/rafaloct/jalapao-monitor-v2/pull/350)
  (merge `022eb47`, commit `8b1aefe`, operacional T1/T2/T5 e leitura da
  confirmação): `api/app/auth.py` impõe papel/escopo em todo
  `POST /v1/commands`, com testes em `api/tests/test_commands_auth.py` e
  `api/tests/test_commands_auth_operational.py` executados no CI pelo
  job `ci/api` (`.github/workflows/ci.yml`). Isto **não** afirma deploy nem uso
  operacional da API v1: o registro de tokens por env é scaffold
  fail-closed, não o provisionamento §5, e os limites do que ainda não é
  imposto estão em §3.1 — nenhuma tabela PROPOSED vira autorização efetiva
  além do que §3.1 lista como imposto.

## 1. Papéis

| Papel | Quem é | Dispositivo/vínculo |
|---|---|---|
| `operador` | Monitor/guarda operando um atrativo | Tablet cadastrado, 1 atrativo por sessão |
| `gerente` | Responsável por um empreendimento/atrativo | App; auth individual |
| `coordenador` | Coordenação territorial (UFT/FAPT/SEPLAN) | Hub web; auth individual |
| `pesquisador` | Equipe de pesquisa | Exportações/visões de pesquisa; sem PII operacional |
| `agencia_guia` | Agência ou guia com reservas/check-in | Token de empreendimento ou conta limitada |
| `display_tv` | Tela pública do atrativo | Dispositivo de exibição, sem pessoa |
| `turista` | Público; acesso via QR/token público | Sessão anônima de leitura |
| `admin` | Administrador técnico | Acesso privilegiado auditado |

## 2. Classes de dados

| Classe | Conteúdo | Exemplos no schema atual |
|---|---|---|
| `publico` | Nome do local, tipo, capacidade, ocupação/status agregado, horário | `places.name/type/capacity_total/operating_hours`, status de fila agregado |
| `operacional` | Eventos de fluxo, tempos, pax, notas operacionais | `visits`, `place_visits`, `reservations` (sem contato) |
| `pii` | Identificadores de pessoa | `reservations.guest_name`, `reservations.contact_phone`, `places.owner_name`, `places.contact_phone`, `visits.group_name`, `place_visits.group_name`, `reservations.notes` (campos livres que **podem conter nomes/telefones** — tratar como PII até minimização declarada) |
| `pesquisa` | Dados para estudo, preferencialmente agregados/anonimizados | `origin_city`, séries temporais agregadas |
| `admin` | Credenciais, tokens, regras, backups | Secrets, tokens de sessão, exports completos |

**Regra central:** `pii` nunca entra em visões públicas (TV, turista, agregados)
nem em exportações de `pesquisa` sem minimização — separação exigida pela #13.

## 3. Matriz papel × recurso × ação

Legenda de ações: `C`=criar, `R`=ler, `U`=atualizar, `X`=excluir, `A`=aprovar/administrar,
`E`=exportar, `S`=assinar eventos. Escopo entre parênteses: `atr`=próprio atrativo,
`emp`=próprio empreendimento, `ter`=território, `self`=próprios registros, `agg`=agregado.
`—` = proibido. Ref `T#` = cenário de teste planejado (§7).

| Recurso / ação | operador | gerente | coordenador | pesquisador | agencia_guia | display_tv | turista | admin |
|---|---|---|---|---|---|---|---|---|
| `places` catálogo público (D:publico) | R(atr) T1 | R(emp) T2 | R(ter) T3 | R(ter) T4 | R(agg) T5 | R(atr) T6 | R(atr) T7 | R(ter) |
| `places` criar/editar cadastro | — | C,U(emp) **exceto `status`/`approved_at`** T2 | A(ter) T3 | — | — | — | — | A(ter) |
| `places` alterar `status`/`approved_at` | — | — | A(ter) T3 | — | — | — | — | A(ter) |
| `places` aprovar/rejeitar | — | — | A(ter) T3 | — | — | — | — | A(ter) |
| `place_visits`/`visits` registrar fluxo | C,U(atr) T1 | — | R(ter) T3 | — | — | — | — | R(ter) |
| `place_visits`/`visits` ler operacional | R(atr) T1 | R(emp) T2 | R(ter) T3 | R(agg) T4 | — | R(agg,atr) T6 | — | R(ter) |
| `reservations` criar/check-in/out | C,U(atr) T1 | C,U(emp) T2 | R(ter) T3 | — | C,U(self) T5 | — | R(self) T7 | R(ter) |
| `reservations` PII (nome/telefone) | R(atr) T1 | R(emp) T2 | R(ter) T3 | — | R(self)¹ T5 | — | — T7 | R(ter) |
| API de comandos (alvo #18) | executar(atr) T1 | executar(emp) T2 | executar(ter) nos recursos de governança abaixo; R(ter) nos demais T11 | — | executar(self) T5 | — | — (auto-serviço só após desenho do #5 — D7) | executar(ter) T11 |
| `maintenance.*`/`maintenance_plan.*`/`supplier.*` (contrato `maintenance-events.md` §8.1) | C,U(atr) só corretiva/ocorrência e tarefa do turno; R(atr) planos/fornecedores reduzidos | C,U(emp); verificar(emp) sem auto-verificar `critical` havendo outro verificador | C,U(ter) incl. `supplier scope="territory"`; verificar/cancelar/corrigir(ter) T11 | — | — | — | — | C,U(ter) + auditoria T11 |
| `incident.*`/`decision.*` (contrato `incident-decision-events.md` §7.1) | reportar/acknowledge(atr), sem auto-verificar `critical` | reportar/acknowledge/verificar/fechar(emp); `decision.record`(emp) só `limit_change`/`incident_resolution` — nunca `temporary_closure`/`reopening`/`policy` territorial T12 | C,U(ter) qualquer `scope`/`kind`, incl. `temporary_closure`/`reopening` T11 | — | — | — | — | C,U(ter) + auditoria T11 |
| `workflow.*` fechamento/reabertura (contrato `closure-workflow.md` §8.1) | — T12 | pause/resume(emp) curto e `declare_interest`(emp) `unverified`; nunca close/reopen T12 | C,U(ter) incl. initialize/close/start_recovery/reopen **com `decision_ref` válido** e trava CLPI/AUD-5 T11 | — | — | — | — | C,U(ter) com `decision_ref` válido T11 |
| Eventos realtime operacionais | S(atr) T1 | S(emp) T2 | S(ter) T3 | — | — | S(agg,atr) T6 | — | S(ter) |
| Hub dashboard | — | R(emp) T2 | R(ter) T3 | — | — | — | — | R(ter) |
| Exportação CSV completa (D:operacional+pii) | — | E(emp) T2 | E(ter) T3 | — | — | — | — | E(ter) |
| Exportação de pesquisa (D:pesquisa, minimizada) | — | — | E(ter) T3 | E(ter) T4 | — | — | — | E(ter) |
| Display/TV visão pública (D:publico+agg) | — | — | — | — | — | R(atr) T6 | R(atr) T7 | — |
| QR/voucher (futuro #5) | emitir(atr) | emitir(emp) | R(ter) | — | emitir(emp) T5 | — | apresentar(self) T7 | R(ter) |
| Impressora térmica (futuro #6) | imprimir(atr) T1 | imprimir(emp) | — | — | — | — | receber via operador T7 | — |
| Mídia/snapshots (futuro #10) | capturar sob consentimento | — | R(ter, política) | R(minimizada) | — | — | consultar própria (direito) | administrar retenção |
| `devices` cadastro/pareamento/revogação | — | — | C,U(ter) T9 | — | — | — | — | A(ter) T9 |
| Administração backend (regras, backups, usuários) | — | — | — | — | — | — | — | A(ter) T8 |

¹ `R(self)` na linha de PII restringe-se a nome/telefone **dentro das reservas
criadas pela própria agência/guia** (dado que ela mesma informou no ato da
reserva). PII fora desse escopo é proibida — ver N3.

### 3.1 Imposição implementada na API v1 (PRs #345 e #350) e limites

Imposto hoje em `POST /v1/commands` (`api/app/auth.py`,
`api/app/routers/commands.py`), antes de dedup/persistência — recusa não
tem efeito colateral nem vaza confirmação de duplicata:

- **Credencial:** `Authorization: Bearer <token>`; o servidor guarda só o
  SHA-256 no registro `JALAPAO_API_COMMAND_TOKENS_JSON`
  (`actor_id`/papel/`place_ids` vêm do registro, nunca do cliente).
  Sem registro configurado ou com token inválido, **qualquer** comando é
  recusado `401 UNAUTHENTICATED` (fail-closed); registro inválido responde
  `503 AUTH_NOT_CONFIGURED`, nunca degrada para aberto. `actor_id` do
  envelope divergente do principal: `403 ACTOR_MISMATCH`.
- **Famílias de governança** (`maintenance.*`, `maintenance_plan.*`,
  `supplier.*`, `incident.*`, `decision.*`, `workflow.*`): verbo
  desconhecido na família é recusado `403 FORBIDDEN_ROLE`.
  `coordenador`/`admin` executam qualquer verbo conhecido em escopo
  territorial; `workflow.close`/`start_recovery`/`reopen` exigem
  `decision_ref` presente (`409 WORKFLOW_MISSING_DECISION` sem ele — N11).
- **`operador` (atr) / `gerente` (emp):** restritos aos `place_ids` do
  registro (`403 FORBIDDEN_PLACE` fora do escopo, resolvido também pelo
  contexto do evento de criação referenciado). `operador` só
  `maintenance.create/schedule/start/complete` e
  `incident.report/acknowledge` — sem `maintenance_plan.*`, `supplier.*`,
  `decision.*` nem `workflow.*`. `gerente` escreve `supplier.*` só com
  `scope="place"`, `decision.record/supersede` só `scope="place"` com
  `kind` `limit_change`/`incident_resolution` (nunca
  `temporary_closure`/`reopening`/`policy` — N12) e `workflow.*` só
  `pause`/`resume`/`set_visibility`/`declare_interest` (nunca
  initialize/close/start_recovery/reopen/correct — N12).
- **Demais papéis** (`pesquisador`, `agencia_guia`, `display_tv`,
  `turista`): nenhum comando de governança (`403 FORBIDDEN_ROLE`).
- **Administração backend:** prefixos `admin`/`system`/`user`/`backup`/
  `secret`/`rule` só para `admin` (N8/N11); nenhum comando administrativo
  está implementado no scaffold — o guarda existe para `coordenador`
  nunca alcançar essa família.
- **Famílias operacionais (T1/T2/T5, PR #350):** `operador`/`gerente`
  executam apenas com `place_id` no próprio escopo (payload ou contexto
  do evento de criação; sem `place_id` resolvível, `403 FORBIDDEN_PLACE`
  fail-closed); `agencia_guia` só `reservation.*`/`agency_arrival.*` e
  editar registro de outra agência é `403 FORBIDDEN_SELF` (N5, dono
  resolvido do contexto, não forjável pelo payload); `coordenador` não
  escreve operacional (leitura territorial; escrita é governança,
  `place.*` e `device.*` T9); `gerente` em `place.*` sem
  `status`/`approved_at`; família desconhecida é recusada para qualquer
  papel, inclusive `admin`. Testes:
  `api/tests/test_commands_auth_operational.py` (9 testes).
- **Leitura da confirmação (PR #350):**
  `GET /v1/commands/{idempotency_key}` exige token; só o dono do comando
  ou `coordenador`/`admin` reproduzem a confirmação, demais papéis
  recebem `404` (não confirma existência).

Ainda **não** imposto (não ler a matriz como garantia nestes pontos):

- `device_id` não é conferido contra credencial de dispositivo (N10 segue
  aberto para a API v1); o registro de tokens por env não é o
  provisionamento §5 (pareamento, contas pessoais, MFA/D6).
- Validade substantiva do `decision_ref` (existência, `kind`, verificação,
  trava CLPI/AUD-5), proibição de auto-verificação de `critical` havendo
  outro verificador, duração curta de `workflow.pause/resume` do `gerente`
  e `declare_interest` apenas `unverified` são semântica por comando dos
  contratos, fora deste scaffold — só a presença do `decision_ref` e os
  verbos/papéis/escopos acima são impostos.

## 4. Casos negativos explícitos

| # | Caso proibido | Teste |
|---|---|---|
| N1 | Operador lê/escreve atrativo que não é o seu | T1 |
| N2 | Gerente acessa dados de outro empreendimento | T2 |
| N3 | Turista/TV recebe qualquer PII; agência recebe `guest_name`/`contact_phone` **fora** das reservas próprias (`self`) | T5–T7 |
| N4 | Pesquisador exporta PII operacional | T4 |
| N5 | Agência edita reserva que não é sua (`self`) | T5 |
| N6 | Display/TV recebe registro individual ou PII | T6 |
| N7 | Turista escreve qualquer recurso fora do próprio voucher | T7 |
| N8 | Qualquer papel ≠ admin altera regras, usuários ou backups | T8 |
| N9 | Token público enumerável acessa dados de outros turistas | T7 |
| N10 | Sync/write sem autenticação de dispositivo | T1/T8 |
| N11 | `coordenador` altera regras, usuários, backups ou secrets (só `admin`, N8); fecha/reabre atrativo sem `decision_ref` válido; auto-verifica incidente/manutenção `critical` havendo outro verificador; acessa PII fora do escopo territorial operacional | T11 |
| N12 | `gerente`/`operador` emite `decision.record(temporary_closure\|reopening\|policy territorial)`, `workflow.close/reopen/initialize` ou escrita territorial fora do próprio `emp`/`atr` | T12 |

## 5. Provisionamento e recuperação (sem credencial privilegiada no cliente)

Proposta para substituir o modelo atual — nada embarcado no APK concede privilégio:

1. **Cadastro de dispositivo:** admin/coordenador gera código de pareamento único e
   curto (uso único, expiração curta) por tablet.
2. **Pareamento:** o app troca o código por token de dispositivo vinculado
   (tablet + papel `operador` + atrativo), de vida curta e rotacionável — nunca
   credencial de usuário privilegiado.
3. **Renovação:** refresh rotativo server-side; token vazado revoga-se sem
   redistribuir app.
4. **Recuperação/perda:** revoga o token do dispositivo e emite novo pareamento;
   nenhuma credencial fica "no cliente" além do próprio token revogável.
5. **Contas pessoais (gerente/coordenador/pesquisador):** credenciais individuais
   no backend, MFA avaliável para `admin`/`coordenador`; sem conta compartilhada.
6. **Transição:** o fallback de PIN local só pode ser removido após este modelo
   aprovado (#24) — ver risco R1.

## 6. Riscos documentados do baseline (a verificar, não padrão)

| # | Risco observado em `a6d9bfe` | Evidência |
|---|---|---|
| R1 | ~~Fallback de PIN local com valor padrão literal não vazio; login local ocorre antes da auth PocketBase e concede fluxo de gestor sem servidor~~ **Resolvido na #24**: autenticação exclusiva por conta PocketBase; ver `docs/security/CREDENTIAL_TRANSITION.md` | `lib/services/auth_service.dart` |
| R2 | ~~Regras de collection **abertas** (`""`) documentadas — qualquer cliente escreve/lê sem autenticação; `SyncService` envia sem token~~ **Fechamento em camadas (SEC-1/2/3)**: exclusões bloqueadas (`1797500000`), catálogos restritos (`1797050000`), tablets vinculados a contas `posto-NN` (`DeviceSession`), conta de serviço no servidor do Hub e migration SEC-3 (`1797800000_sec3_fechar_acesso_anonimo.js`) fechando leitura/escrita anônimas nas 18 collections operacionais (escopo por `place_id` fica para etapa posterior) | `docs/POCKETBASE_SCHEMA.md`, `ops/pocketbase/pb_migrations/1797800000_sec3_fechar_acesso_anonimo.js` |
| R3 | ~~Aprovação de `places` em modo PIN retorna sucesso silencioso apenas local (falso positivo operacional)~~ **Resolvido na #24**: aprovação exige resposta do servidor | `auth_service.approvePlace` |
| R4 | ~~Transporte HTTP cleartext configurável~~ **Removido do app de produção (PR #48, #46)**: manifesto principal sem `usesCleartextTraffic`/`networkSecurityConfig`, `env/*.example.json` HTTPS no mapa `*.ipexdesenvolvimento.cloud`; exceções só nos flavors `staging` (emulador 10.0.2.2) e `e2e` (loopback), travadas por `test/architecture/cleartext_guard_test.dart`. Default `PB_URL=http://localhost:8090` é só dev sem dart-define. Restam na #46: evidência de painel Zero Trust/rate limit e validação de campo datada | `lib/config/app_config.dart`, `android/`, `test/architecture/cleartext_guard_test.dart` |
| R5 | ~~Hub protegido por senha única compartilhada (`NEXT_PUBLIC_HUB_PASSWORD`), sem papel nem auditoria~~ **Resolvido**: `/painel` e `/pagamentos` usam login por conta PocketBase e papel via `/login` (`painel-access.ts`, `payments-rbac.ts`) com proxy `/api/pb`; leituras públicas rodam no servidor via conta de serviço | `hub/src/lib/painel-access.ts`, `hub/src/lib/payments-rbac.ts` |
| R6 | Duplicata multi-tablet na janela de sync de 30s — mitigável por dedup server-side (#18), continua limitação | `docs/ARCHITECTURE.md` |
| R7 | Dados pessoais (`guest_name`, `contact_phone`) coexistem sem separação PII×pesquisa | `docs/POCKETBASE_SCHEMA.md` |

## 7. Cenários de teste (T1/T2/T5/T11/T12 implementados na API v1; demais planejados)

| # | Cenário | Verifica |
|---|---|---|
| T1 | Operador autenticado no atrativo A cria/lê fluxo de A; tenta ler/escrever atrativo B | linha operador; N1, N10 — **parcial na API v1** (PR #350): escopo operacional imposto em `POST /v1/commands`; leitura e N10 seguem planejados |
| T2 | Gerente do empreendimento E edita `places` de E e exporta dados de E; tenta empreendimento F | linha gerente; N2 — **parcial na API v1** (PR #350): escopo operacional e `place.*` sem `status`/`approved_at` impostos; exportação segue planejada |
| T3 | Coordenador lê/aprova/exporta em todo o território | linha coordenador |
| T4 | Pesquisador acessa exportação minimizada; tenta campo `contact_phone` | linha pesquisador; N4 |
| T5 | Agência cria/edita reserva própria; tenta reserva de terceiro | linha agencia_guia; N3, N5 — **parcial na API v1** (PR #350): escrita `self` imposta (`FORBIDDEN_SELF`); PII/leitura seguem planejadas |
| T6 | TV assina feed do atrativo; feed não contém registro individual nem PII | linha display_tv; N6 |
| T7 | Turista via token de voucher lê próprio status; enumera tokens alheios e endpoints internos | linha turista; N3, N7, N9 |
| T8 | Dispositivo sem token válido tenta escrever; papel comum tenta alterar regra/backup | linha admin; N8, N10 |
| T9 | Coordenador/admin cadastra dispositivo e emite código de pareamento; tablet pareado é revogado; token seguinte é rejeitado e re-pareamento emite novo | linha `devices`; §5 provisionamento |
| T10 | Operação em modo offline nunca marca item como salvo sem confirmação (cruza com ADR §5) | integridade transacional |
| T11 | Coordenador e admin executam comandos territoriais de manutenção, incidente/decisão e workflow (com `decision_ref` quando exigido); coordenador tenta alterar regra/usuário/backup e fechar sem `decision_ref` | emenda #170; N11 — **implementado** (PR #345): `api/tests/test_commands_auth.py::test_t11_*` (6 testes), job `ci/api` |
| T12 | Gerente tenta `temporary_closure`/`workflow.close` e operador tenta `workflow.*`; ambos são recusados (`FORBIDDEN_ROLE`) sem efeito colateral | emenda #170; N12 — **implementado** (PR #345): `api/tests/test_commands_auth.py::test_t12_*` (4 testes), job `ci/api` |

## 8. Decisões D1–D7 — aprovadas em 2026-12-19, implementação pendente

| # | Decisão | Onde se registra |
|---|---|---|
| D1 | Finalidade e base legal por classe de dado (LGPD), com responsável nomeado | #13 / documento jurídico próprio |
| D2 | Retenção de `pii` em `reservations` e de mídia (#10) | #13, epic #10 |
| D3 | Política de consentimento para mídia/snapshot e avisos ao turista | #10 |
| D4 | Direitos do titular (acesso/correção/exclusão) e prazo de resposta | #13 |
| D5 | ~~Aprovação desta matriz (versão/commit) e do modelo de provisionamento §5~~ **Resolvido**: ata na #13 (2026-10-06) | #13, depois #24 |
| D6 | MFA para `admin`/`coordenador`; política de sessão/token | #13 |
| D7 | Prazo de validade e escopo dos tokens públicos (QR); turista é leitura `self` — auto-reserva via QR (epic #5) só após desenho com confirmação do operador | #5 |

> **Atualização 2026-12-19:** D1–D4, D6 e D7 foram decididas por Rafael; ver [`ATA_DECISOES_LGPD_2026-12-19.md`](./ATA_DECISOES_LGPD_2026-12-19.md). MFA obrigatório para `admin`/`coordenador`, token QR de leitura `self` e vida curta. Implementação/prova e lacunas `[PREENCHER]` da ata seguem pendentes; esta nota não afirma código pronto.

**Contexto institucional (inputs do mantenedor, 2026-10-06):** o projeto atua no
âmbito UFT/NERUDS (Edital 02/2024 FAPT/SEPLAN, REDE DESER), com referência
acadêmica de Cleiton Milagres. **Nenhuma das decisões D1–D4 foi atribuída
automaticamente** a pesquisador ou orientador: a atribuição formal de
responsabilidade por proteção de dados, a base legal e os prazos de retenção
exigem validação da instância competente (UFT/NERUDS e, se aplicável, assessoria
jurídica). O agente pode preparar a minuta de perguntas e organizar finalidades
e categorias de dados; a aprovação é humana e institucional.
