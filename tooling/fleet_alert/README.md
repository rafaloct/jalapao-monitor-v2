# Avaliador de alerta offline da frota — `fleet_alert` (#14)

Fatia real e testável da spec
[`docs/contracts/device-heartbeat.md`](../../docs/contracts/device-heartbeat.md)
§6–§7 (com §2–§5 e §8.3, de onde §6–§7 dependem): módulo puro em Python
(somente stdlib) que avalia heartbeats sintéticos e produz transições de
alcançabilidade, eventos de fronteira e objetos `fleet_alert`. Nenhuma
especificação nova — limiares, estados e regras vêm da spec citada; onde a
spec se sobrepõe, a interpretação adotada está registrada abaixo para
revisão, não como decisão.

## Uso

```python
from evaluator import Device, FleetAlertEvaluator, SiteProfile

ev = FleetAlertEvaluator()
ev.record_heartbeat("dev_synth01", received_at)          # §3, idempotente
result = ev.evaluate(now, [Device("dev_synth01", "tablet", "plc_synth01",
                                  last_seen_at=received_at,
                                  site_profile=SiteProfile("continuous"))])
result.reachability   # {"dev_synth01": "online" | "degraded" | "offline" | ...}
result.events         # device.offline_detected / device.back_online / site.unreachable
result.open_alerts    # fleet_alert abertos (dedup §7)
result.findings       # ex.: backend_suspected (§8.3) — não é alerta
```

Todos os instantes são fornecidos pelo chamador com timezone — o tempo
autoritativo é o de recebimento no servidor (§1.2) e o módulo nunca lê o
relógio.

```bash
python3 -m unittest discover -s tooling/fleet_alert -v
```

A suíte também roda no CI existente pelo job `ci/api`, via wrappers
`api/tests/test_fleet_alert_tooling.py` (avaliador) e
`api/tests/test_fleet_alert_runner_ci.py` (persistência/runner), sem
alteração em `.github/workflows`.

## Persistência local + runner one-shot

`persistence.py` grava o estado do avaliador (alcançabilidade anterior,
alertas abertos/suprimidos/resolvidos, streaks de periférico, sequência
de `alert_ref`) num JSON versionado em caminho configurável, com escrita
atômica (tmp + `os.replace` + fsync), permissão `0600` e só ids
opacos/estados/instantes — sem segredo nem PII. Estado corrompido ou de
versão desconhecida falha fechado (exit 2, sem sobrescrever): avaliar
com dedup perdido reabriria alertas duplicados.

`runner.py` é uma avaliação por execução, para um scheduler externo
(cron/systemd timer) chamar — ele mesmo não agenda nada:

```bash
python3 tooling/fleet_alert/runner.py \
    --input fotografia.json --state estado.json --alerts alertas.jsonl
```

A fotografia é um JSON de arquivo (`now`, `devices[]`, `heartbeats[]`
opcional, `net_diag_api_failures[]` opcional; formato completo no
docstring de `runner.py`). Eventos, alertas abertos/resolvidos e
findings novos são anexados ao JSONL; o resumo da avaliação sai em
stdout. Reexecutar com a mesma fotografia/instante é idempotente
(nenhuma linha nova); um lock exclusivo no estado serializa execuções
concorrentes. Reiniciar entre execuções preserva dedup §7 e streaks
§3.1.1 — é a fatia local/segura de persistência+scheduler da #14, sem
produção e sem dado real.

## Adapter `device_status` -> fotografia (read-only)

`adapter.py` lê a collection `device_status` (export JSON de arquivo
ou API do PocketBase somente com `GET`, token só via variável de
ambiente `PB_FLEET_TOKEN`, URL HTTPS) e emite a fotografia do runner:
um dispositivo por `tablet_id` (registro mais recente por `updated`
do servidor), `paired` só com conta de posto/gestão e token válido,
`place_id` ausente vira sítio único `unassigned:<tablet_id>` para não
agregar falso `site_unreachable`. Só `id/tablet_id/account_kind/
token_valid/place_id/updated` são lidos; campo extra/PII é descartado
sem eco e o token nunca aparece em saída/log.

```bash
python3 tooling/fleet_alert/adapter.py --input device_status.json \
    --output fotografia.json --coverage-class continuous
# ou, com token de leitura no ambiente (nunca em argv):
PB_FLEET_TOKEN=<redacted> \
    --pb-url https://<pocketbase> --output fotografia.json
python3 tooling/fleet_alert/runner.py --input fotografia.json \
    --state estado.json --alerts alertas.jsonl
```

Sem `--coverage-class` vale o default conservador do avaliador
(`intermittent`, janela integral). O adapter não escreve no
PocketBase, não agenda e não notifica; apontá-lo para
staging/produção é ato do operador/scheduler, não default. Testes
sintéticos com fake de GET em `test_adapter.py`, ponte de CI
`api/tests/test_fleet_alert_adapter_ci.py`.

## Scheduler staging/sintético

`scheduler.py` fecha o loop adapter+runner: a cada tick relê
`device_status` (arquivo sintético ou PocketBase **de staging**, só
`GET`), fotografa e avalia uma vez, com dedup §7 entre ticks e resumo
JSON por tick. Guardas fail-closed: `--environment` só
`staging|synthetic`; `--pb-url` só host com `staging` ou loopback
(produção recusada antes de qualquer rede); token só via
`PB_FLEET_TOKEN`; tick inválido não toca estado/JSONL e o loop segue.
Nenhuma notificação externa — saída é JSONL local + stdout.

```bash
python3 tooling/fleet_alert/scheduler.py --environment synthetic \
    --device-status device_status_sintetico.json \
    --state estado.json --alerts alertas.jsonl \
    --interval-seconds 60 --max-runs 3 --coverage-class continuous
```

Templates systemd/cron em `deploy/` (desligados por padrão; instalar
em ambiente real é ato do operador). Testes em `test_scheduler.py`,
ponte de CI `api/tests/test_fleet_alert_scheduler_ci.py`.

## O que é avaliado

- **Expectativa (§2):** só `state=active` + `pairing=paired` espera sinal;
  `tablet`/`tv_display` reportam por si, `thermal_printer`/`qr_reader` são
  mediados pelo host (§3.1.1: 3 batidas `unreachable` consecutivas →
  `offline`; host mudo rebaixa periférico a `unknown`, nunca a `offline`),
  `camera` fora da spec, `router` inferido, `other` `not_expected`.
- **Contexto (§4):** sem `site_profile`, `intermittent` + janela integral;
  silêncio só dentro da `operating_window` civil BRT, exceto `max_silence`;
  `coverage_class=none` só mantém `max_silence`.
- **Limiares (§5):** tabela normativa por tipo × contexto —
  tablet continuous 5/15 min + 26 h, intermittent 30 min/2 h + 26 h;
  tv_display continuous 5/10 min + 12 h, intermittent 20/60 min + 12 h
  (`warn_after`/`offline_after`/`max_silence`).
- **Estados e eventos (§6):** `not_expected`/`unknown`/`online`/`degraded`/
  `offline`; evento só em `offline` (`device.offline_detected`) e na volta
  (`device.back_online`) — `degraded` é só projeção, sem evento nem alerta.
  Nunca bateu = `unknown`, nunca alerta.
- **Alerta (§7):** `device_offline`/`peripheral_offline`/`site_unreachable`,
  no máximo um aberto por `device_id + kind` (dedup atualiza `context`),
  severidade fixa `warn`, `acknowledge` registra ciência sem resolver,
  resoluções `recovered`/`state_change`/`context_change`.
- **Correlação (§8.3):** todos os esperados de um site `offline` na mesma
  avaliação abrem um único `site_unreachable` com `affected_devices[]` e
  suprimem os individuais enquanto ele estiver aberto (suprimido reabre
  como o mesmo alerta quando o site resolve e o dispositivo segue
  `offline`); o alerta de site resolve quando ≥1 dispositivo volta. Frota
  inteira muda (todos os sites) ou `net_diag` com `api_base`
  `http_5xx`/`tls_error` em múltiplos sites é suspeita de backend: nenhum
  `fleet_alert`, só finding `backend_suspected`.
- **Idempotência (§3.3/§7):** batida duplicada/atrasada não move
  `last_seen_at` nem reconta periféricos; reavaliar o mesmo
  instante/fotografia não gera transição, evento nem alerta novo.

## Interpretações registradas (revisar na spec, não aqui)

1. §8.3 padrões 1 ("um dispositivo offline") e 2 ("todos os esperados do
   site") se sobrepõem num site com um único dispositivo esperado. Aqui,
   site com 1 esperado gera `device_offline`; a agregação
   `site_unreachable` exige ≥2 esperados `offline`.
2. §5 marca a 1ª batida `degraded` do host como `warn_after` do periférico;
   §3.1.1 diz que `ok`/`degraded` retorna o periférico a `online`. Aqui,
   `degraded` a partir de `online` vira `degraded` (§5) e a partir de
   `offline` volta a `online` com `back_online` (§3.1.1).
3. Fora da `operating_window` (§4) a projeção é `not_expected` e nenhum
   alerta novo abre (exceto `max_silence`), mas alerta já aberto não
   resolve pelo fim da janela — §7 só admite `recovered`/`state_change`/
   `context_change`.

## Limites

- **Persistência só local:** o estado sobrevive a reinício do runner num
  JSON local (acima), mas não há persistência no backend, consulta
  §9 nem painel — isso segue trabalho do backend futuro (§16 da spec).
  O JSONL é log/fila local, não trilha de auditoria §12.
- **Sem notificação:** nenhum push/e-mail/webhook/painel — canal de entrega
  é decisão de observabilidade (§16, tarefa 14.4). O runner só anexa
  JSONL local; quem consome decide o que fazer.
- **Sem produção:** não lê PocketBase, `device_status`, inventário real nem
  relógio; scheduler só staging/sintético com templates desligados
  (instalar em ambiente real é ato do operador), não expõe endpoint (§3/§9) e não altera
  `device.state`/`pairing` (§1.5/§6). Entradas são fotografias
  sintéticas/de arquivo montadas pelo chamador.
- **Sem diagnóstico ativo:** `net_diag` (§8.2) entra apenas como o sinal já
  classificado de falha de `api_base` por site; probes e relatório não são
  implementados aqui.
- A spec segue `PROPOSED` aguardando revisão (#109): se limiares ou regras
  mudarem lá, este módulo acompanha a spec — ele não a substitui.
