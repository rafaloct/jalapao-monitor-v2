"""Ponte de CI para os testes de ``tooling/activation_keys`` (ACT-1).

Mesmo padrão de ``test_retention_purge_ci.py``: carrega a suite unittest
original via importlib e expõe cada caso como teste pytest no job
``ci/api``, sem tocar em ``.github/workflows``. Suite vazia/ausente
falha a coleta em vez de passar sem exercitar a chave de ativação.
"""

from __future__ import annotations

import importlib.util
import sys
import unittest
from pathlib import Path

import pytest

_REPO_ROOT = Path(__file__).resolve().parents[2]
_TOOLING_DIR = _REPO_ROOT / "tooling" / "activation_keys"
_SUITE_PATH = _TOOLING_DIR / "test_activation_keys.py"


def _load_cases() -> list[unittest.TestCase]:
    if str(_TOOLING_DIR) not in sys.path:
        sys.path.insert(0, str(_TOOLING_DIR))
    spec = importlib.util.spec_from_file_location(
        "tooling_activation_keys_test", _SUITE_PATH)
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


def test_activation_keys_suite_coletada() -> None:
    """A ponte não pode virar um no-op silencioso no CI."""
    assert _SUITE_PATH.is_file(), f"suite ausente: {_SUITE_PATH}"
    assert _CASES, "nenhum caso coletado de tooling/activation_keys"


@pytest.mark.parametrize(
    "case", _CASES, ids=[case.id().rsplit(".", 1)[-1] for case in _CASES])
def test_activation_keys(case: unittest.TestCase) -> None:
    result = unittest.TestResult()
    case.run(result)
    problems = [
        f"{test.id()}\n{traceback}"
        for test, traceback in (*result.failures, *result.errors)
    ]
    assert not problems, "\n\n".join(problems)
    assert result.testsRun == 1
