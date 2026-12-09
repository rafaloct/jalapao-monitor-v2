"""Weekly normative surveillance Cloud Function for Jalapao Monitor v2.

Port of ops/aws/lambda/monitor_delta.py (AWS-2) to GCP (GCP-IAC-01):
S3 versioned snapshots -> GCS `jalapao-normative-watch` (versioning),
SNS email topic -> Pub/Sub `jalapao-normative-alerts` (o subscriber que
envia e-mail — SendGrid/Mailgun — fica para tarefa propria; a spec §1
mapeia SNS → Pub/Sub + subscriber Function).

Checks official public normative sources (Mateiros Barco Digital API,
DOE-TO, Naturatins, and COMURJA municipal portals), computes SHA-256
digests without storing raw PII/text from gazettes, persists versioned
JSON snapshots to GCS, and publishes baseline/delta alerts to Pub/Sub.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import ssl
import urllib.error
import urllib.request
from datetime import datetime, timezone
from typing import Any

try:  # SDK real na Cloud Function; os testes injetam fakes duck-typed.
    from google.api_core import exceptions as _gax
    from google.cloud import pubsub_v1 as _pubsub
    from google.cloud import storage as _storage
except ImportError:  # pragma: no cover - ambiente sem SDK (pytest local)
    _gax = None  # type: ignore[assignment]
    _pubsub = None  # type: ignore[assignment]
    _storage = None  # type: ignore[assignment]

_NOT_FOUND: tuple[type[Exception], ...] = (
    (_gax.NotFound, FileNotFoundError) if _gax is not None else (FileNotFoundError,)
)

USER_AGENT = "JalapaoMonitor-NormativeWatch/1.0 (+https://jalapao.ipexdesenvolvimento.cloud)"

KEYWORDS = (
    "turismo",
    "tts",
    "taxa",
    "voucher",
    "naturatins",
    "fervedouro",
    "capacidade",
    "clpi",
    "quilombola",
    "comtur",
    "sedematur",
    "atrativo",
    "condutor",
)

SOURCES: list[dict[str, str]] = [
    {
        "id": "mateiros_barco_digital",
        "name": "Mateiros DOE API (Barco Digital)",
        "url": "https://api-pmmateiros.barcodigital.com.br/api/publico/diario/filtrar",
        "kind": "barco_json",
    },
    {
        "id": "to_doe",
        "name": "Diario Oficial do Estado do Tocantins (DOE-TO)",
        "url": "https://diariooficial.to.gov.br/",
        "kind": "html",
    },
    {
        "id": "to_naturatins",
        "name": "Portal Naturatins (TO)",
        "url": "https://www.to.gov.br/naturatins/",
        "kind": "html",
    },
    {
        "id": "sao_felix_api_leis",
        "name": "Sao Felix do Tocantins (API Leis)",
        "url": "https://acessoainformacao.saofelix.to.gov.br/api/leis",
        "kind": "json_or_html",
    },
    {
        "id": "lizarda_portal",
        "name": "Prefeitura de Lizarda (COMURJA)",
        "url": "https://www.lizarda.to.gov.br/",
        "kind": "html",
    },
    {
        "id": "dianopolis_portal",
        "name": "Prefeitura de Dianopolis (COMURJA)",
        "url": "https://www.dianopolis.to.gov.br/",
        "kind": "html",
    },
    {
        "id": "aurora_doe",
        "name": "Prefeitura de Aurora do Tocantins DOE (COMURJA)",
        "url": "https://auroradotocantins.to.gov.br/diario-oficial-eletronico-da-prefeitura-municipal-de-aurora-do-tocantins",
        "kind": "html",
    },
]

_TITLE_RE = re.compile(r"<title[^>]*>(.*?)</title>", re.IGNORECASE | re.DOTALL)
_HREF_RE = re.compile(
    r'href=["\']([^"\']*(?:diario|decreto|lei|portaria|edicao|instrucao|turismo)[^"\']*)["\']',
    re.IGNORECASE,
)
_VOLATILE_RE = re.compile(
    r'(?:csrf[-_]?token|__RequestVerificationToken|nonce)["\s:=]+["\']?[A-Za-z0-9+/=_-]{8,}["\']?',
    re.IGNORECASE,
)


def _sha256_text(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8", errors="replace")).hexdigest()


def _extract_keyword_hits(text: str) -> list[str]:
    lowered = text.lower()
    return sorted({kw for kw in KEYWORDS if kw in lowered})


def _summarize_barco_json(raw_body: str) -> dict[str, Any]:
    """Extracts only edition metadata and content hashes (no raw gazette PII)."""
    payload = json.loads(raw_body)
    items = payload.get("data") if isinstance(payload, dict) else []
    if not isinstance(items, list):
        items = []

    editions = []
    for item in items[:10]:
        if not isinstance(item, dict):
            continue
        conteudo = str(item.get("conteudo") or "")
        editions.append(
            {
                "id": item.get("id"),
                "edicao": item.get("edicao"),
                "tipo_edicao_id": item.get("tipo_edicao_id"),
                "data": item.get("data"),
                "conteudo_sha256": _sha256_text(conteudo) if conteudo else None,
                "keyword_hits": _extract_keyword_hits(conteudo),
            }
        )

    canonical = json.dumps(editions, sort_keys=True, ensure_ascii=False)
    return {
        "latest_editions": editions,
        "digest": _sha256_text(canonical),
    }


def _summarize_html_or_generic(raw_body: str) -> dict[str, Any]:
    """Extracts structural legislative indicators without storing raw page text."""
    title_match = _TITLE_RE.search(raw_body)
    title = re.sub(r"\s+", " ", title_match.group(1)).strip()[:160] if title_match else ""
    links = sorted({m.group(1).strip()[:200] for m in _HREF_RE.finditer(raw_body)})[:25]
    cleaned = _VOLATILE_RE.sub("", raw_body)
    summary = {
        "title": title,
        "normative_links_count": len(links),
        "normative_links_sample": links[:10],
        "keyword_hits": _extract_keyword_hits(cleaned),
    }
    digest_material = json.dumps(
        {
            "title": title,
            "links": links,
            "keywords": summary["keyword_hits"],
        },
        sort_keys=True,
        ensure_ascii=False,
    )
    summary["digest"] = _sha256_text(digest_material)
    return summary


def fetch_source(source: dict[str, str], timeout_sec: int = 10) -> dict[str, Any]:
    """Fetches one normative source safely; network/HTTP errors are captured, not fatal."""
    url = source["url"]
    kind = source.get("kind", "html")
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    ctx = ssl.create_default_context()

    try:
        max_bytes = 4 * 1024 * 1024 if kind in ("barco_json", "json_or_html") else 512 * 1024
        with urllib.request.urlopen(req, timeout=timeout_sec, context=ctx) as resp:
            status = int(getattr(resp, "status", 200))
            raw_bytes = resp.read(max_bytes)
            raw_body = raw_bytes.decode("utf-8", errors="replace")
            headers = {
                k.lower(): v
                for k, v in resp.headers.items()
                if k.lower() in ("etag", "last-modified", "content-type")
            }

        if kind == "barco_json":
            parsed = _summarize_barco_json(raw_body)
        elif kind == "json_or_html" and raw_body.lstrip().startswith(("{", "[")):
            parsed = {"digest": _sha256_text(raw_body), "json_length": len(raw_body)}
        else:
            parsed = _summarize_html_or_generic(raw_body)

        return {
            "id": source["id"],
            "name": source["name"],
            "url": url,
            "ok": True,
            "http_status": status,
            "headers": headers,
            **parsed,
        }
    except urllib.error.HTTPError as exc:
        return {
            "id": source["id"],
            "name": source["name"],
            "url": url,
            "ok": False,
            "http_status": int(exc.code),
            "error": f"HTTPError:{exc.code}",
            "digest": f"http_error:{exc.code}",
        }
    except Exception as exc:  # noqa: BLE001 - capture per-source transport failures
        return {
            "id": source["id"],
            "name": source["name"],
            "url": url,
            "ok": False,
            "http_status": None,
            "error": f"{type(exc).__name__}:{str(exc)[:120]}",
            "digest": f"transport_error:{type(exc).__name__}",
        }


def compute_delta(
    previous_snapshot: dict[str, Any] | None,
    current_results: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Computes per-source digest changes against the previous snapshot."""
    if not previous_snapshot:
        return []

    prev_by_id = {
        src["id"]: src
        for src in previous_snapshot.get("sources", [])
        if isinstance(src, dict) and "id" in src
    }
    changes: list[dict[str, Any]] = []
    for cur in current_results:
        prev = prev_by_id.get(cur["id"])
        if prev is None:
            changes.append(
                {
                    "id": cur["id"],
                    "name": cur["name"],
                    "reason": "new_source",
                    "previous_digest": None,
                    "current_digest": cur.get("digest"),
                }
            )
        elif prev.get("digest") != cur.get("digest"):
            changes.append(
                {
                    "id": cur["id"],
                    "name": cur["name"],
                    "reason": "digest_changed",
                    "previous_digest": prev.get("digest"),
                    "current_digest": cur.get("digest"),
                    "http_status": cur.get("http_status"),
                }
            )
    return changes


def _load_previous_snapshot(storage_client: Any, bucket: str) -> dict[str, Any] | None:
    try:
        blob = storage_client.bucket(bucket).blob("snapshots/latest.json")
        return json.loads(blob.download_as_bytes().decode("utf-8"))
    except _NOT_FOUND:
        return None


def run_watch(
    *,
    bucket: str,
    alerts_topic: str,
    timeout_sec: int = 10,
    force_notify: bool = False,
    storage_client: Any = None,
    publisher: Any = None,
    fetcher: Any = fetch_source,
    now_utc: datetime | None = None,
) -> dict[str, Any]:
    """Executes one surveillance cycle: fetch -> diff -> GCS snapshot -> Pub/Sub alert."""
    if storage_client is None:
        if _storage is None:
            raise RuntimeError("google-cloud-storage nao instalado e nenhum client injetado")
        storage_client = _storage.Client()
    ts = now_utc or datetime.now(timezone.utc)

    previous_snapshot = _load_previous_snapshot(storage_client, bucket)
    baseline_initialized = previous_snapshot is None

    results = [fetcher(src, timeout_sec=timeout_sec) for src in SOURCES]
    changes = compute_delta(previous_snapshot, results)

    snapshot = {
        "schema_version": "1.0",
        "generated_at_utc": ts.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "sources_count": len(results),
        "ok_count": sum(1 for r in results if r.get("ok")),
        "sources": results,
    }
    snapshot_body = json.dumps(snapshot, indent=2, ensure_ascii=False).encode("utf-8")

    date_prefix = ts.strftime("%Y/%m/%d")
    stamp = ts.strftime("%Y%m%dT%H%M%SZ")
    snapshot_key = f"snapshots/{date_prefix}/snapshot-{stamp}.json"

    gcs_bucket = storage_client.bucket(bucket)
    gcs_bucket.blob(snapshot_key).upload_from_string(
        snapshot_body, content_type="application/json"
    )
    gcs_bucket.blob("snapshots/latest.json").upload_from_string(
        snapshot_body, content_type="application/json"
    )

    diff_key: str | None = None
    if changes:
        diff_key = f"diffs/{date_prefix}/delta-{stamp}.json"
        diff_payload = {
            "generated_at_utc": snapshot["generated_at_utc"],
            "snapshot_key": snapshot_key,
            "changes": changes,
        }
        gcs_bucket.blob(diff_key).upload_from_string(
            json.dumps(diff_payload, indent=2, ensure_ascii=False).encode("utf-8"),
            content_type="application/json",
        )

    pubsub_message_id: str | None = None
    should_notify = baseline_initialized or bool(changes) or force_notify
    if should_notify and alerts_topic:
        if publisher is None:
            if _pubsub is None:
                raise RuntimeError(
                    "google-cloud-pubsub nao instalado e nenhum publisher injetado"
                )
            publisher = _pubsub.PublisherClient()
        if baseline_initialized:
            subject = "[jalapao-monitor] Vigilancia Normativa: baseline inicial"
        elif changes:
            subject = f"[jalapao-monitor] Vigilancia Normativa: {len(changes)} alteracao(oes)"
        else:
            subject = "[jalapao-monitor] Vigilancia Normativa: execucao sem alteracoes"

        alert_payload = {
            "event": "normative_watch_run",
            "generated_at_utc": snapshot["generated_at_utc"],
            "baseline_initialized": baseline_initialized,
            "snapshot_gcs_uri": f"gs://{bucket}/{snapshot_key}",
            "diff_gcs_uri": f"gs://{bucket}/{diff_key}" if diff_key else None,
            "sources_checked": snapshot["sources_count"],
            "sources_ok": snapshot["ok_count"],
            "changes_detected": len(changes),
            "changes": changes,
        }
        future = publisher.publish(
            alerts_topic,
            json.dumps(alert_payload, indent=2, ensure_ascii=False).encode("utf-8"),
            subject=subject[:100],
        )
        pubsub_message_id = future.result()

    return {
        "status": "ok",
        "generated_at_utc": snapshot["generated_at_utc"],
        "bucket": bucket,
        "snapshot_key": snapshot_key,
        "diff_key": diff_key,
        "baseline_initialized": baseline_initialized,
        "sources_checked": snapshot["sources_count"],
        "sources_ok": snapshot["ok_count"],
        "changes_detected": len(changes),
        "pubsub_message_id": pubsub_message_id,
    }


def run_http(request: Any = None) -> dict[str, Any]:
    """HTTP entrypoint — invocado pelo Cloud Scheduler (POST semanal, OIDC).

    O body JSON opcional aceita `force_notify: true` para execucao manual
    com notificacao mesmo sem delta.
    """
    body: dict[str, Any] = {}
    if request is not None:
        get_json = getattr(request, "get_json", None)
        body = (get_json(silent=True) if callable(get_json) else request) or {}
    bucket = os.environ["WATCH_BUCKET"]
    alerts_topic = os.environ.get("ALERTS_TOPIC", "")
    timeout_sec = int(os.environ.get("SOURCES_TIMEOUT_SEC", "10"))

    return run_watch(
        bucket=bucket,
        alerts_topic=alerts_topic,
        timeout_sec=timeout_sec,
        force_notify=bool(body.get("force_notify", False)),
    )
