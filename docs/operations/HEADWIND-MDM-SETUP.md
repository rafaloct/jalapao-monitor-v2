# Headwind MDM — instância jalapao-mdm (OPS-MDM-01)

Status: **deployed + HTTPS válido** (2026-12-08 ~03:00 UTC)

Painel Headwind MDM v7.05.2 (open source) rodando na VPS Dokploy (host ipex),
gerenciado como compose service `jalapao-mdm`
(composeId `iLaSC5dTt_a_UTXUjZAmA`, appName `jalapao-mdm-k1dvyx`)
no projeto Dokploy `jalapao-monitor`, ambiente `production`.

## URL e acesso

- **URL do painel**: `https://jalapao-mdm.ipexdesenvolvimento.cloud`
  (Traefik `dokploy-traefik`, challenge HTTP `letsencrypt`)
- **MQTT push**: `jalapao-mdm.ipexdesenvolvimento.cloud:31000`
  (broker embarcado ActiveMQ; porta publicada no host)
- **Admin**: login `admin` (campo `users.login`, não o e-mail); e-mail e
  credenciais ficam fora do repositório público, sob custódia do mantenedor.
- **Credenciais e recuperação sem SMTP**: o esquema interno de hash e o salt
  do painel **não são publicados neste repositório**. Para destravar tentativas
  ou recuperar acesso sem SMTP configurado, consultar o token de redefinição
  no banco e abrir `/auth/reset-password?token=<token>` (ou ajustar
  `users.lastloginfail = 0` em caso de bloqueio temporário por tentativas).

## DNS + TLS — resolvido 2026-12-08

Registro criado: `A jalapao-mdm.ipexdesenvolvimento.cloud → <IP do host Dokploy (ipex)>`
(proxied OFF — obrigatório: MQTT :31000 é TCP puro e Cloudflare proxy só
passa HTTP). Cert Let's Encrypt emitido via HTTP-01 após expirar rate
limit ACME (5 falhas/hora enquanto DNS não existia). `ssl_verify:0` e
painel 200 confirmados externamente.

### Armadilha MCP (recorrência)

Os MCPs remotos Junctio (`mcp.ipexdesenvolvimento.cloud/mcp/<slug>`)
exigem protocolo MCP ≥2025-06-18 — clientes antigos "falham ao conectar"
silenciosamente. Contorno: dirigir o JSON-RPC manualmente via HTTP POST
(curl com o Bearer do endpoint). O connector `cloudflare` do Junctio é
OAuth upstream para `mcp.cloudflare.com` e ficou `needs_reauth`; reauth
via `POST /api/v1/servers/{server_id}/oauth/start` (admin token no env
do container `junctio`) → usuário abre `authorizationUrl` → Allow →
connector volta.

## Por que imagem custom (não headwindmdm/hmdm oficial)

- Painel v7.x exige **Tomcat 10+/JDK21**; imagem oficial `0.1.9` é
  Tomcat 9 (só serve até panel 5.41.x — fim de vida dez/2026).
- v7 mudou o packaging: **shared libs moram em `tomcat/lib`** (106 jars),
  o WAR ficou slim (8.8 MB) — a imagem oficial/entrypoint v5 não sabe disso.
- v7 tem templates/context init diferentes (placeholders `_BASE_DIRECTORY_`,
  `_INSTALL_FLAG_`, `_SMTP_*`).

## Build context: `/etc/dokploy/jalapao-mdm-build` (na VPS)

Clonado de `h-mdm/hmdm-docker` + patches locais:

- `Dockerfile`: `FROM tomcat:10.1-jdk21-temurin-noble`,
  `ENV HMDM_URL=https://h-mdm.com/files/hmdm-7.05.2-$HMDM_VARIANT.war`,
  `COPY tomcat_lib/ /usr/local/tomcat/lib/` (jars extraídos de
  `hmdm-7.05-install-ubuntu.zip` → `hmdm-install/lib/`).
- `templates/` substituídos pelos do **installer v7**
  (`install/context_template.xml`, `install/sql/`, `install/emails/`).
- `docker-entrypoint.sh` patchado:
  - substituições v7 no `ROOT.xml` (`_BASE_DIRECTORY_`, `_BASE_HOST_`,
    `_BASE_PATH_`=vazio, `_INSTALL_FLAG_`, `_SMTP_*`, `_LANGUAGE_`);
  - substituições v7 no `init.sql` (`_HMDM_BASE_`, `_HMDM_VERSION_`,
    `_HMDM_APK_`, `_ADMIN_EMAIL_`);
  - executa `init.sql` via psql após o wait do banco
    (guard: `$BASE_DIR/.db_initialized`).
- O compose tem `build:` apontando para esse path porque
  (a) o Dokploy roda dentro de container e só enxerga `/etc/dokploy`,
  (b) imagem taggeada manualmente é removida pelo cleanup do Dokploy.
- `LOCAL_IP=0.0.0.0` **literal** no compose — faz o broker MQTT bindar
  wildcard (o `/etc/hosts` mapeia `BASE_DOMAIN` para ele; bind no IP
  público falha dentro de container).

## Banco

`postgres:12-alpine`, mesma stack. O schema é criado pelo app
(Liquibase); `init.sql` aplica dados seed (admin email, 5
configurations template, catálogo de apps/APKs). Se o boot morrer no
meio do Liquibase, liberar o lock:
`UPDATE databasechangeloglock SET locked=false WHERE id=1;`

## Armadilhas conhecidas

- `HMDM_URL` é a URL do **WAR**, não do domínio do painel.
- SQL_HOST deve ser o **nome composto** do serviço postgres —
  `postgres` puro resolve para outro projeto na `dokploy-network`.
- `docker restart` não recarrega env do compose — env muda só no
  `compose up` (redeploy Dokploy).
- Erro `Error creating SSLContext` no boot = conector 8443 sem keystore;
  inofensivo (Traefik termina o TLS).
- APKs seed (`hmdm-6.40-os.apk` etc.) baixados para `work/files/`;
  devices buscam em `https://<dominio>/files/`.

## Próximos passos

1. ~~Confirmar cert real emitido~~ — Let's Encrypt ativo (2026-12-08).
2. Login admin via `/auth/reset-password?token=<token>`; trocar senha.
3. Criar configurations por canal: `staging → piloto → frota`
   (spec OPS-MDM-01: canais por atrativo, APK fora da Play Store).
4. FLEET_UPDATE_POLICY: versioning dos APKs locais + anel de rollout.
5. Enrolar um tablet de teste (QR provisioning) e validar push MQTT.

## 7. API REST do painel (automacao sem UI)

Base `/rest/` (nao `/api/` — o SPA Angular responde HTML para qualquer
rota desconhecida, o que mascara 404 de API).

**Auth**: sessao por cookie `JSESSIONID`.

```
# enviar no JSON a credencial no formato esperado pela API do painel
curl -c cookies.txt -X POST   https://jalapao-mdm.ipexdesenvolvimento.cloud/rest/public/auth/login   -H 'Content-Type: application/json'   -d '{"login":"admin","password":"<CREDENCIAIS_FORA_DO_REPO>"}'

# listar configurations
curl -b cookies.txt   https://jalapao-mdm.ipexdesenvolvimento.cloud/rest/private/configurations/search

# criar/atualizar configuration — PUT (POST retorna 405)
curl -b cookies.txt -X PUT   https://jalapao-mdm.ipexdesenvolvimento.cloud/rest/private/configurations   -H 'Content-Type: application/json' -d @config.json
```

**Enrollment QR** (publico, sem auth — chave `qrCodeKey` da configuration):

```
GET /rest/public/qr/{qrCodeKey}       → PNG escaneavel (payload de
                                        provisioning Android Device Owner)
GET /rest/public/qr/json/{qrCodeKey}  → preview JSON minimo
```

## 8. Configurations criadas (2026-12-08)

| id | nome | modo | uso |
|----|------|------|-----|
| 6 | Jalapao Staging | permissivo + mobile enrollment | tablets de teste/desenvolvimento |
| 7 | Jalapao Piloto | launcher gerenciado, sem kiosk | piloto de campo — operador alterna app/camera/whatsapp |
| 8 | Jalapao Frota | kiosk | producao nos atrativos |

Todas com `pushOptions=mqttAlarm`, `baseUrl` correto, `keepaliveTime=300`.
MQTT validado externamente: TCP `jalapao-mdm.ipexdesenvolvimento.cloud:31000`
responde CONNACK (broker vivo — rc=5 esperado sem credenciais).

**CONCLUIDO 2026-12-08**: enrollment dos 2 tablets fisicos + distribuicao
OTA validada end-to-end (ver secao 9).


## 9. Enrollment, estado atual dos tablets e OTA

### Estado atual dos tablets (2026-12-16)

Os 2 tablets físicos seguem enrolados no Headwind MDM na **configuration 6 (`Jalapao Staging`, modo permissivo — sem device owner)**, mas hoje rodam o **app de produção `v2.4.0` (`versionCode 20400`, pacote `br.gov.to.jalapao.jalapao_monitor`)**, instalado novo pelo cabo a partir da release assinada `app-v2.4.0` ([`.github/workflows/release-apk.yml`](../../.github/workflows/release-apk.yml)):

| tablet_id | device no MDM | hardware | estado em 2026-12-16 |
|---|---|---|---|
| `TAB-01` | `tab-jalapao-01` | Samsung SM-T835 | App produção `2.4.0`; ainda aguarda escolha do local e vinculação da conta `posto-NN` |
| `TAB-02` | `tab-jalapao-02` | Xiaomi / MIUI | App produção `2.4.0`; verificar vinculação da conta `posto-NN` na aba **Tablets** do `/painel` |

- Como os tablets **não são *device owner***, toda atualização pelo MDM continua pedindo um toque em **Instalar** no aparelho (e **Mais detalhes → Instalar sem análise** se o Play Protect solicitar).
- A configuração inicial pede apenas `tablet_id` e local; a conta `posto-NN` é vinculada pelo botão **Conta do posto** e confirmada na aba **Tablets** do `/painel`. Procedimento completo: [TABLET_INSTALL_RUNBOOK.md](TABLET_INSTALL_RUNBOOK.md).

### Registro histórico de enrollment + OTA inicial (2026-12-08, `staging`)

**Tablets enrolados** (configuration 6 — Jalapao Staging):

| device | hardware | observacao |
|--------|----------|------------|
| `tab-jalapao-01` | Samsung (serial ce11182bc340760e017e) | fluxo padrao |
| `tab-jalapao-02` | Xiaomi/MIUI (serial qcbut4ofr8nrfi7h) | exigiu `settings put secure miui_optimization 0` + aviso MIUI de device admin (checkbox + countdown) |

**Fluxo que funcionou** (tudo automatizavel via adb exceto a mira da camera):

1. `adb install` do agente `hmdm-6.40-os.apk` (popup de instalacao USB
   precisa de 1 toque — clicavel via `input tap`).
2. Wizard do agente: CONTINUAR → fontes desconhecidas
   (`appops set com.hmdm.launcher REQUEST_INSTALL_PACKAGES allow` resolve
   sem navegar a UI) → device admin (tela de ativacao padrao; no MIUI ha
   aviso extra com countdown de 10s).
3. Dialogo de enrollment aponta `app.h-mdm.com` por default — **o QR da
   configuration e o que reconfigura o servidor**. Renderizar o PNG de
   `/rest/public/qr/{qrCodeKey}` grande na tela do PC (600px+, fundo
   branco) e apontar a camera do tablet; o scan e automatico.
4. Digitar o device ID + SALVAR. O auto-registro exige
   `settings.createnewdevices=true` + `newdeviceconfigurationid` no banco
   (default vem desligado — erro "Creating new devices disabled").
5. Agente registra na hora (`devices` table) e passa a sincronizar por
   polling HTTP mesmo sem MQTT.

**Distribuicao OTA validada**: APK `app-staging-release.apk` (68MB)
subido pelo painel web → application id 102, version 10102 → vinculo na
configuration 6 (insert direto em `configurationapplications` — o PUT
REST falha com erro de tipo no mapper `applicationVersionId` text vs int;
investigar depois) → tablets baixaram e instalarao sozinhos.

**Gotchas de instalacao**:
- modo permissivo (sem device owner) exige toque em "Instalar" —
  clicavel via `input tap`; em device owner seria silencioso.
- Play Protect pode pedir verificacao — caminho: "Mais detalhes" →
  "Instalar sem analise" (link de texto, nao e botao clicavel no
  uiautomator — tap na posicao visual).
- Os flavors tem pacotes distintos: `...jalapao_monitor` (producao) e
  `...jalapao_monitor.staging` coexistem no mesmo tablet.

**Pendencias conhecidas**:
- MQTT push: devices conectam no broker mas sao rejeitados
  ("User name [hmdm] or password is invalid"). Sync HTTP por polling
  cobre a funcionalidade, mas push instantaneo depende de corrigir a
  auth do broker ActiveMQ embutido.
- Senha admin do painel foi redefinida fora do repositório e entregue ao
  mantenedor.
- Binding de apps via REST PUT retorna error.internal.server; insert
  direto na tabela foi o workaround (id 474).

## 10. Ciclo OTA de atualizacao validado (2026-12-08, v2.1.0 → v2.2.0)

> **Atualização (2026-12-16):** hoje os APKs assinados de produção e staging
> não são mais gerados manualmente na máquina local — eles saem do workflow
> [`.github/workflows/release-apk.yml`](../../.github/workflows/release-apk.yml)
> (tags `app-vX.Y.Z`), com links fixos
> `releases/latest/download/jalapao-monitor.apk` (produção) e
> `releases/latest/download/jalapao-monitor-staging.apk` (staging). Para o
> passo a passo operacional de atualização e fallback por cabo, ver
> [TABLET_INSTALL_RUNBOOK.md](TABLET_INSTALL_RUNBOOK.md).

**Cadeia completa exercitada** na validação inicial com a release das
correções de gaps (commit `7d0eb40`+):

1. **Bump de versao obrigatorio** em `pubspec.yaml` (`version: X+code`) —
   sem versionCode novo o MDM nao tem o que distinguir e a frota nao
   convergiria. Erro cometido e corrigido nesta sessao (PAY-8 saiu sem bump).
2. Build: `flutter build apk --flavor staging --dart-define-from-file=env/staging.local.json`.
3. **Caminho servidor direto** (REST de upload nao mapeado ate o momento;
   endpoints `/rest/private/applications/upload` retornam 405 — o painel
   Angular usa fluxo proprio com `validatePkg`):
   - `scp` do APK para `/var/lib/docker/volumes/jalapao-mdm-k1dvyx_hmdm-work/_data/files/<nome-distinto>.apk`
     (volume persistente `hmdm-work`; manter nome distinto por versao —
     nao sobrescrever o anterior, preserva rollback e downloads em curso);
   - `INSERT INTO applicationversions (applicationid, version, url, versioncode, split)`
     com a URL publica `https://jalapao-mdm.ipexdesenvolvimento.cloud/files/<nome>`;
   - `UPDATE configurationapplications SET applicationversionid=<novo> WHERE id=<binding>`;
   - `docker restart` do container hmdm (cache de configuracao).
4. **Tablets detectam sozinhos** no ciclo de sync (~1min aqui): logcat
   mostra `Downloading app: <pkg>` e o download inicia sem toque humano.
5. **Modo permissivo exige toque fisico em "Instalar"** — limitacao
   conhecida: o dialogo e de sistema seguro e o Play Protect pode
   interpor varredura. Coordenadas remotas via `input tap` funcionam mas
   sao frageis (varredura troca a tela no meio). Em device owner seria
   silencioso — avaliar migracao de postura quando a frota real entrar.
   Fallback documentado: `adb install -r` com o tablet no cabo.

**Resultado**: OTA validado como cadeia de distribuicao (deteccao,
download e prompt autonomos nos 2 tablets); confirmacao final segue
manual/semi-manual enquanto os tablets nao forem device owner.

**Reset de senha admin**: repetido naquela sessão (psql no container
`jalapao-mdm-k1dvyx-postgres-1`, usuário `hmdm` — não `postgres`). Valor novo
mantido fora do repositório, entregue ao mantenedor.
