#!/usr/bin/env python3
"""Scheduler staging/sintético do ``fleet_alert`` (#14).

Fecha a fatia que faltava entre adapter e runner: um processo simples
(stdlib) que, a cada tick, relê ``device_status`` (arquivo sintético ou
PocketBase **de staging**, somente ``GET`` via ``adapter.py``), monta a
fotografia e chama ``runner.run_once`` — estado persistido + JSONL
local, dedup §7 entre ticks.

Guardas (fail-closed, sem gate novo):

- ``--environment`` só aceita ``staging`` ou ``synthetic``;
- ``--pb-url`` só é aceito se o host contiver ``staging`` ou for
  loopback — produção é recusada antes de qualquer rede;
- token só via ``PB_FLEET_TOKEN`` no ambiente, nunca em argv/log;
- **nenhuma notificação externa** (push/e-mail/webhook/painel seguem
  decisão §16): a saída é o JSONL local + resumo JSON por tick;
- tick inválido (arquivo ilegível, fotografia inválida) não toca
  estado/JSONL (garantia do runner), é registrado no resumo e o
  scheduler segue para o próximo tick; ``--max-runs`` limita a prova.

Uso (prova sintética, 3 ticks)::

    python3 tooling/fleet_alert/scheduler.py \
        --environment synthetic \
        --device-status device_status_sintetico.json \
        --state estado.json --alerts alertas.jsonl \
        --interval-seconds 60 --max-runs 3

Uso staging (leitura): trocar ``--device-status`` por
``--pb-url https://<pocketbase-staging>`` com ``PB_FLEET_TOKEN`` no
ambiente. Templates systemd/cron em ``deploy/`` (desligados por
padrão; instalar em ambiente real é ato do operador).
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlparse

sys.path.insert(0, str(Path(__file__).resolve().parent))

from adapter import AdapterError, build_snapshot, extract_records  # noqa: E402
from adapter import fetch_device_status  # noqa: E402
from persistence import StateStoreError  # noqa: E402
from runner import InputError, run_once  # noqa: E402

ENVIRONMENTS = ("staging", "synthetic")
LOOPBACK_HOSTS = ("127.0.0.1", "localhost", "::1")


class SchedulerError(ValueError):
    """Configuração recusada antes de qualquer tick/rede."""


def check_pb_url_staging(pb_url: str) -> str:
    """Só staging/loopback: produção nunca é alcançada por engano."""
    parsed = urlparse(pb_url)
    host = (parsed.hostname or "").lower()
    if parsed.scheme != "https" and host not in LOOPBACK_HOSTS:
        raise SchedulerError("pb-url precisa ser HTTPS (loopback pode HTTP)")
    if host not in LOOPBACK_HOSTS and "staging" not in host:
        raise SchedulerError(
            "pb-url recusada: host sem 'staging' (produção fora de escopo)")
    return pb_url.rstrip("/")


def load_records(device_status: Path | None, pb_url: str | None) -> list[dict]:
    if device_status is not None:
        try:
            payload = json.loads(device_status.read_text(encoding="utf-8"))
        except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise SchedulerError(f"device_status ilegível: {exc}") from exc
        return extract_records(payload)
    token = os.environ.get("PB_FLEET_TOKEN", "")
    if not token:
        raise SchedulerError("PB_FLEET_TOKEN ausente no ambiente")
    return fetch_device_status(check_pb_url_staging(pb_url or ""), token)


def tick(now: datetime, *, device_status: Path | None, pb_url: str | None,
         state: Path, alerts: str, workdir: Path,
         coverage_class: str | None = None) -> dict:
    """Um tick completo: relê a fonte, fotografa, avalia uma vez."""
    records = load_records(device_status, pb_url)
    snapshot, counters = build_snapshot(records, now, coverage_class)
    workdir.mkdir(parents=True, exist_ok=True)
    snapshot_path = workdir / "fotografia.json"
    tmp = snapshot_path.with_name(snapshot_path.name + ".tmp")
    tmp.write_text(json.dumps(snapshot, ensure_ascii=False, sort_keys=True),
                   encoding="utf-8")
    os.replace(tmp, snapshot_path)
    summary = run_once(snapshot_path, state, alerts)
    summary["adapter"] = counters
    return summary


def run_scheduler(*, interval_seconds: float, max_runs: int,
                  tick_fn, clock=None, sleep=None) -> list[dict]:
    """Loop de ticks testável: relógio/sleep injetáveis, sem rede aqui.

    Tick que falha vira resumo ``{"error": ...}`` e o loop continua —
    um arquivo sintético momentaneamente inválido não mata o scheduler
    nem toca o estado (runner fail-closed). ``max_runs=0`` roda até
    interromper (uso com systemd); prova usa ``max_runs`` finito.
    """
    if interval_seconds < 0:
        raise SchedulerError("interval-seconds não pode ser negativo")
    if max_runs < 0:
        raise SchedulerError("max-runs não pode ser negativo")
    clock = clock or (lambda: datetime.now(timezone.utc))
    sleep = sleep or time.sleep
    summaries: list[dict] = []
    run = 0
    while max_runs == 0 or run < max_runs:
        run += 1
        try:
            summary = tick_fn(clock())
            summary = {"tick": run, "ok": True, **summary}
        except (SchedulerError, AdapterError, InputError,
                StateStoreError) as exc:
            summary = {"tick": run, "ok": False, "error": str(exc)}
        summaries.append(summary)
        print(json.dumps(summary, ensure_ascii=False, sort_keys=True),
              flush=True)
        if max_runs == 0 or run < max_runs:
            sleep(interval_seconds)
    return summaries


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Scheduler staging/sintético fleet_alert (#14): "
                    "ticks adapter+runner, JSONL local, sem notificação "
                    "externa e sem produção.")
    parser.add_argument("--environment", required=True,
                        choices=ENVIRONMENTS)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--device-status", type=Path,
                        help="export JSON sintético de device_status "
                             "(relido a cada tick)")
    source.add_argument("--pb-url",
                        help="PocketBase de staging (host com 'staging'); "
                             "token via PB_FLEET_TOKEN")
    parser.add_argument("--state", required=True, type=Path)
    parser.add_argument("--alerts", required=True,
                        help="JSONL local de alertas (append)")
    parser.add_argument("--workdir", type=Path, default=Path("."),
                        help="onde gravar fotografia.json de cada tick")
    parser.add_argument("--interval-seconds", type=float, default=60.0)
    parser.add_argument("--max-runs", type=int, default=0,
                        help="0 = até interromper; prova usa finito")
    parser.add_argument("--coverage-class", default=None,
                        choices=("continuous", "intermittent", "none"))
    args = parser.parse_args(argv)
    try:
        if args.pb_url:
            check_pb_url_staging(args.pb_url)
        summaries = run_scheduler(
            interval_seconds=args.interval_seconds,
            max_runs=args.max_runs,
            tick_fn=lambda now: tick(
                now, device_status=args.device_status, pb_url=args.pb_url,
                state=args.state, alerts=args.alerts, workdir=args.workdir,
                coverage_class=args.coverage_class))
    except SchedulerError as exc:
        print(f"fleet_alert scheduler: {exc}", file=sys.stderr)
        return 2
    # Prova finita só passa se todo tick passou; loop infinito não retorna.
    return 0 if all(s["ok"] for s in summaries) else 2


if __name__ == "__main__":
    raise SystemExit(main())
