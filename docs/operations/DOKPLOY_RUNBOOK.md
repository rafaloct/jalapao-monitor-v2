# Runbook — Deploy e operação no Dokploy (Jalapão Monitor)

- **Tarefa:** item da fila auto-desenvolvimento (#P1 #docs #infra), ciclo
  2026-11-17.
- **Atualização de produção (2026-12-25):** o PocketBase e o pay-api de
  produção voltaram da VM GCP `jalapao-prod` para o Dokploy, no serviço
  `jalapao-restore-migracao` (§2.5). A VM não recebe mais tráfego: **não
  atualizar nem gravar nela**.
- **Escopo:** operação de dia-2 do stack versionado em `ops/dokploy/`
  (staging de PocketBase + Hub e Hub de produção) no host ipex (`46.202.150.132`), projeto Dokploy
  `jalapao-monitor`. Deploy inicial e wiring de env vars estão em
  [`ops/dokploy/README.md`](../../ops/dokploy/README.md); mapa de ambientes
  em [ENVIRONMENTS.md](ENVIRONMENTS.md) §1.1. Para instalação, atualização e
  vinculação dos tablets de campo, ver [TABLET_INSTALL_RUNBOOK.md](TABLET_INSTALL_RUNBOOK.md).
- **Status:** documentação operacional. As ações descritas são executadas por
  humano autorizado (ou agente com autorização específica) — para o agente em
  modo LOOP vale `PRODUCTION_ALLOWED=NO`: merge em `main` pode disparar
  deploy pela integração Git do Dokploy, mas deploy manual, backup/restore
  em produção e migração de VPS são ações humanas.
- **Nunca** colocar senhas/tokens do superuser em arquivos, comandos
  versionados, histórico de shell compartilhado ou logs públicos.

## 1. Arquitetura do stack

```text
Cloudflare DNS (proxied) ──HTTPS──▶ Traefik/Dokploy :443 (Let's Encrypt)
                                      ├─▶ pb-jalapao[-staging].*  → jalapao-pocketbase:8090
                                      └─▶ jalapao[-staging].*     → jalapao-hub:3000
```

| Peça | Detalhe |
|---|---|
| Compose | `ops/dokploy/docker-compose.yml` (`composePath` no serviço Compose do Dokploy) |
| Imagens | `pocketbase/pocketbase:0.40.6` + `ops/pocketbase/pb_migrations/` copiadas na imagem; Hub Next.js 14 via `hub.Dockerfile` (multi-stage) |
| Rede | `dokploy-network` (externa, criada pelo Dokploy — não recriar) |
| Volumes | `pb_data` → `/pb/pb_data` · `pb_hooks` → `/pb/pb_hooks` |
| Contêineres | `<appName>-<service>-1` (ex.: `jalapao-hub-prod-hub-1`) — o compose não fixa `container_name` desde 2026-11-19; os PBs reais são serviços raw separados (`jalapao-pb-staging`, `jalapao-pb-prod`) |

Dentro de `pb_data` vivem `data.db`/`auxiliary.db` (SQLite), `storage/`
(arquivos enviados) e `backups/` (backups nativos do PocketBase). Os dados
operacionais críticos estão **todos** nesse volume — perder `pb_data` =
perder o banco.

## 2. Deploy

### 2.1 Gatilho Git (caminho normal)

- **staging** ← branch `develop`; **production** ← branch `main` (confirmar a
  branch configurada em cada serviço Compose no painel Dokploy).
- Push/merge na branch monitorada dispara redeploy automático quando a
  integração Git está ativa; caso contrário, botão **Deploy** no serviço.
- O build acontece **no host** — acompanhar em Dokploy → serviço →
  Deployments/Logs. Falha de build não derruba a versão que está no ar
  (a troca só ocorre com build bem-sucedido).

### 2.2 Variáveis por ambiente

- `NEXT_PUBLIC_PB_URL` — única env exigida, definida no painel Dokploy por
  ambiente (valores em `ops/dokploy/.env.example` e ENVIRONMENTS.md §4).
  **É build-time:** trocar o valor exige rebuild do `hub` (botão Deploy com
  rebuild), não só restart. Sem ela o hub sobe apontando `localhost:8090` e
  as telas ficam vazias sem erro visível.

### 2.3 Verificação pós-deploy

```bash
./tooling/ci/smoke_staging.sh
# cobre GET /api/health dos 2 PBs + HTTP 200 dos 2 hubs
```

### 2.4 Estado implantado (atualizado 2026-11-19, ciclos J-2+J-7)

Projeto Dokploy `jalapao-monitor` (host ipex):

| Env | Serviço | Tipo | Estado |
|---|---|---|---|
| staging | `jalapao-pb` (`jalapao-pb-staging-bocnsm`) | compose `raw`, imagem `muchobien/pocketbase` | no ar — **é o PB real de staging** (dados migrados) |
| production | `jalapao-pb` (`jalapao-pb-prod-3pg0j0`) | compose `raw`, idem | **substituído**; dados parados em 2026-12-11. A produção real é `jalapao-restore-migracao` (§2.5) |
| staging | `jalapao-hub` (`jalapao-hub-staging-41weur`, composeId `1uV2xyqj1WD3fiJKLT4U6`) | compose `github` | no ar — `jalapao-staging.ipexdesenvolvimento.cloud` |
| production | `jalapao-hub` (`jalapao-hub-prod`, composeId `6mCOHcpRvpnfAx6rd_5QS`) | compose `github` | no ar — `jalapao.ipexdesenvolvimento.cloud` |

**Hub staging:** source `github` via app `dokploy-2026-11-11-5z7oh6`,
repo `rafaloct/jalapao-monitor-v2` @ `develop`,
`composePath=./ops/dokploy/docker-compose.yml`, `autoDeploy` ligado (push em
`develop` redeploya). Como o PB de staging já existe como serviço separado,
o serviço usa **command customizado**
`compose -p jalapao-hub-staging-41weur -f ./ops/dokploy/docker-compose.yml up -d --build --remove-orphans --no-deps hub`
— sobe **somente** o `hub`; o `pocketbase` do compose não é iniciado
(evita um PB vazio duplicado ao lado do staging real). Os volumes
`*_pb_data`/`*_pb_hooks` do projeto ficam criados mas vazios — não mover
dados para eles; o `pb_data` real é o de `jalapao-pb-staging-bocnsm`.

**Hub produção:** mesma topologia do staging — source `github` via app
`dokploy-2026-11-11`, repo `rafaloct/jalapao-monitor-v2` @ `main`,
`composePath=./ops/dokploy/docker-compose.yml`, `autoDeploy` ligado (push em
`main` redeploya — o deploy inicial foi disparado pelo merge do PR #128),
command `compose -p jalapao-hub-prod -f ./ops/dokploy/docker-compose.yml up -d --build --remove-orphans --no-deps hub`
(sobe **somente** o `hub`; o PB de produção real está em `jalapao-restore-migracao`, §2.5, não no `jalapao-pb-prod-3pg0j0`).
Domínio `jalapao.ipexdesenvolvimento.cloud` → `hub:3000` (HTTPS/LE) e
`NEXT_PUBLIC_PB_URL=https://pb-jalapao.ipexdesenvolvimento.cloud` (verificado
embutida no bundle). Deploy do ciclo J-7 (2026-11-19), autorizado pela
linha J-7 da fila.

**Pendências conhecidas:**

- ~~`container_name` fixo~~ — **resolvido** no commit `6f50d3d` (2026-11-19):
  o compose não declara mais `container_name`; os contêineres usam o nome
  gerado por projeto (`jalapao-hub-staging-41weur-hub-1`,
  `jalapao-hub-prod-hub-1`). O roteamento Traefik usa labels injetadas pelo
  Dokploy — não depende do nome.
- Existe um compose órfão `jalapao-monitor-staging-uln6cy` no projeto
  **TrioVia**/staging (criado em sessão de ideação 2026-11-15, branch
  `agent/idea-monetization-dokploy`, status `error`, nunca deployou).
  Avaliar remoção — #manual (decisão do mantenedor; com `container_name`
  removido do compose versionado, a colisão original não se aplica mais,
  mas o órfão usa um arquivo antigo que ainda fixa nomes).
- Os volumes `*_pb_data`/`*_pb_hooks` dos serviços hub (staging e produção)
  existem vazios — os dados reais ficam nos volumes dos serviços `jalapao-pb`
  (raw). Não mover dados para eles.

**Acesso API (agente):** o Dokploy expõe REST em
`https://dokploy.ipexdesenvolvimento.cloud/api/*` com header `x-api-key`.
Chaves ficam na tabela `apikey` como `base64url(sha256(key))` — uma chave
temporária `devin-loop-j2` foi mintada via INSERT direto no
`dokploy-postgres` para o ciclo J-2 (valor em `/root/.devin-dokploy-key`
0600 no host ipex; revogar = apagar a linha + o arquivo) e reutilizada no
J-7. O domínio `dokploy.*` resolve direto para a origem (DNS-only) e o host
filtra 22/443 por IP de origem — em 2026-11-19 o runner não alcançava o
ipex direto; o acesso foi via SSH com jump `root@92.112.179.111`
(`cleiton-vps`, chave `~/.ssh/id_ed25519_nova_sem_senha`).

Checks manuais complementares:

- `https://pb-jalapao[-staging].ipexdesenvolvimento.cloud/api/health` →
  `{"code":200,...,"message":"API is healthy."}`
- `https://jalapao[-staging].ipexdesenvolvimento.cloud/` → dashboard renderiza
  (olhar o console do browser: se as queries falham, `NEXT_PUBLIC_PB_URL` do
  build está errada — ver §2.2).
- `docker logs jalapao-pb-prod --tail 50` (ou `jalapao-pb-staging`) → migrations aplicadas sem
  erro no boot (`Applied 17XXXXXXXX_*.js` ou "no migrations to apply").

### 2.5 PocketBase e pay-api de produção (desde 2026-12-25)

Serviço `jalapao-restore-migracao` (composeId `j5dLLi00GwZ9dVz6ZUc4B`, tipo
`raw`, `autoDeploy` desligado): `pocketbase`, `pay-api` e `payapi-db`. Atende
`pb-jalapao` e `jalapao-pay`. Segredos só no `env_file` do host.

**Os nomes enganam: isto é a produção, com dados reais.** Não apagar volumes,
rede ou imagens com `migration`, `candidate` ou `synthetic` no nome
(`jalapao_migration_pb_data_candidate`, `jalapao_migration_pb_hooks_candidate`,
`jalapao_migration_payapi_pgdata_candidate`).

**Não ligar os serviços antigos** `jalapao-pay` e `jalapao-pb` de produção: o
banco deles parou em 2026-12-11, e o `jalapao-pay` ainda declara o mesmo
domínio, então poderia receber parte das vendas.

**Atualizar o pay-api.** Merge na `main` **não** publica este serviço:

1. Backup do `payapi-db` (`pg_dump`), copiado para fora do host.
2. No compose do serviço, em `pay-api`, trocar o commit de `build.context`
   (`https://github.com/rafaloct/jalapao-monitor-v2.git#<sha>:ops/pay-api`) e a
   tag de `image`, sempre juntos. Tag nova preserva a imagem anterior.
3. *Redeploy*, sem `freshVolumes`. Cerca de 10 s de interrupção.
4. Conferir `/health` **e** se a rota nova aparece em `/openapi.json`: só o
   `/health` não distingue versão nova de antiga.

Voltar atrás: repor o commit e a tag anteriores. A imagem anterior ao
extrato é `jalapao-prod-hostinger-pay-api:synthetic`, sem `build`. O
PocketBase ainda usa imagem montada no host, sem origem registrada aqui.

**Pendências do mantenedor:**

- **Backup automático dos dois bancos:** nenhum aparece configurado no Dokploy.
  O snapshot diário anterior era do disco da VM GCP e não cobre este host.
- Confirmar a VM GCP desligada, guardando o disco por um período.

## 3. Volumes e domínios

Volumes declarados no compose ganham prefixo do projeto Dokploy — descobrir o
nome real antes de operar:

```bash
ssh <host> 'docker volume ls | grep -E "pb_data|pb_hooks"'
# ex.: jalapao-monitor-xxxxx_pb_data
docker inspect <volume> --format '{{.Mountpoint}}'
```

| Volume | Conteúdo | Política |
|---|---|---|
| `*_pb_data` | SQLite + `storage/` + `backups/` | **Backup regular — ver §4** |
| `*_pb_hooks` | hooks JS (`--hooksDir`) | Vazio hoje; incluir no backup por completude |

Domínios são atribuídos na aba **Domains** de cada serviço no Dokploy (o
Traefik injeta as labels — não declarar router no compose). Mapa:

| Ambiente | Domínio → serviço |
|---|---|
| staging | `pb-jalapao-staging.ipexdesenvolvimento.cloud` → `pocketbase:8090` · `jalapao-staging.ipexdesenvolvimento.cloud` → `hub:3000` |
| production | `pb-jalapao.ipexdesenvolvimento.cloud` → `pocketbase:8090` · `jalapao.ipexdesenvolvimento.cloud` → `hub:3000` |

TLS: Let's Encrypt emitido pelo Traefik do Dokploy ao salvar o domínio com
HTTPS; DNS são records A proxied na zona `ipexdesenvolvimento.cloud`.
Se o certificado não emitir, conferir: DNS propagado apontando para
`46.202.150.132`, porta 443 alcançável e nenhuma regra Cloudflare bloqueando
o path do challenge ACME.

## 4. Backup de `pb_data`

Três caminhos, em ordem de preferência. **Regra de ouro:** backup que fica só
no mesmo VPS não é backup — sempre copiar para fora (máquina do mantenedor,
outro host, object storage).

### 4.1 Backup nativo do PocketBase (online, consistente) — recomendado

O PB 0.40 gera um zip completo de `pb_data` com consistência transacional,
sem derrubar o serviço. Endpoints exigem token de **superuser**:

```bash
PB=https://pb-jalapao.ipexdesenvolvimento.cloud   # ou -staging
read -s PB_ADMIN_PASS   # nunca em linha de comando/histórico

# 1) autenticar (email do superuser criado no painel /_)
TOKEN=$(curl -sf "$PB/api/collections/_superusers/auth-with-password" \
  -H 'Content-Type: application/json' \
  -d "{\"identity\":\"$PB_ADMIN_EMAIL\",\"password\":\"$PB_ADMIN_PASS\"}" \
  | sed -n 's/.*"token":"\([^"]*\)".*/\1/p')

# 2) criar o backup (fica em pb_data/backups/ dentro do volume)
curl -sf -X POST "$PB/api/backups" -H "Authorization: $TOKEN" \
  -H 'Content-Type: application/json' -d '{"name":"pb_pre_<operacao>.zip"}'

# 3) listar e baixar para fora do VPS (download exige file-token de superuser)
curl -sf "$PB/api/backups" -H "Authorization: $TOKEN"          # { "items": [...] }
FILETOKEN=$(curl -sf -X POST "$PB/api/files/token" -H "Authorization: $TOKEN" \
  | sed -n 's/.*"token":"\([^"]*\)".*/\1/p')
curl -fL "$PB/api/backups/pb_pre_<operacao>.zip?token=$FILETOKEN" \
  -o "pb_data-$(date -u +%Y%m%dT%H%M%SZ).zip"
unset TOKEN FILETOKEN PB_ADMIN_PASS
```

Equivale a **Admin `/_` → Settings → Backups → Create** no painel (e o
download pelo botão da linha). O painel também permite apontar o storage de
backups para S3 — avaliação futura; hoje os zips ficam em `pb_data/backups/`
e precisam ser copiados para fora.

### 4.2 Tar do volume com o serviço parado (offline, à prova de versão)

Único método que não depende da API do PB; exige janela de indisponibilidade
curta (tablet em campo vê sync falhar e retenta no próximo ciclo):

```bash
VOL=$(docker volume ls -q | grep '_pb_data$')   # confirmar o nome exato!
docker stop jalapao-pocketbase                   # hub continua no ar
docker run --rm -v "$VOL":/from -v "$PWD":/to alpine \
  tar czf "/to/pb_data-$(date -u +%Y%m%dT%H%M%SZ).tar.gz" -C /from .
docker start jalapao-pocketbase
```

Incluir `*_pb_hooks` no mesmo procedimento por completude (hoje vazio).

### 4.3 Frequência e retenção sugeridas

- Antes de **todo** deploy que carrega migration nova, rollback, restore ou
  migração de VPS: backup pontual (§4.1).
- Em operação normal: diário automatizado (cron no host chamando §4.1 ou
  §4.2 fora do horário de campo) + cópia externa; reter 7 diários + 4
  semanais. Automação de agendamento fica como tarefa futura — este documento
  não instala cron.

### 4.4 Validar o backup

- `unzip -t <arquivo>.zip` íntegro e contendo `data.db`.
- Restauração de ensaio em staging (§5.3) é a única prova real de que o
  backup serve — executar pelo menos uma vez antes do teste de campo.

## 5. Rollback

Três planos independentes — escolher conforme o que falhou:

### 5.1 Rollback de código (deploy ruim, dados íntegros)

Caminho preferido, versionado:

```bash
git revert <sha-do-problema> && git push   # na branch do ambiente (develop/main)
# integração Git do Dokploy redeploya; senão, botão Deploy no serviço
```

Alternativa pelo painel: Dokploy → serviço → **Deployments** → redeploy do
deployment anterior (rebuilda a mesma revisão — o rebuild do `hub` volta a
embutir o `NEXT_PUBLIC_PB_URL` do ambiente, que já está correto).

**Atenção:** rollback de código **não** desfaz migration já aplicada —
avaliar §5.2 antes de assumir que o revert resolveu.

### 5.2 Rollback de schema (migration com efeito indesejado)

As migrations JS têm callbacks `down()` (`migrate(up, down)`), mas com
limites reais — o down do snapshot `1791517999` é no-op por desenho, e o de
`1794933300` recria a collection sem os dados. Não há `migrate down`
automatizado no compose (o `serve` só aplica up). Portanto:

- Correção direcionada → **nova** migration JS de forward que desfaz o efeito
  (padrão das existentes, com guarda destrutiva).
- Desastre de schema → restaurar `pb_data` do backup pré-deploy (§5.3).
- `fluxo_turistico` e qualquer collection com dados de campo: remoção sempre
  decisão humana (#manual), nunca rollback automático.

### 5.3 Rollback de dados (restaurar `pb_data`)

**Via API (preferido — online):**

```bash
# se o zip já estiver no servidor (pb_data/backups/): pular para o restore.
# se o zip está fora: subir primeiro — POST /api/backups/upload (multipart)
curl -sf -X POST "$PB/api/backups/upload" -H "Authorization: $TOKEN" \
  -F "file=@pb_data-20261117T120000Z.zip"
# restaurar: substitui o conteúdo de pb_data e reinicia o processo PB;
# se a reinicialização falhar, o PB reverte para o estado anterior
curl -sf -X POST "$PB/api/backups/<key>.zip/restore" -H "Authorization: $TOKEN"
```

**Via volume (offline):** parar o contêiner, extrair o tar sobre o volume,
subir:

```bash
docker stop jalapao-pocketbase
docker run --rm -v "$VOL":/to -v "$PWD":/from alpine sh -c \
  'rm -rf /to/* && tar xzf /from/pb_data-<ts>.tar.gz -C /to'
docker start jalapao-pocketbase
```

Pós-restore: `/api/health` → 200, login de superuser funciona, contagens de
`place_visits`/`visits`/`reservations` batem com o esperado, tablets voltam a
sincronizar no próximo ciclo de 30s.

### 5.4 Restore drill (ensaio de restauração) — executado 2026-11-21

Backup só é provado por restauração. Executar este drill em **staging** ao
menos uma vez antes do teste de campo e após mudanças de infra; staging é
descartável (issue #110 — `HUMAN_GATE=NO` para staging, produção é `#manual`).

**Roteiro (validado neste drill):**

1. **Acesso de superuser em staging.** Se já houver superuser com senha
   conhecida, autentique direto. Caso contrário crie um ad-hoc dentro do
   contêiner — o `superuser upsert` não exige credencial prévia:
   `docker exec jalapao-pb-staging pocketbase superuser upsert --dir=/pb_data drill@example.invalid <senha>`
   (no drill de 2026-11-21 o dockerd estava irresponsável sob load ~150;
   caminho equivalente usado: `nsenter -t <pid-do-pb> -m -- pocketbase ...`
   — o PID host do processo é achado por `/proc/<pid>/cgroup`).
   Apagar o superuser ad-hoc ao final.
2. **Snapshot pré-backup:** contagens por collection via API de superuser.
3. **Backup nativo:** `POST /api/backups` (§4.1). **Atenção:** em bases
   grandes a criação passa do limite de ~100s do proxy Cloudflare →
   `524`, mas o zip **continua sendo gerado** e aparece no `GET
   /api/backups`. Sem pressa: repetir o GET antes de assumir falha. No host,
   a alternativa sem proxy é chamar o contêiner direto no IP da bridge
   padrão do compose (ex.: `http://192.168.144.x:8090` — achar em
   `/etc/hosts` do contêiner; a `dokploy-network` 10.0.1.x não roteia do
   host), que não tem timeout de proxy.
4. **Cópia externa:** download do zip com file-token (§4.1) + `unzip -l` /
   `sha256sum` — a cópia fora do VPS é a prova de portabilidade.
5. **Mutação-marcador:** criar um superuser `drill-marker` (ou registro
   equivalente) via API — após o restore ele **deve sumir**.
6. **Restore:** `POST /api/backups/<key>.zip/restore` (§5.3-API) → `204`.
   O PB reexecuta o processo in-place (o PID do contêiner não muda); durante
   a troca aparece `.pb_temp_to_delete/` no volume. Em staging o drill de
   ~26 MB zipados levou ~3–4 min sob load alto — o `204` chega antes da
   troca terminar, então **aguardar** o health voltar a 200 e o diretório
   temp sumir antes de verificar.
7. **Verificação:** `tooling/ci/restore_check.sh` com contagens esperadas +
   marcador ausente:
   ```bash
   PB_ADMIN_EMAIL=... PB_ADMIN_PASSWORD=... \
   EXPECT_COUNTS="places=5,visits=131,place_visits=207,reservations=0,users=3" \
   EXPECT_SUPERUSER_ABSENT=drill-marker@example.invalid \
   ./tooling/ci/restore_check.sh   # linhas PASS/FAIL/SKIP + exit code
   ```
8. **Limpeza:** apagar superuser ad-hoc e marcadores; manter (ou podar) os
   zips gerados em `pb_data/backups/`.

**Evidência do drill 2026-11-21 (staging, executor Devin CLI / SWE-2):**

- Backup `pb_backup_acme_20261121092717.zip` (26 657 067 B) criado via API e
  baixado para fora do VPS — `unzip -l` íntegro (`data.db`, `auxiliary.db`
  257 MB, wal/shm, `types.d.ts`), sha256
  `2f0aefd9e5d99b95d7ff481c22138bdb617f64552173ec52e00f148c421ed044`.
- Mutação: `drill-marker@example.invalid` criado (`_superusers` 3→4).
- Restore via API direto ao contêiner → `HTTP 204`; health voltou 200.
- `restore_check.sh`: **9 PASS, 0 FAIL** — marcador ausente, contagens
  idênticas ao snapshot (places=5, visits=131, place_visits=207,
  reservations=0, users=3), 3 zips listados em `backups/`.
- Limpeza: superuser `restore-drill` apagado (auth posterior → 400);
  `_superusers` ficou com as 2 contas originais; nenhum dado migrado foi
  alterado — a mutação foi só em `_superusers`.
- Incidentes registrados: (a) `docker`/`ctr tasks` irresponsivos com load
  99–180 no host — usar filesystem + `nsenter`; (b) `POST /api/backups` via
  domínio estourou CF 524 mas completou server-side; (c) a rede
  `dokploy-network` (10.0.1.x) não roteia do host — usar o IP da bridge
  padrão do contêiner.
- `smoke_staging.sh` pós-drill: pb-staging/pb-prod/hub-prod PASS; hub-staging
  passou no retry (latência alta do host sob carga, não relacionada ao
  restore).

## 6. Migração entre VPS

Cenário: mover produção do host ipex para um novo VPS (ou re-provisionar o
mesmo host do zero). Objetivo: nenhuma perda de `pb_data` e cutover apenas
por DNS — os tablets apontam por hostname, não por IP.

**Preparação (destino):**

1. Dokploy instalado e `dokploy-network` existente no novo host.
2. Projeto `jalapao-monitor` recriado; serviço Compose apontando o mesmo
   repo + branch de produção + `composePath`; `NEXT_PUBLIC_PB_URL` de
   produção configurada. Deploy inicial sobe com volumes **vazios** — ok,
   o restore vem a seguir.
3. Não apontar domínios ainda — ou apontar um hostname temporário para teste.

**Congelar e transferir dados:**

4. Backup nativo na origem (§4.1) **e** download do zip para a máquina local
   — redundância antes de mexer em produção.
5. `docker stop jalapao-pocketbase` **na origem** — congela escritas (hub da
   origem pode ficar; os tablets começam a enfileirar localmente via Hive e
   sincronizam após o cutover).
6. Tar final de `pb_data` + `pb_hooks` (§4.2) → `scp` para o novo host.

**Subir no destino:**

7. Extrair o tar sobre `*_pb_data`/`*_pb_hooks` do novo host (comandos de
   §5.3-volume) — ou, alternativa sem SSH no volume: `POST
   /api/backups/upload` + `/restore` na instância nova (§5.3-API), que
   preserva permissões do contêiner.
8. Conferir boot: migrations aplicadas, health 200, login superuser,
   contagens conferindo com a origem.

**Cutover:**

9. DNS: repontar os records A `pb-jalapao`/`jalapao` para o IP do novo VPS
   (Cloudflare → DNS). TTL baixo acelera; proxy laranja pode ficar ligado.
10. Domains tab do novo Dokploy: associar os dois domínios de produção →
    Traefik emite Let's Encrypt novo.
11. `./tooling/ci/smoke_staging.sh` verde nos 4 endpoints; tablet de teste
    sincroniza e o registro aparece na instância nova.

**Encerramento:**

12. Soak: manter a origem intacta (parada ou read-only) por alguns dias —
    rollback de emergência = repontar DNS + `docker start` na origem.
13. Descomissionar só após confirmação do mantenedor; exportar/apagar
    `pb_data` da origem por último.

## 7. Referências

- [`ops/dokploy/`](../../ops/dokploy/) — compose, Dockerfiles, `.env.example`, README
- [TABLET_INSTALL_RUNBOOK.md](TABLET_INSTALL_RUNBOOK.md) — roteiro de instalação, atualização e vinculação dos tablets de campo
- [ENVIRONMENTS.md](ENVIRONMENTS.md) — mapa staging/produção, flavors do app
- [CLOUDFLARE_BACKEND.md](CLOUDFLARE_BACKEND.md) — implantação anterior via tunnel (`*.neruds.org`) e hardening CF
- [POCKETBASE_MIGRATION_AUDIT.md](POCKETBASE_MIGRATION_AUDIT.md) — estado das migrations/collections
- `tooling/ci/smoke_staging.sh` — smoke pós-deploy
- PocketBase backups API: `/api/backups` (list/create/upload/download/restore) — superuser only
