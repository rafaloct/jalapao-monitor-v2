"""Ponte de CI para a suite de ``ops/pay-api`` (fail-closed de secrets).

Nenhum job do CI coletava ``ops/pay-api/tests``: o ``ci/api`` roda
``python -m pytest -q`` em ``api/`` (``testpaths = ["tests"]``) e
``.github/workflows`` não é editável pelo conector usado nas frentes
agênticas (403). Esta ponte roda a suite original em subprocesso, no
diretório dela (imports ``app.*`` próprios, sem colidir com os da
``api/``), com ambiente limpo de ``PAYAPI_*`` para nenhum secret/flag
do runner mascarar o default fail-closed.

Anti-no-op: se a suite sumir, ficar vazia, encolher abaixo do baseline
ou perder os testes fail-closed, esta ponte falha alto e claro em vez
de o CI passar sem exercitar o pay-api. Baseline 44 = 34 testes
pré-existentes + 10 de ``test_fail_closed_secrets.py`` (2026-12-19);
ao adicionar/remover teste lá, atualizar o baseline conscientemente.
Deps extras da suite (cryptography, pynacl) estão no extra ``dev``
do ``api/pyproject.toml``.
"""

from __future__ import annotations

import os
import re
import subprocess
import sys
from pathlib import Path

_REPO_ROOT = Path(__file__).resolve().parents[2]
_PAY_API_DIR = _REPO_ROOT / "ops" / "pay-api"
_BASELINE_PASSED = 44
_TESTES_OBRIGATORIOS = (
    "test_device_key_vazia_503_sem_flag",
    "test_webhook_secret_vazia_503_sem_flag",
    "test_flags_de_transicao_default_false",
    "test_health_200_mesmo_sem_secrets",
)


def test_pay_api_suite_roda_no_ci() -> None:
    assert (_PAY_API_DIR / "tests" / "test_fail_closed_secrets.py").is_file(), (
        f"suite do pay-api ausente: {_PAY_API_DIR}"
    )
    # Sem PAYAPI_* (secret/flag do runner mascararia o default) e sem
    # proxy (suite sintética, sem rede; NO_PROXY malformado quebra o httpx).
    env = {
        k: v
        for k, v in os.environ.items()
        if not k.startswith("PAYAPI_") and "proxy" not in k.lower()
    }
    env["PYTHONDONTWRITEBYTECODE"] = "1"
    env["PYTEST_ADDOPTS"] = ""
    proc = subprocess.run(
        [sys.executable, "-m", "pytest", "-v", "-p", "no:cacheprovider"],
        cwd=_PAY_API_DIR,
        env=env,
        capture_output=True,
        text=True,
        timeout=300,
    )
    saida = proc.stdout + proc.stderr
    assert proc.returncode == 0, f"pytest ops/pay-api falhou:\n{saida[-8000:]}"
    for nome in _TESTES_OBRIGATORIOS:
        assert nome in saida, f"teste obrigatório não coletado: {nome}\n{saida[-4000:]}"
    m = re.search(r"(\d+) passed", saida)
    assert m, f"resumo do pytest sem contagem de passed:\n{saida[-4000:]}"
    assert int(m.group(1)) >= _BASELINE_PASSED, (
        f"suite do pay-api encolheu: {m.group(1)} passed < baseline "
        f"{_BASELINE_PASSED}\n{saida[-4000:]}"
    )
