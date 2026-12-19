"""Runner one-shot do avaliador de ``fleet_alert`` (#14).

Uma execução = uma avaliação: lê uma fotografia sintética/de arquivo
(dispositivos + heartbeats + instante), restaura o estado persistido
(``persistence.py``), avalia com ``evaluator.py`` (§2–§8.3 da spec
``docs/contracts/device-heartbeat.md``), anexa eventos/alertas/findings
novos como JSONL e grava o estado de volta atomicamente. Pensado para
ser chamado por um scheduler externo (cron/systemd timer) — ele mesmo
não agenda nada, não abre rede e **não envia notificação externa**
(push/e-mail/webhook são decisão de observabilidade, §16/tarefa 14.4):
o JSONL é o log/fila local que um canal futuro consumiria.

Idempotência: reexecutar com a mesma fotografia/instante não gera
evento, alerta nem linha JSONL nova (dedup §7 + batida duplicada §3.3 +
finding ativo não reemitido). Um lock exclusivo no arquivo de estado
serializa execuções concorrentes do scheduler. Ordem de escrita: JSONL
(append + fsync) antes do estado — um crash entre os dois pode, no
máximo, reemitir a mesma linha na reexecução (dedupável por
``alert_ref``), nunca perder um alerta aberto do estado.

Uso::

    python3 tooling/fleet_alert/runner.py \
        --input fotografia.json --state estado.json --alerts alertas.jsonl

Formato da fotografia (ids sintéticos/opacos; instantes ISO 8601 com
timezone — tempo de recebimento no servidor, §1.2)::

    {
      "now": "2026-11-21T14:20:00Z",
      "devices": [{
        "device_id": "dev_synth01", "type": "tablet",
        "place_id": "plc_synth01", "state": "active",
        "pairing_status": "paired",
        "last_seen_at": "2026-11-21T14:00:00Z",
        "host_device_id": null,
        "site_profile": {"coverage_class": "continuous",
                         "operating_window": ["08:00", "18:00"]}
      }],
      "heartbeats": [{
        "device_id": "dev_synth01",
        "received_at": "2026-11-21T14:19:00Z",
        "peripherals": [{"peripheral_ref": "dev_synth_prn01",
                         "kind": "thermal_printer", "status": "ok"}]
      }],
      "net_diag_api_failures": ["plc_synth02"]
    }

``state``/``pairing_status``/``last_seen_at``/``host_device_id``/
``site_profile`` são opcionais (defaults do avaliador); ``heartbeats`` e
``net_diag_api_failures`` também. ``--now`` sobrescreve o ``now`` do
arquivo. Saída: resumo JSON (stdout, ou stderr se o JSONL for stdout);
exit 0 em sucesso, 2 em fotografia/estado inválido (fail-closed, sem
tocar estado nem JSONL).
"""

from __future__ import annotations

import argparse
import fcntl
import json
import os
import sys
from datetime import datetime, time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from evaluator import Device, PeripheralReport, SiteProfile  # noqa: E402
from persistence import StateStoreError, load_evaluator, save_evaluator  # noqa: E402


class InputError(ValueError):
    """Fotografia de entrada inválida."""


def _parse_dt(value, field_name: str) -> datetime:
    if not isinstance(value, str):
        raise InputError(f"{field_name} deve ser instante ISO 8601")
    try:
        moment = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError as exc:
        raise InputError(f"{field_name} inválido: {value!r}") from exc
    if moment.tzinfo is None:
        raise InputError(f"{field_name} sem timezone (§1.2)")
    return moment


def _opt_dt(raw: dict, key: str, where: str) -> datetime | None:
    value = raw.get(key)
    return None if value is None else _parse_dt(value, f"{where}.{key}")


def _str(raw: dict, key: str, where: str, default: str | None = None) -> str:
    value = raw.get(key, default)
    if not isinstance(value, str) or not value:
        raise InputError(f"{where}.{key} deve ser string não vazia")
    return value


def _parse_profile(raw, where: str) -> SiteProfile | None:
    if raw is None:
        return None
    if not isinstance(raw, dict):
        raise InputError(f"{where}.site_profile deve ser objeto ou null")
    window = raw.get("operating_window")
    parsed_window = None
    if window is not None:
        if (not isinstance(window, list) or len(window) != 2
                or not all(isinstance(x, str) for x in window)):
            raise InputError(
                f"{where}.site_profile.operating_window deve ser "
                '["HH:MM", "HH:MM"] ou null')
        try:
            parsed_window = (time.fromisoformat(window[0]),
                             time.fromisoformat(window[1]))
        except ValueError as exc:
            raise InputError(
                f"{where}.site_profile.operating_window inválida") from exc
    try:
        return SiteProfile(
            coverage_class=_str(raw, "coverage_class",
                                f"{where}.site_profile",
                                default="intermittent"),
            operating_window=parsed_window,
        )
    except ValueError as exc:
        raise InputError(str(exc)) from exc


def parse_snapshot(raw) -> tuple[datetime | None, list[Device], list, list[str]]:
    if not isinstance(raw, dict):
        raise InputError("fotografia deve ser um objeto JSON")
    unknown = set(raw) - {"now", "devices", "heartbeats",
                          "net_diag_api_failures"}
    if unknown:
        raise InputError(f"campos desconhecidos na fotografia: {sorted(unknown)}")
    now = _opt_dt(raw, "now", "fotografia")
    raw_devices = raw.get("devices")
    if not isinstance(raw_devices, list):
        raise InputError("fotografia.devices deve ser uma lista")
    devices = []
    seen_ids = set()
    for i, item in enumerate(raw_devices):
        where = f"devices[{i}]"
        if not isinstance(item, dict):
            raise InputError(f"{where} deve ser um objeto")
        device_id = _str(item, "device_id", where)
        if device_id in seen_ids:
            raise InputError(f"device_id duplicado: {device_id}")
        seen_ids.add(device_id)
        host = item.get("host_device_id")
        if host is not None and not isinstance(host, str):
            raise InputError(f"{where}.host_device_id deve ser string ou null")
        devices.append(Device(
            device_id=device_id,
            type=_str(item, "type", where),
            place_id=_str(item, "place_id", where),
            state=_str(item, "state", where, default="active"),
            pairing_status=_str(item, "pairing_status", where,
                                default="paired"),
            last_seen_at=_opt_dt(item, "last_seen_at", where),
            site_profile=_parse_profile(item.get("site_profile"), where),
            host_device_id=host,
        ))
    heartbeats = []
    raw_beats = raw.get("heartbeats", [])
    if not isinstance(raw_beats, list):
        raise InputError("fotografia.heartbeats deve ser uma lista")
    for i, item in enumerate(raw_beats):
        where = f"heartbeats[{i}]"
        if not isinstance(item, dict):
            raise InputError(f"{where} deve ser um objeto")
        peripherals = []
        raw_per = item.get("peripherals", [])
        if not isinstance(raw_per, list):
            raise InputError(f"{where}.peripherals deve ser uma lista")
        for j, per in enumerate(raw_per):
            pwhere = f"{where}.peripherals[{j}]"
            if not isinstance(per, dict):
                raise InputError(f"{pwhere} deve ser um objeto")
            status = _str(per, "status", pwhere)
            if status not in ("ok", "degraded", "unreachable", "unknown"):
                raise InputError(f"{pwhere}.status inválido: {status!r}")
            peripherals.append(PeripheralReport(
                peripheral_ref=_str(per, "peripheral_ref", pwhere),
                kind=_str(per, "kind", pwhere),
                status=status,
            ))
        heartbeats.append((
            _str(item, "device_id", where),
            _parse_dt(item.get("received_at"), f"{where}.received_at"),
            tuple(peripherals),
        ))
    failures = raw.get("net_diag_api_failures", [])
    if not isinstance(failures, list) or not all(
        isinstance(x, str) for x in failures
    ):
        raise InputError("net_diag_api_failures deve ser lista de place_id")
    return now, devices, heartbeats, failures


def _alert_record(record: str, alert) -> dict:
    return {
        "record": record,
        "alert_ref": alert.alert_ref,
        "kind": alert.kind,
        "device_id": alert.device_id,
        "via_device_id": alert.via_device_id,
        "place_id": alert.place_id,
        "affected_devices": list(alert.affected_devices),
        "severity": alert.severity,
        "status": alert.status,
        "opened_at": alert.opened_at.isoformat(),
        "last_seen_at": (alert.last_seen_at.isoformat()
                         if alert.last_seen_at else None),
        "resolved_at": (alert.resolved_at.isoformat()
                        if alert.resolved_at else None),
        "resolution": alert.resolution,
        "context": alert.context,
    }


def run_once(input_path: Path, state_path: Path, alerts_path: str,
             now_override: datetime | None = None) -> dict:
    """Uma avaliação completa; retorna o resumo. Erros de entrada/estado
    levantam ``InputError``/``StateStoreError`` sem tocar estado/JSONL."""
    try:
        raw = json.loads(input_path.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise InputError(f"fotografia ilegível em {input_path}: {exc}") from exc
    snapshot_now, devices, heartbeats, failures = parse_snapshot(raw)
    now = now_override or snapshot_now
    if now is None:
        raise InputError("instante de avaliação ausente: informe now no "
                         "arquivo ou --now")

    state_path.parent.mkdir(parents=True, exist_ok=True)
    lock_path = state_path.with_name(state_path.name + ".lock")
    with open(lock_path, "a+", encoding="utf-8") as lock_handle:
        fcntl.flock(lock_handle, fcntl.LOCK_EX)
        evaluator, active_findings = load_evaluator(state_path)
        accepted = sum(
            1 for device_id, received_at, peripherals in heartbeats
            if evaluator.record_heartbeat(device_id, received_at, peripherals)
        )
        result = evaluator.evaluate(now, devices, tuple(failures))

        lines: list[dict] = []
        for event in result.events:
            lines.append({
                "record": "event", "type": event.type,
                "at": event.at.isoformat(), "device_id": event.device_id,
                "place_id": event.place_id,
                "via_device_id": event.via_device_id,
                "last_seen_at": (event.last_seen_at.isoformat()
                                 if event.last_seen_at else None),
                "alert_ref": event.alert_ref,
                "affected_devices": list(event.affected_devices),
                "context": event.context,
            })
        lines += [_alert_record("alert_opened", a)
                  for a in result.opened_alerts]
        lines += [_alert_record("alert_resolved", a)
                  for a in result.resolved_alerts]
        # Finding ativo não reemite a cada janela do scheduler; só volta
        # a emitir depois de limpar e reaparecer.
        current_keys = []
        for finding in result.findings:
            key = json.dumps({"kind": finding.kind, "detail": finding.detail},
                             sort_keys=True)
            current_keys.append(key)
            if key not in active_findings:
                lines.append({"record": "finding", "kind": finding.kind,
                              "at": finding.at.isoformat(),
                              "detail": finding.detail})

        text = "".join(json.dumps(line, ensure_ascii=False, sort_keys=True)
                       + "\n" for line in lines)
        if alerts_path == "-":
            sys.stdout.write(text)
            sys.stdout.flush()
        elif text:
            with open(alerts_path, "a", encoding="utf-8") as handle:
                handle.write(text)
                handle.flush()
                os.fsync(handle.fileno())
        save_evaluator(state_path, evaluator, current_keys)

    return {
        "now": now.isoformat(),
        "devices": len(devices),
        "heartbeats_accepted": accepted,
        "heartbeats_total": len(heartbeats),
        "reachability": result.reachability,
        "events": len(result.events),
        "alerts_opened": [a.alert_ref for a in result.opened_alerts],
        "alerts_resolved": [a.alert_ref for a in result.resolved_alerts],
        "open_alerts": [a.alert_ref for a in result.open_alerts],
        "findings": [f.kind for f in result.findings],
        "jsonl_lines": len(lines),
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Avaliação one-shot de fleet_alert (#14): fotografia "
                    "JSON -> estado persistido + alertas JSONL. Sem rede, "
                    "sem notificação externa, sem produção.")
    parser.add_argument("--input", required=True, type=Path,
                        help="fotografia JSON (devices/heartbeats/now)")
    parser.add_argument("--state", required=True, type=Path,
                        help="arquivo de estado JSON (criado se ausente)")
    parser.add_argument("--alerts", default="-",
                        help="JSONL de saída (append); '-' = stdout")
    parser.add_argument("--now", default=None,
                        help="instante ISO 8601 com timezone (sobrescreve "
                             "o now da fotografia)")
    args = parser.parse_args(argv)
    try:
        now_override = (_parse_dt(args.now, "--now")
                        if args.now is not None else None)
        summary = run_once(args.input, args.state, args.alerts, now_override)
    except (InputError, StateStoreError) as exc:
        print(f"fleet_alert runner: {exc}", file=sys.stderr)
        return 2
    stream = sys.stderr if args.alerts == "-" else sys.stdout
    print(json.dumps(summary, ensure_ascii=False, sort_keys=True),
          file=stream)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
