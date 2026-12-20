"""Persistência local do estado do avaliador de ``fleet_alert`` (#14).

Grava o snapshot de ``FleetAlertEvaluator.export_state()`` num JSON
versionado, em caminho configurável pelo chamador, com escrita atômica
(arquivo temporário no mesmo diretório + ``os.replace`` + fsync) e
permissão ``0600``. O conteúdo é só ids opacos de dispositivo/site,
estados derivados e instantes — nenhum segredo, token ou PII entra no
arquivo (o avaliador nem os conhece).

Fail-closed: arquivo existente corrompido, de versão desconhecida ou com
estado inválido levanta ``StateStoreError`` e **não** é sobrescrito —
avaliar com dedup (§7) perdido reabriria alertas duplicados. Arquivo
ausente = primeira execução (avaliador novo).

Sem rede, sem notificação, sem produção: é estado local de um runner
one-shot (ver ``runner.py``); persistência no backend segue §16 da spec
``docs/contracts/device-heartbeat.md``.
"""

from __future__ import annotations

import json
import os
import tempfile
from pathlib import Path

from evaluator import FleetAlertEvaluator

STATE_SCHEMA_VERSION = 1


class StateStoreError(RuntimeError):
    """Estado persistido ilegível/inválido — não avaliar nem sobrescrever."""


def load_evaluator(state_path: Path) -> tuple[FleetAlertEvaluator, list[str]]:
    """Lê o estado persistido; ausente = avaliador novo.

    Retorna também as chaves de findings ativos (dedup de emissão do
    runner entre execuções). Qualquer problema de leitura/validação é
    ``StateStoreError`` — nunca um reset silencioso.
    """
    if not state_path.exists():
        return FleetAlertEvaluator(), []
    try:
        raw = json.loads(state_path.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise StateStoreError(
            f"estado ilegível em {state_path}: {exc}") from exc
    if not isinstance(raw, dict):
        raise StateStoreError(f"estado em {state_path} não é um objeto JSON")
    version = raw.get("schema_version")
    if version != STATE_SCHEMA_VERSION:
        raise StateStoreError(
            f"schema_version de estado desconhecida: {version!r} "
            f"(esperado {STATE_SCHEMA_VERSION})")
    findings = raw.get("active_findings", [])
    if not isinstance(findings, list) or not all(
        isinstance(x, str) for x in findings
    ):
        raise StateStoreError("active_findings inválido no estado persistido")
    try:
        evaluator = FleetAlertEvaluator.from_state(raw.get("evaluator"))
    except ValueError as exc:
        raise StateStoreError(
            f"estado do avaliador inválido em {state_path}: {exc}") from exc
    return evaluator, list(findings)


def save_evaluator(
    state_path: Path,
    evaluator: FleetAlertEvaluator,
    active_findings: list[str],
) -> None:
    """Escrita atômica do snapshot (tmp no mesmo dir + replace + fsync)."""
    payload = {
        "schema_version": STATE_SCHEMA_VERSION,
        "evaluator": evaluator.export_state(),
        "active_findings": sorted(active_findings),
    }
    text = json.dumps(payload, ensure_ascii=False, indent=2, sort_keys=True)
    state_path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(
        dir=state_path.parent, prefix=state_path.name + ".", suffix=".tmp")
    try:
        os.fchmod(fd, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(text + "\n")
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp_name, state_path)
    except BaseException:
        try:
            os.unlink(tmp_name)
        except OSError:
            pass
        raise
    _fsync_dir(state_path.parent)


def _fsync_dir(directory: Path) -> None:
    try:
        dir_fd = os.open(directory, os.O_RDONLY)
    except OSError:
        return
    try:
        os.fsync(dir_fd)
    except OSError:
        pass
    finally:
        os.close(dir_fd)
