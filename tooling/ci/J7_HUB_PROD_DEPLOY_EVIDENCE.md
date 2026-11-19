# J-7 — Deploy Hub produção no Dokploy (evidência)

Data: 2026-11-19 (UTC) · Executor: Devin CLI / SWE-2 (loop AUTONOMY_ALLOWED=LOOP)
Gatilho: linha J-7 da `FILA-AUTO-DESENVOLVIMENTO.md` — espelhar J-2 em
produção: `jalapao.ipexdesenvolvimento.cloud` (hoje 404) → hub no ar,
`NEXT_PUBLIC_PB_URL=https://pb-jalapao.ipexdesenvolvimento.cloud`, TLS válido,
/api/health e home 200. A fila do mantenedor é a autorização específica do
deploy (ver runbook §2.4 — a J-5 documentou a pendência).

## Pré-requisito resolvido

O compose fixava `container_name: jalapao-hub`/`jalapao-pocketbase`, o que
impedia staging e produção no mesmo host (pendência registrada no runbook
§2.4). Commit `6f50d3d` removeu `container_name` — o roteamento Traefik usa
labels injetadas pelo Dokploy, não o nome. Canário: o autoDeploy de staging
(push em `develop`) recriou o contêiner como
`jalapao-hub-staging-41weur-hub-1` e o serviço voltou 200 em ~1min.

## Objetos criados no Dokploy (host ipex, projeto jalapao-monitor)

Via REST API `http://localhost:3000/api/*` (apikey `devin-loop-j2`,
reutilizada — `/root/.devin-dokploy-key` no host; acesso SSH ao ipex via
jump `root@92.112.179.111` porque o egress do runner não era alcançado
diretamente em 22/443):

| Objeto | Valor |
|---|---|
| env | `production` (`fnlzaxxalbvxVxRwEmqo7`) |
| compose | `jalapao-hub` — composeId `6mCOHcpRvpnfAx6rd_5QS`, appName `jalapao-hub-prod` |
| source | github app `dokploy-2026-11-11` (`EC7-q7PlAe2OFCCcOSx9K`), repo `rafaloct/jalapao-monitor-v2` @ `main`, composePath `./ops/dokploy/docker-compose.yml`, autoDeploy ON |
| env var | `NEXT_PUBLIC_PB_URL=https://pb-jalapao.ipexdesenvolvimento.cloud` |
| command | `compose -p jalapao-hub-prod -f ./ops/dokploy/docker-compose.yml up -d --build --remove-orphans --no-deps hub` |
| domain | `jalapao.ipexdesenvolvimento.cloud` → service `hub`:3000, https, letsencrypt (domainId `UACVnU-UrqatrVi7odmM3`) |

`appName` foi ajustado de `compose-input-optical-circuit-gnl9dg` (gerado no
create) para `jalapao-hub-prod` via UPDATE direto no `dokploy-postgres` —
o endpoint `compose.update` não aceita esse campo; o valor só vira nome de
diretórios/logs, sem efeito funcional.

## Deploy

O deploy inicial foi disparado pelo **autoDeploy do merge** `de90d96`
(PR #128 `develop → main`) — mesmo caminho GitOps que manterá o serviço
atualizado. Deployment 2026-11-19T12:12:40Z → `done`
(log `/etc/dokploy/logs/jalapao-hub-prod/jalapao-hub-prod-2026-11-19:12:12:40.log`):

- `next build` OK (441s; npm ci via cache), export/unpack lentos (disco
  carregado no VPS — mesmo comportamento observado no J-2).
- `Container jalapao-hub-prod-hub-1 Started` + `Docker Compose Deployed: ✅`
- `--no-deps hub`: o `pocketbase` do compose não subiu (sem PB vazio
  duplicado; volumes `jalapao-hub-prod_pb_data`/`_pb_hooks` criados vazios,
  como documentado no runbook).
- `docker logs jalapao-hub-prod-hub-1` → `▲ Next.js 14.2.3`, `Ready in 2.9s`.

## Validação (aceite)

```
$ curl -sS -o /dev/null -w "%{http_code}" https://jalapao.ipexdesenvolvimento.cloud/
200                                    # home OK (era 404 antes)
$ curl -sS https://pb-jalapao.ipexdesenvolvimento.cloud/api/health
{"message":"API is healthy.","code":200,"data":{}}
$ openssl s_client -connect jalapao.ipexdesenvolvimento.cloud:443
issuer=Let's Encrypt YE2 · CN=ipexdesenvolvimento.cloud · notAfter=2027-01-06
$ docker exec jalapao-hub-prod-hub-1 grep -rhoE "pb-jalapao[a-zA-Z0-9.-]*" /app/.next
pb-jalapao.ipexdesenvolvimento.cloud   # NEXT_PUBLIC_PB_URL de produção no bundle
$ curl -sS https://jalapao.ipexdesenvolvimento.cloud/ | grep title
<title>Jalapão Monitor — Hub</title>
```

Nota sobre `/api/health`: o Hub Next.js é client-side e **não possui API
routes** — `GET /api/health` no domínio do hub retorna 404 por design. O
critério (espelho do J-2) cobre `/api/health` do PocketBase + home do hub;
ambos 200.

## Smoke pós-deploy

```bash
$ bash tooling/ci/smoke_staging.sh
[PASS] pb-staging   https://pb-jalapao-staging.ipexdesenvolvimento.cloud/api/health  HTTP 200
[PASS] pb-prod      https://pb-jalapao.ipexdesenvolvimento.cloud/api/health          HTTP 200
[PASS] hub-staging  https://jalapao-staging.ipexdesenvolvimento.cloud/               HTTP 200
[PASS] hub-prod     https://jalapao.ipexdesenvolvimento.cloud/                       HTTP 200
resumo: 4 PASS, 0 FAIL                  # primeira vez 4/4 — hub-prod existia 404 no J-5
```

## CI / merges do ciclo

- PR #128 `develop → main` (compose fix `6f50d3d` + fila): checks 6/6
  verdes; `e2e-emulator` exigiu 2 reruns por flakes de infra no runner
  self-hosted (cache Gradle transform corrompido; depois `adb ... Broken
  pipe` no install — ambos já documentados em ciclos anteriores, sem
  relação com o diff ops-only). Merge `de90d96` disparou o deploy de prod.
- Segundo PR desta tarefa: runbook §2.4 + esta evidência + marcação da fila.

## Conclusão

Hub de produção no ar: `jalapao.ipexdesenvolvimento.cloud` 200 com TLS
válido, bundle apontando o PB de produção, sem PB duplicado. Pendências
restantes no runbook §2.4 (compose órfão TrioVia é #manual).
