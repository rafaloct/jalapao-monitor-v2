# J-8 — Smoke app↔PocketBase PRODUÇÃO

Evidência do smoke da camada de dados contra o PocketBase de **produção**
(`https://pb-jalapao.ipexdesenvolvimento.cloud`) + build do APK flavor
`production`, conforme a linha J-8 da fila. Ciclo LOOP em 2026-11-19,
checkout `develop`.

## Base prod NÃO está vazia (resposta direta da tarefa)

Contrariando a hipótese da fila, produção já contém os **5 places migrados**
(4 `active` + 1 `approved` — mesma migração do staging) **e dados reais de
campo**:

| Collection | totalItems | Leitura |
|---|---|---|
| `places` | 5 | 4 active: Cachoeira do formiga, Fervedouro Beija Flor, Fervedouro Buritis, Fervedouro Macaúbas · 1 approved: Fervedouro Buritis (duplicata legada da migração) |
| `place_visits` | 200 | Dados reais de fluxo (contadores/reservas do app v2) |
| `visits` (legado) | 127 | Dados reais do fluxo fervedouro fila→água→concluído |
| `reservations` | 0 | Sem reservas registradas ainda |

Implicação operacional: prod é ambiente vivo. O harness prod foi escrito
**read-only no plano de dados** (nenhum write em `places`/`place_visits`/
`visits`/`reservations`) — ao contrário do harness de staging do J-3, que
criava um `place_visit` sintético.

## Build flavor `production` — PASS

```bash
flutter build apk --debug --flavor production \
  --target-platform android-arm64 \
  --dart-define-from-file=env/production.local.json
```

- Resultado: `build/app/outputs/flutter-apk/app-production-debug.apk`
  (97.974.506 bytes, arm64-v8a) — task Gradle `assembleProductionDebug`,
  exit 0, ~164s.
- `env/production.local.json` (gitignored, espelha o `.example` versionado):
  `{"PB_URL": "https://pb-jalapao.ipexdesenvolvimento.cloud"}`.
- PB_URL conferida embutida no APK: `strings kernel_blob.bin` →
  `https://pb-jalapao.ipexdesenvolvimento.cloud` (applicationId
  `br.gov.to.jalapao.jalapao_monitor`, sem sufixo `.staging`).
- Debug (não release) por paridade com o APK staging do J-3 — o flavor
  `production` controla ambiente/pacote, não o build type. Release exige
  decisão de signing (hoje o buildType release usa chave debug — TODO
  documentado em `android/app/build.gradle.kts`).
- Warnings de toolchain pré-existentes (Gradle 8.14/AGP 8.11.1/KGP 2.2.20
  abaixo dos mínimos futuros; NDK 27 vs 28 exigido pelo integration_test) —
  não tratados neste ciclo (fora de escopo).

## Harness de camada de dados — `tooling/production/app_prod_verify.dart`

Cobertura pedida pela tarefa: **health, sync-down places, auth gate**.

### Run 1 — somente leitura: 7/7 PASS

```bash
dart run tooling/production/app_prod_verify.dart        # exit 0
```

```
PASS  GET /api/health — 200 API is healthy.
PASS  sync-down places status=active → Place.fromJson — 4 places
PASS  Place.fromJson em TODOS os places — 5/5
PASS  inventário place_visits (read-only) — totalItems=200
PASS  inventário visits (read-only) — totalItems=127
PASS  inventário reservations (read-only) — totalItems=0
PASS  login inválido → 400 → msg "Credenciais inválidas"
SKIPPED  auth+gate conta sem papel — requer --with-auth-user
BLOCKED  login gestor bem-sucedido — sem credencial gestor no ambiente
```

### Run 2 — com `--with-auth-user`: 8/8 PASS

```bash
dart run tooling/production/app_prod_verify.dart --with-auth-user   # exit 0
```

O flag habilita o único write do harness: self-register de
`e2e-loop-j8@example.invalid` via `createRule` pública de `users` (role
sempre vazio — a rule nega `role` no body), nome "E2E LOOP J8 (sem papel -
deletar)", removível pelo painel admin. Prova: `authWithPassword` OK →
`pb.authStore.record.data['role']` vazio → o gate de papel do
`AuthService.login` (gestor/coordenador/admin) **negaria** acesso — o app
mostraria "Conta sem permissão de gestor". Paridade com o J-3 em staging,
que cobria o mesmo caminho.

Observação de config: a `createRule` pública de `users` está igualmente
aberta em prod (risco documentado do baseline — não introduzido por este
ciclo).

## Gates do protocolo (§3)

| Gate | Resultado |
|---|---|
| `tooling/ci/lock_check.sh` | PASS — pubspec.lock imutável |
| `flutter analyze` / `analyze_ratchet.sh` | PASS — 18 achados vs baseline 112, 0 erros |
| `format_ratchet.sh` | PASS — nenhum arquivo fora do baseline |
| `flutter test test/models` | PASS — 35/35 |

## O que NÃO está provado (limites honestos)

- **Login gestor bem-sucedido em prod**: BLOCKED — sem credencial
  gestor/coordenador/admin no ambiente (mesmo limite do J-3/J-6; conta
  gestor sintética em staging segue `#manual` na fila). O caminho negativo
  (inválida→400, sem papel→gate nega) está provado.
- **Sync upload (offline→online) e check-in real**: não exercitados em
  prod — o J-3 provou esse caminho em staging; repetir escrita em prod
  poluiria dados reais de campo (200 place_visits).
- **Evidência visual do app em device**: escopo do J-9 (Device Farm no APK
  production arm64 gerado aqui).
- **`sort=-created` em `place_visits` via REST**: a collection retorna 400
  para ordenação por `created` (provável `sort` restrito nas rules) —
  sem impacto no app, que não usa esse sort; o inventário usa `perPage=1`.

## Artefatos

- `tooling/production/app_prod_verify.dart` — harness (re-executável;
  default read-only, `--with-auth-user` para o auth gate completo,
  `--pb` para apontar outro backend).
- `build/app/outputs/flutter-apk/app-production-debug.apk` — APK prod
  (build local, gitignored; entrada do J-9).
- Usuário sintético `e2e-loop-j8@example.invalid` em `users` prod —
  sem papel, marcado "(sem papel - deletar)".
