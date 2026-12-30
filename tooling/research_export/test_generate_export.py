"""Testes do gerador determinístico de export de pesquisa (#11).

Fixtures 100% sintéticas em diretório temporário; o pacote gerado é
conferido pelo verificador irmão. Rodar::

    python3 -m unittest discover -s tooling/research_export -v
"""

import hashlib
import json
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from generate_export import GenerateError, generate, main  # noqa: E402
from verify_export import verify_package  # noqa: E402

FLOW_CSV = (
    "place_id,civil_date,pax_total,cell_count\n"
    "plc_synth02,2026-11-01,17,17\n"
    "plc_synth01,2026-11-01,42,42\n"
)
ORIGIN_ROWS = [
    {"place_id": "plc_synth02", "period": "2026-11", "origin_uf": "GO",
     "cell_count": 12},
    {"cell_count": 30, "origin_uf": "TO", "period": "2026-11",
     "place_id": "plc_synth01"},
]


def spec():
    return {
        "export_id": "exp_synth01",
        "spec_version": "1.0.0",
        "generated_at": "2026-11-21T14:30:00Z",
        "request": {
            "request_id": "exr_synth01",
            "requested_by_role": "pesquisador",
            "civil_dates": {"from": "2026-11-01", "to": "2026-11-15"},
            "place_ids": ["plc_synth01", "plc_synth02"],
            "views": ["research.flow_place_day", "research.origin"],
            "grain": "aggregate",
            "purpose": "Estudo sintético de fluxo — fixture de teste",
            "quality_window": "strict",
        },
        "scope": {
            "period": {"from": "2026-11-01T03:00:00Z",
                       "to": "2026-11-16T03:00:00Z"},
            "civil_tz": "America/Sao_Paulo",
            "place_ids": ["plc_synth01", "plc_synth02"],
            "input_mode": "legacy",
            "record_counts": {"legacy_records": 410},
        },
        "transform": {
            "dict_version": "1.0.0",
            "k_min_applied": 5,
            "k_min_source": "candidate_pending_D1",
            "techniques": ["agregar", "generalizar"],
            "pseudonym_salt_fingerprint": None,
            "pii_detector": "pii-det-1.0",
        },
        "lineage": {
            "source": "legacy_collections",
            "first_event_id": None,
            "last_event_id": None,
            "record_window": {
                "collections": ["visits", "place_visits"],
                "min_created": "2026-11-01T03:02:11Z",
                "max_created": "2026-11-15T23:58:40Z",
            },
            "event_count": 0,
            "record_count": 410,
            "schema_versions": ["1.0.0"],
            "quality": {
                "report_refs": [{
                    "report_id": "dqr_synth77",
                    "scope": "territory_period",
                    "spec_version": "1.0.0",
                    "overall": "healthy",
                }],
            },
        },
        "inputs": [
            {"view": "research.flow_place_day", "view_version": "1.0.0",
             "path": "flow.csv"},
            {"view": "research.origin", "view_version": "1.0.0",
             "path": "origin.json"},
        ],
    }


class GenerateExportTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self.tmp.name)
        (self.dir / "flow.csv").write_text(FLOW_CSV, encoding="utf-8")
        (self.dir / "origin.json").write_text(
            json.dumps(ORIGIN_ROWS), encoding="utf-8")

    def tearDown(self):
        self.tmp.cleanup()

    def build(self, mutate=None, name="pacote"):
        data = spec()
        if mutate:
            mutate(data)
        return generate(data, self.dir, self.dir / name)

    def tree_hashes(self, root):
        return {
            path.relative_to(root).as_posix():
                hashlib.sha256(path.read_bytes()).hexdigest()
            for path in sorted(root.rglob("*")) if path.is_file()
        }

    def test_gera_pacote_valido_csv_e_json(self):
        manifest = self.build()
        package = self.dir / "pacote"
        result = verify_package(package)
        self.assertTrue(result.ok, result.to_dict())
        self.assertEqual(manifest["lineage"]["quality"]["gate_result"], "pass")
        self.assertEqual(
            manifest["lineage"]["view_versions"],
            {"research.flow_place_day": "1.0.0", "research.origin": "1.0.0"})
        # Linhas ordenadas (plc_synth01 antes de plc_synth02) nos dois.
        flow = (package / "data/flow_place_day.csv").read_text()
        self.assertLess(flow.index("plc_synth01"), flow.index("plc_synth02"))
        origin = (package / "data/origin.csv").read_text()
        self.assertTrue(origin.startswith("cell_count,origin_uf,period,place_id\n"))
        self.assertIn("dataset_hash", (package / "README.txt").read_text())

    def test_deterministico_bytes_identicos(self):
        first = self.build(name="pacote-a")
        second = self.build(name="pacote-b")
        self.assertEqual(first, second)
        self.assertEqual(self.tree_hashes(self.dir / "pacote-a"),
                         self.tree_hashes(self.dir / "pacote-b"))

    def test_recusa_coluna_pii(self):
        (self.dir / "flow.csv").write_text(
            "place_id,guest_name,cell_count\nplc_synth01,Sintético,42\n",
            encoding="utf-8")
        with self.assertRaises(GenerateError) as ctx:
            self.build()
        self.assertEqual(ctx.exception.code, "PII_FIELD_REQUESTED")
        self.assertFalse((self.dir / "pacote").exists())

    def test_recusa_pii_em_celula_sem_ecoar(self):
        (self.dir / "flow.csv").write_text(
            "place_id,civil_date,origin_label,cell_count\n"
            "plc_synth01,2026-11-01,pessoa@sintetico.invalid,42\n",
            encoding="utf-8")
        with self.assertRaises(GenerateError) as ctx:
            self.build()
        self.assertEqual(ctx.exception.code, "PII_IN_CELL")
        self.assertNotIn("pessoa@sintetico", str(ctx.exception))

    def test_recusa_k_min_ausente(self):
        def mutate(data):
            del data["transform"]["k_min_applied"]
        with self.assertRaises(GenerateError) as ctx:
            self.build(mutate)
        self.assertEqual(ctx.exception.code, "K_MIN_MISSING")

    def test_recusa_celula_abaixo_do_k_min(self):
        (self.dir / "origin.json").write_text(json.dumps(
            [{"place_id": "plc_synth01", "period": "2026-11",
              "origin_uf": "TO", "cell_count": 3}]), encoding="utf-8")
        with self.assertRaises(GenerateError) as ctx:
            self.build()
        self.assertEqual(ctx.exception.code, "K_MIN_CELL_BELOW_DECLARED")

    def test_recusa_quality_failing_e_sem_relatorio(self):
        def failing(data):
            data["lineage"]["quality"]["report_refs"][0]["overall"] = "failing"
        with self.assertRaises(GenerateError) as ctx:
            self.build(failing)
        self.assertEqual(ctx.exception.code, "QUALITY_FAILING")

        def missing(data):
            data["lineage"]["quality"] = {"report_refs": []}
        with self.assertRaises(GenerateError) as ctx:
            self.build(missing, name="pacote-2")
        self.assertEqual(ctx.exception.code, "QUALITY_REPORT_MISSING")
        self.assertFalse((self.dir / "pacote").exists())
        self.assertFalse((self.dir / "pacote-2").exists())

    def test_attention_emite_com_gate_de_aviso(self):
        def mutate(data):
            data["lineage"]["quality"]["report_refs"][0]["overall"] = "attention"
        manifest = self.build(mutate)
        self.assertEqual(manifest["lineage"]["quality"]["gate_result"],
                         "pass_with_warnings")
        self.assertTrue(verify_package(self.dir / "pacote").ok)

    def test_saida_existente_e_visao_vazia_recusam(self):
        self.build()
        with self.assertRaises(GenerateError) as ctx:
            self.build()
        self.assertEqual(ctx.exception.code, "OUTPUT_EXISTS")

        (self.dir / "flow.csv").write_text(
            "place_id,civil_date,pax_total,cell_count\n", encoding="utf-8")
        with self.assertRaises(GenerateError) as ctx:
            self.build(name="pacote-vazio")
        self.assertEqual(ctx.exception.code, "EMPTY_WINDOW")

    def test_cli(self):
        spec_path = self.dir / "spec.json"
        spec_path.write_text(json.dumps(spec()), encoding="utf-8")
        code = main(["--spec", str(spec_path),
                     "--output", str(self.dir / "pacote-cli")])
        self.assertEqual(code, 0)
        self.assertTrue(verify_package(self.dir / "pacote-cli").ok)


if __name__ == "__main__":
    unittest.main()
