# Headwind MDM — instância jalapao-mdm (OPS-MDM-01)

Status: **deployed + HTTPS válido** (2026-12-08 ~03:00 UTC)

Painel Headwind MDM v7.05.2 (open source) rodando na VPS Dokploy
`46.202.150.132`, gerenciado como compose service `jalapao-mdm`
(composeId `iLaSC5dTt_a_UTXUjZAmA`, appName `jalapao-mdm-k1dvyx`)
no projeto Dokploy `jalapao-monitor`, ambiente `production`.

## URL e acesso

- **URL do painel**: `https://jalapao-mdm.ipexdesenvolvimento.cloud`
  (Traefik `dokploy-traefik`, challenge HTTP `letsencrypt`)
- **MQTT push**: `jalapao-mdm.ipexdesenvolvimento.cloud:31000`
  (broker embarcado ActiveMQ; porta publicada no host)
- **Admin**: login `admin` (campo `users.login`, NAO o email) / `tdsdados@gmail.com`
- **Esquema de senha v7** (decompilado de `PasswordUtil`): stored = `SHA1(MD5_uppercase(senha) + PASS_SALT)`, `PASS_SALT="5YdSYHyg2U"`. O Angular envia `md5(pw).toUpperCase()` no campo password (sem RSA quando `transmitPassword=false`). Set manual:
  `UPDATE users SET password=SHA1(UPPER(MD5('senha')) || '5YdSYHyg2U') WHERE id=1;`
- **Brute-force**: falhas setam `users.lastloginfail` (epoch ms) e bloqueiam temporariamente — zerar com `UPDATE users SET lastloginfail=0` ao destravar.
  (sem SMTP configurado, pegar token no banco):
  `SELECT passwordresettoken FROM users WHERE id=1;`
  e abrir `/auth/reset-password?token=<token>`.

## DNS + TLS — resolvido 2026-12-08

Registro criado: `A jalapao-mdm.ipexdesenvolvimento.cloud → 46.202.150.132`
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
