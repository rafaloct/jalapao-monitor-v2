# Sonda de host mínima — `host_probe` (#14)

Parte versionável do item **F1.4** de
[`docs/operations/OBSERVABILITY_PLAN.md`](../../docs/operations/OBSERVABILITY_PLAN.md):
um script stdlib que lê disco (`statvfs`), memória (`/proc/meminfo`,
`MemAvailable`) e load15 (`/proc/loadavg`) do próprio host e compara com
os limiares já registrados no plano (§2/§5) — disco `warn` ≥80% /
`crit` ≥90%, memória `crit` ≥90%, load15 `crit` ≥4× núcleos. Nenhuma
especificação nova, nenhum agente novo, **nenhuma rede**: a saída é um
JSON de métricas agregadas + achados, sem segredo nem dado pessoal.

```bash
python3 tooling/observability/host_probe.py            # filesystem /
python3 tooling/observability/host_probe.py --path /caminho/do/volume
```

Exit codes: `0` ok, `1` warn/crit, `2` erro de leitura (fail-closed —
sonda que não lê não declara o host saudável). É o formato para um cron
do operador logar a cada 60–300 s (frequência do plano §2) e tratar
exit ≠ 0 repetido como incidente.

Testes sintéticos (sem host real), também no CI pela ponte
`api/tests/test_host_probe_ci.py` no job existente `ci/api`:

```bash
python3 -m unittest discover -s tooling/observability -v
```

## Limites / gate que segue

Instalar e agendar no host real, empurrar ping para o heartbeat passivo
e escolher o canal de alerta continuam `#manual` do plano (acesso ao
host e conta/canal do mantenedor). Este script não agenda nada, não
notifica ninguém e não prova saturação de contêiner (`docker info`,
restart count) — isso segue no F1.3/F1.4 operacional.
