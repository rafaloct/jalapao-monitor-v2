#!/usr/bin/env python3
"""Adapter read-only ``device_status`` -> fotografia do runner (#14).

Lê o estado dos tablets de posto (collection ``device_status``,
migration 1797700000 + ``place_id`` da ENT-4) de um export JSON de
arquivo ou da API do PocketBase (somente ``GET``, token só via
variável de ambiente) e emite a fotografia que ``runner.py`` consome
(``now``/``devices[]``). Não escreve no PocketBase, não agenda nada e
não envia notificação: quem avalia é o runner, quem agenda é o
scheduler externo.

Mapeamento (sem inventar expectativa — spec
``docs/contracts/device-heartbeat.md`` §2/§6):

- um dispositivo por ``tablet_id``, ficando o registro mais recente
  (reinstalação gera registro novo; ``updated`` do servidor é a hora
  que vale, ``reported_at`` é relógio do tablet e é ignorado);
- ``device_id`` = ``tablet_id`` (pseudônimo operacional do posto);
  ``type`` = ``tablet``; ``last_seen_at`` = ``updated`` normalizado
  para RFC 3339 UTC (ausente/ilegível -> ``null`` = ``unknown``);
- ``pairing_status`` = ``paired`` só com conta de posto/gestão e
  ``token_valid`` não-falso; sem conta ou token vencido ->
  ``unpaired`` (sem expectativa de sinal, §2 — o painel já sinaliza
  "sem conta"; alerta de silêncio é para posto vinculado);
- ``place_id`` ausente/inválido vira ``unassigned:<tablet_id>`` —
  sítio único por dispositivo, para dois tablets sem atrativo não
  agregarem num falso ``site_unreachable``;
- ``site_profile`` só entra se ``--coverage-class`` for declarado;
  sem declaração vale o default conservador do avaliador (§4 regra 1).

Privacidade/segredo: só os campos ``id``, ``tablet_id``,
``account_kind``, ``token_valid``, ``place_id`` e ``updated`` são
lidos (na API, via ``fields=``); qualquer outro campo do export é
descartado sem eco. O token nunca vai para argv, log ou saída; erro
de rede reporta só o tipo/status, sem URL nem corpo da resposta.
URL do PocketBase precisa ser HTTPS (loopback HTTP é aceito para
teste local sintético). Nada aqui chama staging/produção por padrão:
sem ``--pb-url`` explícito, a entrada é arquivo.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

SAFE_ID = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$")
READ_FIELDS = "id,tablet_id,account_kind,token_valid,place_id,updated"
COVERAGE_CLASSES = ("continuous", "intermittent", "none")


class AdapterError(ValueError):
    """Entrada/origem inválida — mensagem sem PII nem segredo."""


def _parse_dt(value: object) -> datetime | None:
    if not isinstance(value, str) or not value.strip():
        return None
    text = value.strip().replace("Z", "+00:00")
    if "T" not in text and " " in text:
        text = text.replace(" ", "T", 1)
    try:
        parsed = datetime.fromisoformat(text)
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)


def _iso(moment: datetime) -> str:
    return moment.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def extract_records(payload: object) -> list[dict]:
    """Aceita lista, ``{items}`` (API PB), ``{device_status}`` ou
    ``{records}``; qualquer outra forma falha fechado."""
    if isinstance(payload, list):
        records = payload
    elif isinstance(payload, dict):
        records = None
        for key in ("items", "device_status", "records"):
            if isinstance(payload.get(key), list):
                records = payload[key]
                break
        if records is None:
            raise AdapterError(
                "export deve ser lista ou objeto com items/device_status/"
                "records")
    else:
        raise AdapterError("export deve ser lista ou objeto JSON")
    if not all(isinstance(item, dict) for item in records):
        raise AdapterError("registros de device_status devem ser objetos")
    return records


def build_snapshot(records: list[dict], now: datetime,
                   coverage_class: str | None = None) -> tuple[dict, dict]:
    """Fotografia do runner + contadores (sem ids) do mapeamento."""
    if coverage_class is not None and coverage_class not in COVERAGE_CLASSES:
        raise AdapterError(f"coverage_class inválida: {coverage_class!r}")
    if now.tzinfo is None:
        raise AdapterError("now sem timezone")
    latest: dict[str, tuple[datetime | None, str, dict]] = {}
    skipped_invalid_id = 0
    for record in records:
        tablet_id = record.get("tablet_id")
        if not isinstance(tablet_id, str) or not SAFE_ID.match(tablet_id.strip()):
            skipped_invalid_id += 1
            continue
        tablet_id = tablet_id.strip()
        seen = _parse_dt(record.get("updated"))
        record_id = str(record.get("id") or "")
        current = latest.get(tablet_id)
        # Mais recente vence; empate/ilegível desempata por id
        # (determinístico, independente da ordem do export).
        key = (seen or datetime.min.replace(tzinfo=timezone.utc), record_id)
        if current is None or key > (
                current[0] or datetime.min.replace(tzinfo=timezone.utc),
                current[1]):
            latest[tablet_id] = (seen, record_id, record)

    devices = []
    counters = {"records_read": len(records), "devices": 0,
                "skipped_invalid_tablet_id": skipped_invalid_id,
                "duplicates_collapsed": len(records) - skipped_invalid_id
                - len(latest),
                "unpaired": 0, "without_place": 0, "without_last_seen": 0}
    for tablet_id in sorted(latest):
        seen, _record_id, record = latest[tablet_id]
        paired = (record.get("account_kind") in ("posto", "gestao")
                  and record.get("token_valid") is not False)
        if not paired:
            counters["unpaired"] += 1
        place_id = record.get("place_id")
        if not isinstance(place_id, str) or not SAFE_ID.match(place_id.strip()):
            place_id = f"unassigned:{tablet_id}"
            counters["without_place"] += 1
        else:
            place_id = place_id.strip()
        if seen is None:
            counters["without_last_seen"] += 1
        device = {
            "device_id": tablet_id,
            "type": "tablet",
            "place_id": place_id,
            "state": "active",
            "pairing_status": "paired" if paired else "unpaired",
            "last_seen_at": _iso(seen) if seen else None,
        }
        if coverage_class is not None:
            device["site_profile"] = {"coverage_class": coverage_class}
        devices.append(device)
    counters["devices"] = len(devices)
    return {"now": _iso(now), "devices": devices}, counters


def _check_pb_url(base_url: str) -> str:
    parsed = urllib.parse.urlparse(base_url)
    loopback = parsed.hostname in ("127.0.0.1", "localhost", "::1")
    if parsed.scheme != "https" and not (parsed.scheme == "http" and loopback):
        raise AdapterError(
            "URL do PocketBase deve ser HTTPS (HTTP só em loopback)")
    if not parsed.netloc:
        raise AdapterError("URL do PocketBase inválida")
    return base_url.rstrip("/")


def _http_get_json(url: str, token: str) -> dict:
    request = urllib.request.Request(
        url, method="GET",
        headers={"Authorization": f"Bearer {token}",
                 "Accept": "application/json"})
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            raw = response.read()
    except urllib.error.HTTPError as exc:
        # Só o status: corpo/URL podem ecoar detalhe do servidor.
        raise AdapterError(
            f"PocketBase respondeu HTTP {exc.code} na leitura de "
            "device_status") from None
    except (urllib.error.URLError, TimeoutError) as exc:
        raise AdapterError(
            f"PocketBase inacessível na leitura de device_status "
            f"({type(exc).__name__})") from None
    try:
        payload = json.loads(raw) if raw else {}
    except json.JSONDecodeError:
        raise AdapterError("resposta do PocketBase não é JSON") from None
    if not isinstance(payload, dict):
        raise AdapterError("resposta do PocketBase não é objeto JSON")
    return payload


def fetch_device_status(base_url: str, token: str,
                        get_json=None) -> list[dict]:
    """GET paginado e somente-leitura de ``device_status``."""
    if get_json is None:
        get_json = _http_get_json
    base = _check_pb_url(base_url)
    if not token:
        raise AdapterError("token do PocketBase ausente/vazio")
    records: list[dict] = []
    page = 1
    while True:
        query = urllib.parse.urlencode({
            "page": page, "perPage": 200, "skipTotal": "true",
            "sort": "-updated", "fields": READ_FIELDS,
        })
        payload = get_json(
            f"{base}/api/collections/device_status/records?{query}", token)
        batch = extract_records(payload)
        records.extend(batch)
        if len(batch) < 200:
            return records
        page += 1


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Adapter read-only device_status -> fotografia do "
                    "runner fleet_alert (#14).")
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--input", type=Path,
                        help="export JSON de device_status (arquivo)")
    source.add_argument("--pb-url",
                        help="base HTTPS do PocketBase (leitura GET)")
    parser.add_argument("--pb-token-env", default="PB_FLEET_TOKEN",
                        help="variável de ambiente com o token de leitura "
                             "(nunca o valor em argv)")
    parser.add_argument("--output", type=Path,
                        help="fotografia JSON de saída (padrão: stdout)")
    parser.add_argument("--now",
                        help="instante da fotografia ISO 8601 com timezone "
                             "(padrão: agora UTC)")
    parser.add_argument("--coverage-class", choices=COVERAGE_CLASSES,
                        help="declara site_profile.coverage_class p/ todos; "
                             "sem isto vale o default do avaliador")
    args = parser.parse_args(argv)

    try:
        now = _parse_dt(args.now) if args.now else datetime.now(timezone.utc)
        if now is None:
            raise AdapterError("--now ilegível ou sem timezone")
        if args.input:
            try:
                payload = json.loads(args.input.read_text(encoding="utf-8"))
            except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
                raise AdapterError(
                    f"export ilegível ({type(exc).__name__})") from None
            records = extract_records(payload)
        else:
            token = os.environ.get(args.pb_token_env, "")
            if not token:
                raise AdapterError(
                    f"variável {args.pb_token_env} vazia/ausente")
            records = fetch_device_status(args.pb_url, token)
        snapshot, counters = build_snapshot(records, now, args.coverage_class)
    except AdapterError as exc:
        print(json.dumps({"error": str(exc)}, ensure_ascii=False),
              file=sys.stderr)
        return 2

    text = json.dumps(snapshot, ensure_ascii=False, indent=2) + "\n"
    summary = {"snapshot_now": snapshot["now"], **counters,
               "output": str(args.output) if args.output else "stdout"}
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(text, encoding="utf-8")
        print(json.dumps(summary, ensure_ascii=False))
    else:
        sys.stdout.write(text)
        print(json.dumps(summary, ensure_ascii=False), file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
