"""Ponte de CI para os testes de ``tooling/research_export/test_generate_export.py`` (#11).

Os testes vivem em ``tooling/research_export/test_generate_export.py`` (unittest, stdlib pura, fixtures
sintéticas) e rodam localmente com::

    python3 -m unittest discover -s tooling/research_export -v

Como as demais pontes de tooling, esta carrega a suíte unittest via
importlib e expõe cada caso como teste pytest parametrizado no job
``ci/api`` existente — sem duplicar testes e sem tocar em
``.github/workflows``. Se o arquivo de origem sumir ou a suíte ficar
vazia, a coleta falha em vez de o CI passar sem exercitar o código.
"""

from __future__ import annotations

import importlib.util
import unittest
from pathlib import Path

import pytest

_REPO_ROOT = Path(__file__).resolve().parents[2]
_SUITE_PATH = _REPO_ROOT / "tooling" / "research_export" / "test_generate_export.py"


def _load_cases() -> list[unittest.TestCase]:
    spec = importlib.util.spec_from_file_location(
        "tooling_research_export_test_generate_export", _SUITE_PATH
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


def test_research_export_generator_suite_coletada() -> None:
    """A ponte não pode virar um no-op silencioso no CI."""
    assert _SUITE_PATH.is_file(), f"suite ausente: {_SUITE_PATH}"
    assert len(_CASES) >= 10, "suíte de tooling/research_export/test_generate_export.py encolheu"


@pytest.mark.parametrize(
    "case", _CASES, ids=[case.id().rsplit(".", 1)[-1] for case in _CASES]
)
def test_research_export_generator_case(case: unittest.TestCase) -> None:
    result = unittest.TestResult()
    case.run(result)
    problems = [
        f"{test.id()}\n{traceback}"
        for test, traceback in (*result.failures, *result.errors)
    ]
    assert not problems, "\n\n".join(problems)
    assert result.testsRun == 1
