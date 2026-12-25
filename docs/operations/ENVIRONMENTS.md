# Ambientes — builds staging/produção sem retrabalho de credenciais

- **Tarefa:** [Issue #39](https://github.com/rafaloct/jalapao-monitor-v2/issues/39)
- **Invariante central (condição):** nenhuma credencial entra no build —
  **válido somente a partir do merge do PR #38 (Issue #24)**, que remove o
  fallback de PIN. Na main sem esse merge, `GESTOR_PIN` ainda existe e um
  APK de produção ainda levaria credencial embutida se compilada com o
  dart-define antigo. Trocar de ambiente = trocar o arquivo de configuração
  externo; nunca reeditar código, senha ou PIN.

- **Atualização 2026-11-17 (loop):** domínios reais
  `*.ipexdesenvolvimento.cloud` incorporados ao mapa §1.1 — os
  `env/*.example.json` já estão versionados com eles.

## 1. Modelo

| Camada | Configuração | Credencial |
|---|---|---|
| App Flutter | `env/<ambiente>.local.json` → `--dart-define-from-file` | Nenhuma — auth do gestor é conta PocketBase individual |
| Hub Next.js | `hub/.env.local` / `.env.production` (gitignored) | Nenhuma em `NEXT_PUBLIC_*` |
| PocketBase | Config do servidor (fora do repo) | Contas/tokens vivem no backend — rotação não exige rebuild |

"Não há senha a trocar em staging vs produção" é uma propriedade **do modelo**:
o build carrega apenas URLs; credenciais são emitidas pelo servidor e revogáveis.

### 1.1 Domínios reais — mapa staging/produção

Produção do PocketBase e do pay-api: **Dokploy**, serviço
`jalapao-restore-migracao`, desde 2026-12-25 (ver
[DOKPLOY_RUNBOOK.md §2.5](DOKPLOY_RUNBOOK.md)). A VM GCP `jalapao-prod`, usada de
2026-12-11 até então, não recebe mais tráfego. Staging e o Hub (staging e
produção): também **Dokploy**, no host ipex (`46.202.150.132`), projeto
`jalapao-monitor`, compose versionado em `ops/dokploy/docker-compose.yml`.
DNS: records A na zona Cloudflare `ipexdesenvolvimento.cloud` (`pb-jalapao` e
`jalapao-pay` de produção sem proxy, conferido em 2026-12-25);
TLS terminado pelo Traefik/Dokploy (Let's Encrypt). Fonte:
[`ops/dokploy/README.md`](../../ops/dokploy/README.md).

| Ambiente | App Flutter | `PB_URL` do app | Hub (dashboard) |
|---|---|---|---|
| staging | flavor `staging` → pacote `br.gov.to.jalapao.jalapao_monitor.staging` | `https://pb-jalapao-staging.ipexdesenvolvimento.cloud` | `https://jalapao-staging.ipexdesenvolvimento.cloud` |
| production | flavor `production` → pacote `br.gov.to.jalapao.jalapao_monitor` | `https://pb-jalapao.ipexdesenvolvimento.cloud` | `https://jalapao.ipexdesenvolvimento.cloud` |

- Os `env/*.example.json` versionados já carregam esses valores — a cópia
  para `*.local.json` (§2) é o mecanismo de **override local**, não de
  descoberta de hostname.
- No Hub, `NEXT_PUBLIC_PB_URL` de cada ambiente é a URL pública do
  PocketBase **do mesmo ambiente** (§4) — build-time, exige rebuild ao trocar.
- Branch por ambiente no Dokploy (conforme comentário do compose): staging
  ← `develop`, production ← `main` — confirmar no painel antes de deploy.
- `*.neruds.org` resta só como histórico em `CLOUDFLARE_BACKEND.md` (e
  boletins NERUDS): é a implantação anterior via Cloudflare Tunnel no VPS
  srv1011336 — não faz parte do mapa canônico app-facing acima (#46).

## 2. Arquivos de ambiente do app

```bash
cp env/staging.example.json    env/staging.local.json
cp env/production.example.json env/production.local.json
```

Os `*.example.json` já apontam para os domínios reais do mapa §1.1. Os
`*.local.json` são gitignored (`env/*.local.json`) e servem para **override
local**: backend sintético (`http://localhost:8090`), emulador Android
(`http://10.0.2.2:8090`) ou qualquer PB de teste — edite apenas o
`.local.json`, nunca o `.example.json`. Para override pontual sem arquivo,
`--dart-define=PB_URL=...` também é aceito (ver DEVELOPMENT.md §E2E).
Conteúdo permitido: somente valores não secretos (`PB_URL`, futuros flags
de ambiente).

## 3. Builds

O projeto tem **flavors Android** (`staging`/`production` em
`android/app/build.gradle.kts`): staging instala como
`br.gov.to.jalapao.jalapao_monitor.staging` — pacote separado com Hive e
secure storage próprios. Sem isso, instalar produção sobre staging herdaria
todo o estado local (visitas, config, sessão) do ambiente errado.

```bash
# Staging — pacote .staging, PB de staging
flutter run     --flavor staging    --dart-define-from-file=env/staging.local.json
flutter build apk --flavor staging  --dart-define-from-file=env/staging.local.json

# Produção — pacote sem sufixo, PB de produção
flutter build apk --release --flavor production \
  --dart-define-from-file=env/production.local.json
```

Com flavors declarados em `android/app/build.gradle.kts`, `--flavor` é
**obrigatório** em `flutter run`/`flutter build` — o comando sem flavor
falha no Gradle. `--dart-define-from-file` carrega as chaves do JSON como
dart-defines de build-time (`PB_URL` → `AppConfig.pbUrl`); trocar de
ambiente = trocar flavor + arquivo, sem reeditar código.

Critério de promoção: o build de produção difere do de staging **somente** no
flavor e no arquivo `env/*.local.json`. Qualquer diferença além disso indica
configuração vazada para o código — tratar como bug.

## 4. Hub

Dev local:

```bash
cd hub
cp .env.example .env.local    # NEXT_PUBLIC_PB_URL=http://127.0.0.1:8090
```

Staging/produção no Dokploy: `NEXT_PUBLIC_PB_URL` é variável de ambiente do
serviço Compose **por ambiente** — chega ao `next build` via build arg
(`ops/dokploy/docker-compose.yml` → `ops/dokploy/hub.Dockerfile`); valor em
runtime não surte efeito no bundle. Valores do mapa §1.1:

| Ambiente | `NEXT_PUBLIC_PB_URL` |
|---|---|
| staging | `https://pb-jalapao-staging.ipexdesenvolvimento.cloud` |
| production | `https://pb-jalapao.ipexdesenvolvimento.cloud` |

Build local de verificação apontando para staging:

```bash
cd hub && NEXT_PUBLIC_PB_URL=https://pb-jalapao-staging.ipexdesenvolvimento.cloud npm run build
```

`NEXT_PUBLIC_PB_URL` carrega apenas a URL pública do backend — por definição
`NEXT_PUBLIC_*` vai para o bundle do cliente, logo **jamais** recebe senha ou
token.

## 5. Promoção staging → produção (checklist)

- [ ] Mesmo SHA de código nos dois builds (só `env/*.local.json` difere)
- [ ] `PB_URL`/`NEXT_PUBLIC_PB_URL` de produção usam os domínios HTTPS do mapa §1.1 — TLS via Traefik/Dokploy com DNS proxied no Cloudflare ([ops/dokploy/README.md](../../ops/dokploy/README.md)); caminho alternativo tunnel: [CLOUDFLARE_BACKEND.md](CLOUDFLARE_BACKEND.md)
- [ ] Contas PocketBase de produção criadas como **individuais** (matriz §5.5)
      — staging usa contas sintéticas separadas, nunca as mesmas
- [x] Cleartext Android removido do manifesto principal (PR #48, #46;
      exceções só staging/emulador e e2e/loopback, travadas por
      `test/architecture/cleartext_guard_test.dart`)
- [ ] Sem valor de segredo em `git grep` no diff de promoção

## 6. Rotação de credenciais — o que NÃO exige rebuild

| Evento | Ação | Rebuild? |
|---|---|---|
| Rotacionar senha de gestor | PocketBase Admin → usuário | Não |
| Revogar acesso de tablet/usuário | Desabilitar a conta ou trocar a senha no backend — tokens PocketBase são stateless (não há "sessão a deletar" server-side); o app descarta o token persistido na próxima revalidação (#24) | Não |
| Trocar URL do backend | Novo build só com outro `env/*.local.json` | Sim — mas é só config |
| Vazamento de credencial de staging | Rotacionar no PB de staging | Não |

Tokens de vida curta com refresh rotativo (matriz §5.3) são o desenho-alvo do
pareamento de dispositivos — ainda dependente da decisão D-E da ADR.

## 7. Não implementado aqui

- CI de build (workflow exige scope `workflow` no token GitHub — pendente
  junto ao widening de `flutter test`).
- Assinatura de release do APK — tarefa própria com autorização específica
  (DEVELOPMENT.md §Build).
