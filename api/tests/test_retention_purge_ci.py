"""Ponte de CI para os testes de ``tooling/retention_purge`` (#13).

Os testes da purga/anonimização de retenção LGPD vivem em
``tooling/retention_purge/test_retention_purge.py`` (unittest, stdlib
pura, registros 100% sintéticos) e rodam localmente com::

    python3 -m unittest discover -s tooling/retention_purge -v

Nenhum job existente os coletava e ``.github/workflows`` não é
editável pelo conector usado nas frentes agênticas (403). O job
``ci/api`` já roda ``python -m pytest -q`` em ``api/``
(``testpaths = ["tests"]``), então esta ponte carrega a suite
unittest original via importlib e expõe cada caso como um teste
pytest parametrizado — mesmo padrão de ``test_research_export_ci.py``,
sem duplicar os testes e sem tocar no workflow.

Se o arquivo de origem sumir ou a suite ficar vazia, a coleta falha
(alto e claro), em vez de o CI passar sem exercitar a purga.
"""

from __future__ import annotations

import importlib.util
import unittest
from pathlib import Path

import pytest

_REPO_ROOT = Path(__file__).resolve().parents[2]
_SUITE_PATH = (_REPO_ROOT / "tooling" / "retention_purge"
               / "test_retention_purge.py")


def _load_cases() -> list[unittest.TestCase]:
    spec = importlib.util.spec_from_file_location(
        "tooling_retention_purge_test_retention_purge", _SUITE_PATH)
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


def test_retention_purge_suite_coletada() -> None:
    """A ponte não pode virar um no-op silencioso no CI."""
    assert _SUITE_PATH.is_file(), f"suite ausente: {_SUITE_PATH}"
    assert _CASES, "nenhum caso coletado de tooling/retention_purge"


@pytest.mark.parametrize(
    "case", _CASES, ids=[case.id().rsplit(".", 1)[-1] for case in _CASES])
def test_retention_purge(case: unittest.TestCase) -> None:
    result = unittest.TestResult()
    case.run(result)
    problems = [
        f"{test.id()}\n{traceback}"
        for test, traceback in (*result.failures, *result.errors)
    ]
    assert not problems, "\n\n".join(problems)
    assert result.testsRun == 1
