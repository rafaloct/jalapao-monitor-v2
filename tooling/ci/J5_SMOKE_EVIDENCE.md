# J-5 — Smoke pós-merge main (evidência)

Data: 2026-11-19 (UTC) · Executor: Devin CLI / SWE-2 (loop AUTONOMY_ALLOWED=LOOP)
Gatilho: validar que os merges #83 (`agent/infra-autonomous-loop`) e #84
(`develop → main`, merge `be95ffb`) não quebraram o deploy Dokploy.
Na data do check, `main` já incluía também #124–#126 (tip `4875305`).

## Comando

```bash
bash tooling/ci/smoke_staging.sh
```

## Resultado (exit code 1 — ver interpretação)

```
[PASS] pb-staging   https://pb-jalapao-staging.ipexdesenvolvimento.cloud/api/health  HTTP 200
[PASS] pb-prod      https://pb-jalapao.ipexdesenvolvimento.cloud/api/health          HTTP 200
[PASS] hub-staging  https://jalapao-staging.ipexdesenvolvimento.cloud/               HTTP 200
[FAIL] hub-prod     https://jalapao.ipexdesenvolvimento.cloud/                       HTTP 404 (esperado 200)
resumo: 3 PASS, 1 FAIL
```

Verificações complementares:

- `pb-staging /api/health` → `{"message":"API is healthy.","code":200,"data":{}}`
- `pb-prod /api/health` → `{"message":"API is healthy.","code":200,"data":{}}`
- `hub-staging /` → HTTP 200 servindo o app Next.js (`<title>Jalapão Monitor — Hub</title>`)
- `hub-prod /` → `404 page not found` (texto puro, default do Traefik) através
  de Cloudflare (`server: cloudflare`, `cf-ray`) — DNS + TLS + edge ok; não
  existe app Dokploy roteado para o host.
- TLS de `pb-jalapao.ipexdesenvolvimento.cloud`: válido até 2027-01-06.

## Interpretação

O `hub-prod` 404 **não é regressão** dos merges #83/#84: o Hub de produção
nunca foi deployado — `docs/operations/DOKPLOY_RUNBOOK.md` (§checks) registra
"`jalapao.ipexdesenvolvimento.cloud` → 404 — tarefa própria;
`PRODUCTION_ALLOWED=NO` exige autorização". J-2 subiu apenas o hub staging.

## Conclusão

**Deploy Dokploy íntegro pós-merge.** pb prod + pb staging healthy, domínios
respondendo no nível esperado (3×200 + 404 documentado em host sem app).
O FAIL do script reflete cobertura maior que o aceite da tarefa (o script
checa hub-prod, que ainda não existe por decisão de escopo — não por quebra).

Próximo passo sugerido (fora deste ciclo): deploy do Hub produção exige
autorização humana (`PRODUCTION_ALLOWED`) — candidato a `#manual` na fila.
