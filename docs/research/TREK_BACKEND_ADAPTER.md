# Adaptador de backend TREK (ideação)

Branch `agent/idea-trek-backend` — protótipo + análise. Não é decisão de
arquitetura: a troca de backend depende de ADR aprovada (#18/#2), e este
documento é o insumo técnico para essa discussão.

## O que muda no checkout

- `lib/services/monitor_backend.dart` (novo): abstração `MonitorBackend`
  com duas implementações —
  - `PocketBaseMonitorBackend`: o update→create-on-404 de sempre,
    byte-a-byte o comportamento atual;
  - `TrekMonitorBackend`: `PUT {TREK_URL}/api/monitor/<collection>/<id>`
    com `Authorization: Bearer <jwt>`. Um PUT é o upsert inteiro — o
    servidor resolve insert-vs-update pelo id que o tablet manda.
  - `TrekAuthSession`: `POST /api/auth/login` → token Bearer + provider
    para o backend.
- `lib/services/sync_service.dart`: os quatro blocos update/create
  viram `_backend.upsert(collection, id, body)`. Fila Hive, `isSynced`,
  timer de 30s, `SyncService.legacy` e o caminho PocketBase default
  ficam intactos. `SyncService.trek(...)` injeta o backend novo.
- `lib/config/app_config.dart`: `TREK_URL` via `--dart-define`
  (default `http://localhost:3001`). Nenhuma credencial via dart-define —
  mesmo invariante de segurança do PB_URL.

## Mapeamento de rotas

| Coleção PocketBase | Rota TREK | Verbo |
|---|---|---|
| `places` | `PUT /api/monitor/places/:id` | upsert |
| `visits` | `PUT /api/monitor/visits/:id` | upsert |
| `place_visits` | `PUT /api/monitor/place-visits/:id` | upsert |
| `reservations` | `PUT /api/monitor/reservations/:id` | upsert |

Os corpos são os mesmos `toJson()` de hoje: o schema do TREK foi modelado
a partir dos campos do PocketBase (inclui `is_estimated` como boolean na
API; o servidor converte para a coluna inteira). O limite de 15 chars de
id do PocketBase **não existe no TREK** (`monitorIdSchema` aceita até 64) —
a sanitização de UUID legado fica inócua e pode ser removida depois, mas
não atrapalha.

## Autenticação

- Curto prazo (piloto): `POST /api/auth/login {username, password}` →
  `{token}`; Bearer nas escritas. A conta no TREK assume o papel do gestor.
- Provisionamento estável: `POST /api/auth/api-tokens` emite uma chave
  permanente por tablet (coordenador revoga sem trocar senhas). É o
  equivalente funcional às contas de serviço que a ACCESS_MATRIX pede,
  sem credencial embarcada — a chave entra no tablet no provisionamento,
  não no binário.
- O TREK não tem o conceito de `role` do PocketBase; o gate por papel
  (gestor/coordenador/admin) do `AuthService` precisaria de endpoint
  próprio no TREK (`GET /api/auth/me` devolve o usuário — papéis finos
  ficam para a ADR de autorização).

## O que se preserva

- Hive local e adaptadores gerados (intocados).
- Semântica idempotente: update→create no PB, PUT no TREK — em ambos um
  reenvio do mesmo estado converge sem duplicata.
- UTC no arame; o dashboard do TREK resolve o "hoje" em
  `America/Sao_Paulo` server-side (`shared/src/monitor/monitor-tz.ts`),
  mesma política de `hub/src/lib/tz.ts`.
- `SyncService.trek` é opt-in: o caminho default continua PocketBase, e o
  A/B convive no mesmo binário por dart-define + construtor.

## Leitura (sync-down do catálogo)

`MonitorBackend.listPlaces({status})` cobre o download de places ativos
que os tablets de operador fazem a cada 60s (`syncDownActivePlaces`). No
PocketBase é o `getFullList(filter: 'status = "active"', sort: 'name')` de
sempre; no TREK é `GET /api/monitor/places?status=active` com Bearer —
mesma resposta `{'id', ...campos}` que o app consome hoje.
`PlaceProvider.trek(session: ...)` injeta o backend nos dois sentidos.

## Limitações conhecidas do protótipo

- `dart:io` `HttpClient` sem `http`/`dio` — proposital, para não mexer em
  pubspec; a versão de produção deve trocar por `http` com timeout/retry.
- Sem backoff: o ciclo de 30s já é o retry; falha mantém a linha
  não-sincronizada, como hoje.
- Aprovação/rejeição de places (`AuthService.approvePlace`/`rejectPlace`/
  `upsertPlace`/`fetchPendingPlaces`) segue no PocketBase + login próprio —
  migrar essas operações depende da decisão de autorização na ADR (o TREK
  tem `PUT /places/:id`, então o fluxo vira um upsert com o status final,
  mas o gate por papel precisa existir no servidor antes).
- Multi-tablet no mesmo atrativo: a janela de duplicidade de 30s existe
  nos dois backends — a recomendação operacional não muda.

## Verificação local

```bash
flutter analyze          # 0 erros; 23 achados info/warning ≤ baseline 112
flutter test test/services test/models   # 64 testes — verde
```

Cobertura dos testes novos (`test/services/monitor_backend_test.dart` +
`test/services/sync_service_test.dart`, servidor HTTP falso em localhost
no padrão de `auth_service_test.dart`): rota e Bearer do PUT, mapeamento
`place_visits` → `place-visits`, encoding de ids, retry idempotente, 5xx
mantém a fila, 401 exige novo login, coleção desconhecida, `listPlaces`
com e sem filtro, login do `TrekAuthSession` alimentando o backend, e a
semântica Hive do SyncService (`isSynced` só após confirmação, `onError`
em falha).

Smoke de integração sintético: `TREK_URL=http://10.0.2.2:3001` apontando
para o TREK dev (porta 3001), login por `TrekAuthSession`, upsert de um
`place_visits` e conferência em `GET /api/monitor/dashboard`.
