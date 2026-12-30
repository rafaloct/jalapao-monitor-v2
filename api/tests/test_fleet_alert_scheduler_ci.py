"""Ponte de CI para os testes de ``tooling/fleet_alert/test_scheduler.py`` (#14).

Como as demais pontes de tooling, carrega a suíte unittest via
importlib e expõe cada caso como teste pytest parametrizado no job
``ci/api`` existente — sem tocar em ``.github/workflows``.
"""

from __future__ import annotations

import importlib.util
import unittest
from pathlib import Path

import pytest

_REPO_ROOT = Path(__file__).resolve().parents[2]
_SUITE_PATH = _REPO_ROOT / "tooling" / "fleet_alert" / "test_scheduler.py"


def _load_cases() -> list[unittest.TestCase]:
    spec = importlib.util.spec_from_file_location(
        "tooling_fleet_alert_test_scheduler", _SUITE_PATH)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"não foi possível carregar {_SUITE_PATH}")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    suite = unittest.defaultTestLoader.loadTestsFromModule(module)
    cases: list[unittest.TestCase] = []

    def _flatten(node) -> None:
        if isinstance(node, unittest.TestSuite):
            for child in node:
                _flatten(child)
        else:
            cases.append(node)

    _flatten(suite)
    return cases


_CASES = _load_cases()


def test_fleet_alert_scheduler_suite_coletada() -> None:
    assert _SUITE_PATH.is_file(), f"suite ausente: {_SUITE_PATH}"
    assert len(_CASES) >= 6, "suíte do scheduler de fleet_alert encolheu"


@pytest.mark.parametrize(
    "case", _CASES, ids=[case.id().rsplit(".", 1)[-1] for case in _CASES])
def test_fleet_alert_scheduler_case(case: unittest.TestCase) -> None:
    result = unittest.TestResult()
    case.run(result)
    problems = [str(item[1]) for item in result.failures + result.errors]
    assert result.wasSuccessful(), "\n".join(problems)
