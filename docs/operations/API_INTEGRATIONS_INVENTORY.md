# Inventário e Matriz Priorizada de APIs e Integrações — Jalapão Monitor

- **Escopo:** APIs internas, serviços externos, fontes geoespaciais/ambientais e integrações de CI/distribuição configuradas em `rafaloct/jalapao-monitor-v2` (código, workflows e templates de ambiente).
- **Segurança:** este documento lista **exclusivamente nomes de variáveis/segredos, finalidades e status**. Nenhum valor de credencial, token ou segredo é registrado aqui.
- **Data do levantamento:** 2027-01-01 (baseline `main` em `8546023`).

---

## 1. Inventário de APIs e Integrações Configuradas

### 1.1 Backend, Dados e Pagamentos

| Integração / API | Finalidade | Onde vive no repo | Variáveis / Segredos (nomes) | Status de configuração |
|---|---|---|---|---|
| **PocketBase** (REST + Realtime) | Backend central (locais, visitas, filas, reservas, mídia, auditoria, auth) | `hub/src/lib/pb.ts`, `pb-service.ts`, `lib/services/sync_service.dart`, `ops/dokploy/docker-compose.yml` | `NEXT_PUBLIC_PB_URL`, `PB_SERVICE_EMAIL`, `PB_SERVICE_PASSWORD` | **Ativo em produção/staging** (fail-closed nas rotas autenticadas; leitura pública via conta de serviço no servidor) |
| **pay-api** (FastAPI interno) | Proxy server-side de pedidos, ingressos, ledger e OAuth de pagamentos | `ops/pay-api/`, `hub/src/lib/pay-api.ts`, `hub/src/app/api/payments/**`, `lib/services/payments/pay_api_client.dart` | `PAY_API_INTERNAL_URL`, `PAY_API_DEVICE_KEY`, `PAY_API_URL` (var GH), `PAY_DEVICE_KEY` (secret GH), `PAYAPI_DATABASE_URL`, `PAYAPI_FERNET_KEY`, `PAYAPI_DEVICE_KEY` | **Implementado e testado** (timeout 8s no Hub; fail-closed sem `device_key`) |
| **Mercado Pago API** (OAuth + Checkout/Split) | Links de pagamento (`mp_link`), checkout acumulado TrioVia e webhooks HMAC | `ops/pay-api/app/mp.py`, `ops/pay-api/app/config.py`, `ops/pay-api/app/routers/` | `PAYAPI_MP_CLIENT_ID`, `PAYAPI_MP_CLIENT_SECRET`, `PAYAPI_MP_WEBHOOK_SECRET`, `PAYAPI_MP_SPLIT_ENABLED`, `PAYAPI_TRIOVIA_COLLECTOR_TOKEN` | **Configurável via Dokploy** (fail-closed sem webhook secret/collector token; fallback automático sem `application_fee`) |
| **API v1 de Governança** (`api/`, FastAPI) | Scaffold vNext para comandos auditáveis de governança (`maintenance.*`, `incident.*`, `decision.*`, `workflow.*`) | `api/app/`, `.github/workflows/ci.yml` (`ci/api`) | `JALAPAO_API_DATABASE_URL`, `JALAPAO_API_COMMAND_TOKENS_JSON` | **Scaffold ativo no CI** (SQLite em memória nos testes; fail-closed sem tokens SHA-256) |

### 1.2 Clima, Fontes Geoespaciais e Ambientais (Oficiais)

| Integração / API | Finalidade | Onde vive no repo | Variáveis / Segredos (nomes) | Status de configuração |
|---|---|---|---|---|
| **CPTEC/INPE XML** (`servicos.cptec.inpe.br`) | Previsão diária oficial (Mateiros, Novo Acordo, Ponte Alta do TO, São Félix do TO) | `hub/src/lib/clima.ts`, `hub/src/lib/clima-data.ts` | Nenhuma (API pública oficial) | **Ativo em produção** (cache 1h, timeout 5s, retry 5min, fallback para último snapshot bom) |
| **INMET Avisos Ativos** (`apiprevmet3.inmet.gov.br`) | Alertas meteorológicos vigentes cruzados por geocódigo IBGE | `hub/src/lib/clima.ts`, `hub/src/lib/clima-data.ts` | Nenhuma (API pública oficial) | **Ativo em produção** (cache 1h, timeout 5s, fallback independente por fonte) |
| **IBGE Malha Municipal** (`servicodados.ibge.gov.br`) | GeoJSON de municípios do Tocantins (camada pública opcional, desligada por padrão) | `scripts/captar-ibge.mjs`, `hub/src/lib/mapa-fontes.ts`, `.github/workflows/captacao-mapa.yml` | Nenhuma | **Snapshot versionado** (`hub/public/geo/ibge-municipios-to.geojson`, captado 2026-12-30; atualização manual via `workflow_dispatch`) |
| **ICMBio WFS UCs** (`geoservicos.inde.gov.br`) | Limites de Unidades de Conservação federais no recorte Jalapão | `scripts/captar-icmbio.mjs`, `hub/src/lib/mapa-fontes.ts`, `.github/workflows/captacao-mapa.yml` | Nenhuma | **Snapshot versionado** (`hub/public/geo/icmbio-uc-jalapao.geojson`, captado 2026-12-30) |
| **INPE BDQueimadas** (`dataserver-coids.inpe.br`) | Focos diários agregados por município (janela 7d, TTL 48h, **restrito à gestão**) | `scripts/captar-inpe.mjs`, `hub/src/lib/mapa-fontes-painel.ts`, `.github/workflows/captacao-mapa.yml` | Nenhuma | **Snapshot versionado (TTL 48h)** — sem agendamento `schedule` no workflow (exige disparo manual a cada 48h para não expirar) |
| **ANA SNIRH + HidroWebService** (`portal1.snirh.gov.br`, `ana.gov.br/hidrowebservice`) | Inventário de estações (TTL 30d) + telemetria de chuva/cota/vazão (TTL 48h, **restrito à gestão**) | `scripts/captar-ana.mjs`, `hub/src/lib/mapa-fontes-painel.ts`, `.github/workflows/captacao-mapa.yml` | Secrets GH configurados: `ANA_HIDROWEB_IDENTIFICADOR`, `ANA_HIDROWEB_SENHA` | **Secrets configurados no GitHub Actions**; último snapshot em `2026-12-30` (telemetria expira em 48h sem agendamento automático) |

### 1.3 Mapas, Contribuições Públicas, Notificações e Mensageria

| Integração / API | Finalidade | Onde vive no repo | Variáveis / Segredos (nomes) | Status de configuração |
|---|---|---|---|---|
| **OpenStreetMap + CARTO Basemaps** | Tiles do mapa territorial (claro/escuro); fallback automático para OSM se sem chave CARTO | `hub/src/lib/map-tiles.ts` | `NEXT_PUBLIC_CARTO_BASEMAPS_KEY` (opcional) | **Ativo** (OSM sem custo/chave; CARTO opcional via env) |
| **Tiles Satélite / Relevo** (adaptador genérico) | Camadas extras de satélite e relevo condicionadas a URL HTTPS + atribuição | `hub/src/lib/map-tiles.ts` | `NEXT_PUBLIC_MAP_SATELLITE_URL`, `NEXT_PUBLIC_MAP_SATELLITE_ATTRIBUTION`, `NEXT_PUBLIC_MAP_RELIEF_URL`, `NEXT_PUBLIC_MAP_RELIEF_ATTRIBUTION` | **Opcional / Desligado por padrão** (ausente no `docker-compose.yml` e até aqui no `hub/.env.example`) |
| **Cloudflare Turnstile** (`challenges.cloudflare.com`) | Verificação anti-robô sem login para envio público de fotos | `hub/src/lib/contrib/turnstile.ts`, `hub/src/lib/contrib/config.ts` | `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`, `CONTRIB_SALT` | **Condicional** (envio público só aparece quando chaves + conta de serviço PB estão presentes; timeout explícito adicionado em `turnstile.ts`) |
| **Google Cloud Vision API** (`vision.googleapis.com`) | Moderação de fotos públicas (SafeSearch, detecção de rostos para desfoque, texto/prints) | `hub/src/lib/contrib/vision.ts`, `hub/src/lib/contrib/pipeline.ts` | `GOOGLE_VISION_API_KEY` | **Condicional** (sem chave ou em erro/timeout, fotos entram na fila sem análise automática para revisão humana; timeout explícito adicionado em `vision.ts`) |
| **Web Push (VAPID)** (`web-push`) | Notificações de vez na fila do turista (watcher realtime + rota opcional de cron) | `hub/src/lib/push-queue.ts`, `hub/src/lib/push-watcher.ts`, `hub/src/app/api/fila/push/**` | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `QUEUE_PUSH_WATCHER`, `PUSH_DISPATCH_SECRET` | **Condicional** (sem as 3 VAPID degrada para alerta local na aba aberta) |
| **Chatwoot Agent Bot (WhatsApp Operador)** | Ponte WA-1 para consulta e confirmação de fila por operadores via WhatsApp | `hub/src/lib/whatsapp-operator-config.ts`, `hub/src/app/api/whatsapp/operador/route.ts` | `WHATSAPP_BRIDGE_SECRET`, `CHATWOOT_URL`, `CHATWOOT_BOT_TOKEN`, `CHATWOOT_ACCOUNT_ID`, `CHATWOOT_INBOX_ID` | **Condicional / Fail-closed** (sem as 5 variáveis responde 404) |
| **Google Maps Deep Links** | Links "como chegar" por coordenada/consulta nos cards de atrativos | `hub/src/lib/public-attractions.ts` | Nenhuma (URL estática no cliente) | **Ativo** (custo zero, sem quota/chave) |

### 1.4 Distribuição, CI e Automação

| Integração / API | Finalidade | Onde vive no repo | Variáveis / Segredos (nomes) | Status de configuração |
|---|---|---|---|---|
| **GitHub Releases (APK)** | Build e publicação de APK Android de campo (`/baixar`) | `.github/workflows/release-apk.yml`, `hub/src/app/baixar/` | `APP_APK_URL`, `APP_APK_VERSION`, `PAY_API_URL`, `PAY_DEVICE_KEY` | **Configurado** (disparo controlado por workflow `release-apk`). `/baixar` lê versão, data, tamanho e SHA-256 da própria release pela API pública do GitHub (`hub/src/lib/apk-release.ts`: sem chave, 3 s de limite, no máximo uma consulta a cada 10 min; sem resposta, mostra só o botão) |
| **Google Play / TWA** | `assetlinks.json` e publicação do guia turista na Play Store | `.github/workflows/twa-release.yml`, `hub/src/lib/tourist-twa.ts` | `TWA_PUBLIC_HOST`, `TWA_PACKAGE`, `TWA_SHA256_FINGERPRINTS`, `PLAY_RELEASE_STATUS` | **Configurado** (draft por padrão) |
| **Firebase Test Lab** | E2E em nuvem fora do caminho bloqueante de PR | `.github/workflows/e2e-testlab-release.yml` | Secret GH configurado: `E2E_MANAGER_PASSWORD` | **Configurado** (tag `app-v*`, manual ou nightly) |
| **Gitleaks** (`ci/secrets-scan`) | Varredura automática de vazamento de segredos em PR/push | `.github/workflows/ci.yml` | `GITHUB_TOKEN` (nativo) | **Ativo e obrigatório no CI** |

---

## 2. Análise Crítica: Utilidade, Custo, Risco, Duplicação e Lacunas

1. **Alto valor e custo zero (manter e priorizar):**
   - **CPTEC/INPE + INMET**, **IBGE**, **ICMBio**, **OSM** e **Web Push (VAPID)** entregam valor direto ao turista e à gestão com custo financeiro zero e degradação honesta já implementada.
   - **ANA HidroWebService** já tem credenciais configuradas no GitHub Actions (`ANA_HIDROWEB_IDENTIFICADOR` / `ANA_HIDROWEB_SENHA`) e entrega telemetria real de chuva/cota/vazão em 7 estações do Jalapão — porém hoje depende de disparo manual (`workflow_dispatch`) apesar do TTL ser de **48 horas**. O mesmo vale para **INPE BDQueimadas** (TTL 48h).
2. **Riscos operacionais identificados:**
   - **Chamadas externas sem timeout explícito:** `hub/src/lib/contrib/turnstile.ts` e `hub/src/lib/contrib/vision.ts` faziam `fetch()` sem `AbortSignal.timeout(...)`. Uma lentidão da API externa podia prender a rota `/api/contribuicoes/foto` indefinidamente. **(Corrigido nesta entrega: timeouts de 5s no Turnstile e 10s na Vision, com testes unitários.)**
   - **Desalinhamento de documentação de variáveis:** `hub/.env.example` omitia 16+ variáveis reais do Hub já declaradas em `ops/dokploy/docker-compose.yml` e `hub/src/lib/`, dificultando onboarding, auditoria e replicação de ambientes. **(Corrigido nesta entrega.)**
   - **Custo variável na Vision API:** Google Cloud Vision cobra por volume acima da faixa gratuita; o pipeline já limita por IP e por aparelho/dia (`IpLimiter` + `countDeviceToday`), mas convém manter alerta de orçamento no GCP (`#manual`).
3. **Duplicação / Sobreposição:**
   - Não há duplicação ativa de provedores pagos. Há duas APIs Python no repo (`api/` vNext de governança e `ops/pay-api/` de pagamentos), mas com domínios distintos e sem sobreposição de rotas.
   - Para mapas, CARTO e OSM funcionam como par primário + fallback limpo, não duplicação.
4. **Lacunas prioritárias (sem contratar novos serviços):**
   - **P0 — Confiabilidade de chamadas externas (aplicado):** timeouts explícitos em Turnstile (5s) e Vision (10s) + sincronização do `hub/.env.example`.
   - **P1 — Frescor de ANA Telemetria e INPE Queimadas:** adicionar gatilho `schedule` (ex.: diário) em `.github/workflows/captacao-mapa.yml` ou job dedicado de atualização de dados para aproveitar as credenciais ANA já configuradas no GitHub Actions sem deixar o TTL de 48h vencer (requer decisão de fluxo de PR automático).
   - **P1 — Observabilidade externa (ver `OBSERVABILITY_PLAN.md` §4 F1):** configurar monitor externo gratuito para PB prod/staging, Hub prod/staging e Dokploy (`#manual`), já que `smoke_staging.sh` ainda é manual.
   - **P2 — Camadas de satélite/relevo:** só habilitar `NEXT_PUBLIC_MAP_SATELLITE_*` / `NEXT_PUBLIC_MAP_RELIEF_*` quando houver provedor com licença e atribuição compatíveis com uso público/pesquisa.
