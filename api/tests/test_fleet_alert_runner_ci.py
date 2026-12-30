"""Ponte de CI para persistência/runner de ``tooling/fleet_alert`` (#14).

Os testes vivem em ``tooling/fleet_alert/test_runner.py`` (unittest,
stdlib pura, fixtures sintéticas em diretório temporário) e rodam
localmente com::

    python3 -m unittest discover -s tooling/fleet_alert -v

Como ``test_fleet_alert_tooling.py`` (avaliador) e
``test_research_export_ci.py``, esta ponte carrega a suíte unittest via
importlib e expõe cada caso como teste pytest parametrizado no job
``ci/api`` existente — sem duplicar testes e sem tocar em
``.github/workflows``. Se o arquivo de origem sumir ou a suíte ficar
vazia, a coleta falha em vez de o CI passar sem exercitar o runner.
"""

from __future__ import annotations

import importlib.util
import unittest
from pathlib import Path

import pytest

_REPO_ROOT = Path(__file__).resolve().parents[2]
_SUITE_PATH = _REPO_ROOT / "tooling" / "fleet_alert" / "test_runner.py"


def _load_cases() -> list[unittest.TestCase]:
    spec = importlib.util.spec_from_file_location(
        "tooling_fleet_alert_test_runner", _SUITE_PATH
    )
    if spec is None or spec.loader is None:
        raise RuntimeError(f"não foi possível carregar {_SUITE_PATH}")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    suite = unittest.defaultTestLoader.loadTestsFromModule(module)

    cases: list[unittest.TestCase] = []

    def _flatten(node: unittest.TestSuite | unittest.TestCase) -> None:
        if isinstance(node, unittest.TestSuite):
            for child in node:
                _flatten(child)
        else:
            cases.append(node)

    _flatten(suite)
    return cases


_CASES = _load_cases()


def test_fleet_alert_runner_suite_coletada() -> None:
    """A ponte não pode virar um no-op silencioso no CI."""
    assert len(_CASES) >= 11, "suíte do runner de fleet_alert encolheu"


@pytest.mark.parametrize(
    "case", _CASES, ids=[case.id().rsplit(".", 1)[-1] for case in _CASES]
)
def test_fleet_alert_runner_case(case: unittest.TestCase) -> None:
    result = unittest.TestResult()
    case.run(result)
    failures = [str(item[1]) for item in result.failures + result.errors]
    assert result.wasSuccessful(), "\n".join(failures)
