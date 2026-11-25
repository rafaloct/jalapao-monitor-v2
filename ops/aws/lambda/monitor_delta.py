"""Weekly normative surveillance Lambda for Jalapao Monitor v2 (AWS-2).

Checks official public normative sources (Mateiros Barco Digital API, DOE-TO,
Naturatins, and COMURJA municipal portals), computes SHA-256 digests without
storing raw PII/text from gazettes, persists versioned JSON snapshots to S3,
and publishes baseline/delta alerts to SNS.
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

import boto3
from botocore.exceptions import ClientError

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


def _load_previous_snapshot(s3_client: Any, bucket: str) -> dict[str, Any] | None:
    try:
        obj = s3_client.get_object(Bucket=bucket, Key="snapshots/latest.json")
        return json.loads(obj["Body"].read().decode("utf-8"))
    except ClientError as exc:
        code = exc.response.get("Error", {}).get("Code", "")
        if code in ("NoSuchKey", "404", "NotFound"):
            return None
        raise


def run_watch(
    *,
    bucket: str,
    sns_topic_arn: str,
    timeout_sec: int = 10,
    force_notify: bool = False,
    s3_client: Any = None,
    sns_client: Any = None,
    fetcher: Any = fetch_source,
    now_utc: datetime | None = None,
) -> dict[str, Any]:
    """Executes one surveillance cycle: fetch -> diff -> S3 snapshot -> SNS alert."""
    s3 = s3_client or boto3.client("s3")
    sns = sns_client or boto3.client("sns")
    ts = now_utc or datetime.now(timezone.utc)

    previous_snapshot = _load_previous_snapshot(s3, bucket)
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

    s3.put_object(
        Bucket=bucket,
        Key=snapshot_key,
        Body=snapshot_body,
        ContentType="application/json",
    )
    s3.put_object(
        Bucket=bucket,
        Key="snapshots/latest.json",
        Body=snapshot_body,
        ContentType="application/json",
    )

    diff_key: str | None = None
    if changes:
        diff_key = f"diffs/{date_prefix}/delta-{stamp}.json"
        diff_payload = {
            "generated_at_utc": snapshot["generated_at_utc"],
            "snapshot_key": snapshot_key,
            "changes": changes,
        }
        s3.put_object(
            Bucket=bucket,
            Key=diff_key,
            Body=json.dumps(diff_payload, indent=2, ensure_ascii=False).encode("utf-8"),
            ContentType="application/json",
        )

    sns_message_id: str | None = None
    should_notify = baseline_initialized or bool(changes) or force_notify
    if should_notify and sns_topic_arn:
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
            "snapshot_s3_uri": f"s3://{bucket}/{snapshot_key}",
            "diff_s3_uri": f"s3://{bucket}/{diff_key}" if diff_key else None,
            "sources_checked": snapshot["sources_count"],
            "sources_ok": snapshot["ok_count"],
            "changes_detected": len(changes),
            "changes": changes,
        }
        resp = sns.publish(
            TopicArn=sns_topic_arn,
            Subject=subject[:100],
            Message=json.dumps(alert_payload, indent=2, ensure_ascii=False),
        )
        sns_message_id = resp.get("MessageId")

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
        "sns_message_id": sns_message_id,
    }


def handler(event: dict[str, Any] | None, context: Any) -> dict[str, Any]:
    """AWS Lambda entrypoint."""
    event = event or {}
    bucket = os.environ["WATCH_BUCKET"]
    sns_topic_arn = os.environ.get("SNS_TOPIC_ARN", "")
    timeout_sec = int(os.environ.get("SOURCES_TIMEOUT_SEC", "10"))
    force_notify = bool(event.get("force_notify", False))

    return run_watch(
        bucket=bucket,
        sns_topic_arn=sns_topic_arn,
        timeout_sec=timeout_sec,
        force_notify=force_notify,
    )
