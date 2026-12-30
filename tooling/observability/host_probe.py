#!/usr/bin/env python3
"""Sonda de host mínima do Jalapão Monitor (issue #14, plano F1.4).

Implementa só a parte versionável do item F1.4 de
``docs/operations/OBSERVABILITY_PLAN.md``: ler disco, memória e load do
próprio host e comparar com os limiares já registrados no plano (§2/§5).
Sem agente novo, sem rede, sem segredo e sem dado pessoal: a saída é um
JSON com métricas agregadas e achados, para um cron do operador logar.

Limiares (OBSERVABILITY_PLAN.md §2 e §5, sem especificação nova):
- disco: ``warn`` a partir de 80% usado, ``crit`` a partir de 90%;
- memória: ``crit`` a partir de 90% usado (``MemAvailable`` do kernel);
- load15: ``crit`` a partir de 4x o número de núcleos.

Fora de escopo, de propósito: instalar/agendar no host real, empurrar
ping para heartbeat passivo e escolher canal de alerta são atos do
operador/mantenedor (``#manual`` no plano). Este script nunca abre rede.

Uso:
    python3 tooling/observability/host_probe.py [--path /]

Exit codes: 0 = ok, 1 = warn/crit (achado presente), 2 = erro de leitura
(fail-closed: sonda que não lê não declara o host saudável).
Somente biblioteca padrão.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

DISK_WARN_PCT = 80.0
DISK_CRIT_PCT = 90.0
MEM_CRIT_PCT = 90.0
LOAD15_PER_CORE_CRIT = 4.0


def parse_meminfo_pct(text: str) -> float:
    """Percentual de memória em uso a partir de ``/proc/meminfo``.

    Uso = ``1 - MemAvailable/MemTotal`` (a estimativa do kernel do que
    pode ser alocado sem swap). Falha fechado sem os dois campos.
    """
    fields: dict[str, float] = {}
    for line in text.splitlines():
        name, sep, rest = line.partition(":")
        if not sep:
            continue
        parts = rest.split()
        if parts:
            try:
                fields[name.strip()] = float(parts[0])
            except ValueError:
                continue
    total = fields.get("MemTotal", 0.0)
    available = fields.get("MemAvailable")
    if total <= 0 or available is None or available < 0 or available > total:
        raise ValueError("meminfo sem MemTotal/MemAvailable válidos")
    return 100.0 * (1.0 - available / total)


def parse_loadavg_load15(text: str) -> float:
    """Load médio de 15 minutos (terceiro campo de ``/proc/loadavg``)."""
    parts = text.split()
    if len(parts) < 3:
        raise ValueError("loadavg incompleto")
    try:
        load15 = float(parts[2])
    except ValueError as exc:
        raise ValueError("loadavg com load15 inválido") from exc
    if load15 < 0:
        raise ValueError("loadavg com load15 negativo")
    return load15


def disk_used_pct(blocks: int, bavail: int) -> float:
    """Percentual usado do filesystem, na mesma base do ``df`` (bavail)."""
    if blocks <= 0 or bavail < 0 or bavail > blocks:
        raise ValueError("statvfs inválido")
    return 100.0 * (1.0 - bavail / blocks)


def evaluate(
    disk_pct: float, mem_pct: float, load15: float, cores: int
) -> list[dict]:
    """Achados pelos limiares do plano; lista vazia = host dentro do alvo."""
    if cores <= 0:
        raise ValueError("cores deve ser positivo")
    findings: list[dict] = []
    if disk_pct >= DISK_CRIT_PCT:
        findings.append({"check": "disk", "severity": "crit",
                         "value_pct": round(disk_pct, 2),
                         "threshold_pct": DISK_CRIT_PCT})
    elif disk_pct >= DISK_WARN_PCT:
        findings.append({"check": "disk", "severity": "warn",
                         "value_pct": round(disk_pct, 2),
                         "threshold_pct": DISK_WARN_PCT})
    if mem_pct >= MEM_CRIT_PCT:
        findings.append({"check": "memory", "severity": "crit",
                         "value_pct": round(mem_pct, 2),
                         "threshold_pct": MEM_CRIT_PCT})
    load_threshold = LOAD15_PER_CORE_CRIT * cores
    if load15 >= load_threshold:
        findings.append({"check": "load15", "severity": "crit",
                         "value": load15, "threshold": load_threshold,
                         "cores": cores})
    return findings


def collect(
    path: str = "/",
    meminfo_path: str = "/proc/meminfo",
    loadavg_path: str = "/proc/loadavg",
    cores: int | None = None,
) -> dict:
    """Lê as três métricas e devolve status + achados (sem rede)."""
    stat = os.statvfs(path)
    disk_pct = disk_used_pct(stat.f_blocks, stat.f_bavail)
    mem_pct = parse_meminfo_pct(Path(meminfo_path).read_text())
    load15 = parse_loadavg_load15(Path(loadavg_path).read_text())
    n_cores = cores if cores is not None else (os.cpu_count() or 1)
    findings = evaluate(disk_pct, mem_pct, load15, n_cores)
    if any(f["severity"] == "crit" for f in findings):
        status = "crit"
    elif findings:
        status = "warn"
    else:
        status = "ok"
    return {
        "status": status,
        "metrics": {
            "disk_used_pct": round(disk_pct, 2),
            "memory_used_pct": round(mem_pct, 2),
            "load15": load15,
            "cores": n_cores,
        },
        "findings": findings,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--path", default="/",
                        help="filesystem a medir (padrão: /)")
    parser.add_argument("--meminfo", default="/proc/meminfo")
    parser.add_argument("--loadavg", default="/proc/loadavg")
    parser.add_argument("--cores", type=int, default=None,
                        help="núcleos para o limiar de load (padrão: detectado)")
    args = parser.parse_args(argv)
    try:
        result = collect(args.path, args.meminfo, args.loadavg, args.cores)
    except (OSError, ValueError) as exc:
        print(json.dumps({"status": "error", "error": str(exc)}))
        return 2
    print(json.dumps(result))
    return 0 if result["status"] == "ok" else 1


if __name__ == "__main__":
    sys.exit(main())
