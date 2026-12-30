"""Prova sintética ponta a ponta do export de pesquisa (#11).

Exercita as CLIs reais (subprocess) sobre a fixture versionada em
``examples/synthetic/`` — 100% sintética, sem rede e sem dado real:

1. ``generate_export.py`` gera o pacote a partir da spec + visões;
2. ``verify_export.py --json`` aprova o diretório e o ``.zip`` do
   mesmo pacote, com aviso D1 (``k_min`` candidato, nunca definitivo);
3. adulterar um CSV depois da geração bloqueia no verificador
   (``HASH_MISMATCH``, exit 1).

O ``k_min_applied`` da fixture é apenas o limiar declarado para esta
prova (``candidate_pending_D1``); nenhum valor é tratado como
definitivo — a decisão D1 segue pendente.
"""

import json
import shutil
import subprocess
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
EXAMPLE = HERE / "examples" / "synthetic"


def run_cli(script, *args):
    return subprocess.run(
        [sys.executable, str(HERE / script), *args],
        capture_output=True, text=True, timeout=60)


class SyntheticExportE2ETest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self.tmp.name)
        self.package = self.dir / "pacote-sintetico"
        gen = run_cli("generate_export.py", "--spec", str(EXAMPLE / "spec.json"),
                      "--output", str(self.package))
        self.assertEqual(gen.returncode, 0, gen.stderr)

    def tearDown(self):
        self.tmp.cleanup()

    def verify_json(self, target):
        proc = run_cli("verify_export.py", "--json", str(target))
        return proc, json.loads(proc.stdout)

    def test_cli_gera_e_verifica_diretorio_com_aviso_d1(self):
        proc, result = self.verify_json(self.package)
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        self.assertTrue(result["ok"], result)
        self.assertTrue(any("K_MIN_CANDIDATE_PENDING_D1" in w for w in result["warnings"]), result)
        manifest = json.loads((self.package / "manifest.json").read_text())
        self.assertEqual(manifest["transform"]["k_min_source"],
                         "candidate_pending_D1")
        self.assertEqual(
            sorted(p.name for p in (self.package / "data").glob("*.csv")),
            ["flow_place_day.csv", "origin.csv"])

    def test_cli_verifica_zip_do_mesmo_pacote(self):
        archive = self.dir / "pacote-sintetico.zip"
        with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as zf:
            for path in sorted(self.package.rglob("*")):
                if path.is_file():
                    zf.write(path, path.relative_to(self.package).as_posix())
        proc, result = self.verify_json(archive)
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        self.assertTrue(result["ok"], result)

    def test_csv_adulterado_bloqueia_no_verificador(self):
        tampered = self.dir / "pacote-adulterado"
        shutil.copytree(self.package, tampered)
        flow = tampered / "data" / "flow_place_day.csv"
        flow.write_text(flow.read_text().replace("42,42", "43,43"),
                        encoding="utf-8")
        proc, result = self.verify_json(tampered)
        self.assertEqual(proc.returncode, 1, proc.stdout + proc.stderr)
        self.assertFalse(result["ok"], result)
        self.assertTrue(any("HASH_MISMATCH" in e for e in result["errors"]), result)


if __name__ == "__main__":
    unittest.main()
