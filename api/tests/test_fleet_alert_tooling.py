"""Liga a suíte de tooling/fleet_alert ao job ci/api existente (#14).

O avaliador de fleet_alert (docs/contracts/device-heartbeat.md §6-§7) é
Python puro fora de api/; sem tocar .github/workflows, este wrapper carrega
a suíte unittest de tooling/fleet_alert e a executa dentro do pytest que o
job ci/api já roda. Comando direto equivalente:

    python3 -m unittest discover -s tooling/fleet_alert -v
"""

import importlib.util
import unittest
from pathlib import Path

SUITE_PATH = (
    Path(__file__).resolve().parents[2]
    / "tooling" / "fleet_alert" / "test_evaluator.py"
)


def test_fleet_alert_tooling_suite():
    spec = importlib.util.spec_from_file_location(
        "fleet_alert_test_evaluator", SUITE_PATH
    )
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    suite = unittest.defaultTestLoader.loadTestsFromModule(module)
    assert suite.countTestCases() >= 29, "suite de fleet_alert encolheu"
    result = unittest.TextTestRunner(verbosity=0).run(suite)
    assert result.wasSuccessful(), (
        f"falhas={len(result.failures)} erros={len(result.errors)}"
    )
