"""Testes do verificador de export de pesquisa (epic #11).

Fixtures 100% sintéticas, geradas em diretório temporário a partir do
exemplo do §15 de docs/contracts/research-export.md — nenhum dado real,
nenhuma rede. Rodar:

    python3 -m unittest discover -s tooling/research_export -v
"""

import hashlib
import json
import subprocess
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from verify_export import verify_package  # noqa: E402

FLOW_CSV = (
    "place_id,civil_date,pax_total,wait_median_min\n"
    "plc_synth01,2026-11-01,42,12.5\n"
    "plc_synth02,2026-11-01,17,8.0\n"
)
ORIGIN_CSV = (
    "place_id,period,origin_uf,cell_count\n"
    "plc_synth01,2026-11,TO,30\n"
    "plc_synth02,2026-11,GO,12\n"
)


def sha256_hex(content: bytes) -> str:
    return hashlib.sha256(content).hexdigest()


def build_package(root: Path, files=None, mutate=None) -> Path:
    """Monta pacote sintético válido; `mutate(manifest, files)` adultera."""
    contents = {
        "data/flow_place_day.csv": FLOW_CSV,
        "data/origin.csv": ORIGIN_CSV,
    }
    if files is not None:
        contents = files
    encoded = {path: text.encode("utf-8") for path, text in contents.items()}
    views = {
        "data/flow_place_day.csv": "research.flow_place_day",
        "data/origin.csv": "research.origin",
    }
    manifest = {
        "export_id": "exp_synth01",
        "spec_version": "1.0.0",
        "generated_at": "2026-11-21T14:30:00Z",
        "request": {
            "request_id": "exr_synth01",
            "requested_by_role": "pesquisador",
            "civil_dates": {"from": "2026-11-01", "to": "2026-11-15"},
            "place_ids": ["plc_synth01", "plc_synth02"],
            "views": sorted(views[p] for p in encoded),
            "grain": "aggregate",
            "purpose": "Estudo sintético de fluxo — fixture de teste",
            "quality_window": "strict",
        },
        "scope": {
            "period": {"from": "2026-11-01T03:00:00Z", "to": "2026-11-16T03:00:00Z"},
            "civil_tz": "America/Sao_Paulo",
            "place_ids": ["plc_synth01", "plc_synth02"],
            "input_mode": "mixed",
            "record_counts": {"canonical_events": 1832, "legacy_records": 410},
        },
        "transform": {
            "dict_version": "1.0.0",
            "k_min_applied": 5,
            "k_min_source": "candidate_pending_D1",
            "techniques": ["manter", "agregar", "generalizar"],
            "pseudonym_salt_fingerprint": None,
            "pii_detector": "pii-det-1.0",
        },
        "lineage": {
            "source": "mixed",
            "first_event_id": "evt_synth900",
            "last_event_id": "evt_synth2731",
            "record_window": {
                "collections": ["visits", "place_visits"],
                "min_created": "2026-11-01T03:02:11Z",
                "max_created": "2026-11-15T23:58:40Z",
            },
            "event_count": 1832,
            "record_count": 410,
            "schema_versions": ["1.0.0"],
            "view_versions": {views[p]: "1.0.0" for p in encoded},
            "quality": {
                "report_refs": [
                    {
                        "report_id": "dqr_synth77",
                        "scope": "territory_period",
                        "spec_version": "1.0.0",
                        "overall": "healthy",
                        "summary": {
                            "pass": 15, "warn": 0, "fail": 0,
                            "insufficient_data": 0, "not_computable": 0,
                            "overall": "healthy",
                        },
                    }
                ],
                "gate_result": "pass",
            },
            "generator": {"name": "export-worker", "version": "0.1"},
            "dict_version": "1.0.0",
        },
        "files": [
            {
                "path": path,
                "view": views[path],
                "view_version": "1.0.0",
                "rows": contents[path].count("\n") - 1,
                "bytes": len(encoded[path]),
                "sha256": sha256_hex(encoded[path]),
            }
            for path in sorted(encoded)
        ],
        "dataset_hash": sha256_hex(
            "".join(
                f"{sha256_hex(encoded[p])}  {p}\n" for p in sorted(encoded)
            ).encode("utf-8")
        ),
        "restrictions": [
            "research_only", "no_reidentification", "no_external_linkage",
        ],
    }
    if mutate is not None:
        mutate(manifest, contents)
        encoded = {path: text.encode("utf-8") for path, text in contents.items()}
    root.mkdir(parents=True, exist_ok=True)
    (root / "data").mkdir(exist_ok=True)
    (root / "README.txt").write_text(
        "Pacote sintético. Verifique com verify_export.py.\n", encoding="utf-8"
    )
    for path, content in encoded.items():
        target = root / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(content)
    (root / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    return root


def refresh_hashes(manifest, contents):
    """Recalcula files[]/dataset_hash após trocar conteúdo de um CSV."""
    for entry in manifest["files"]:
        content = contents[entry["path"]].encode("utf-8")
        entry["bytes"] = len(content)
        entry["rows"] = contents[entry["path"]].count("\n") - 1
        entry["sha256"] = sha256_hex(content)
    manifest["dataset_hash"] = sha256_hex(
        "".join(
            f"{e['sha256']}  {e['path']}\n"
            for e in sorted(manifest["files"], key=lambda e: e["path"])
        ).encode("utf-8")
    )


class VerifyExportTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name) / "export_exp_synth01"

    def tearDown(self):
        self.tmp.cleanup()

    def build(self, files=None, mutate=None):
        return build_package(self.root, files=files, mutate=mutate)

    def assert_blocked(self, result, code):
        self.assertFalse(result.ok, result.to_dict())
        self.assertTrue(
            any(code in error for error in result.errors),
            f"{code} não encontrado em {result.errors}",
        )

    # --- pacote válido e k_min declarado sem limiar inventado ---
    def test_pacote_valido_passa_com_aviso_d1(self):
        result = verify_package(self.build())
        self.assertTrue(result.ok, result.to_dict())
        self.assertTrue(any("K_MIN_CANDIDATE_PENDING_D1" in w for w in result.warnings))

    def test_k_min_declarado_abaixo_do_candidato_nao_e_bloqueado(self):
        # Candidato k_min>=5 é lacuna D1: declarado 3 não pode ser
        # reprovado por limiar que o verificador inventou.
        def mutate(manifest, _contents):
            manifest["transform"]["k_min_applied"] = 3
            manifest["transform"]["k_min_source"] = "approved"

        result = verify_package(self.build(mutate=mutate))
        self.assertTrue(result.ok, result.to_dict())
        self.assertFalse(any("K_MIN" in w for w in result.warnings))

    def test_k_min_ausente_bloqueia(self):
        def mutate(manifest, _contents):
            del manifest["transform"]["k_min_applied"]

        self.assert_blocked(verify_package(self.build(mutate=mutate)), "K_MIN_MISSING")

    def test_k_min_invalido_bloqueia(self):
        for value in (None, 0, -1, "5", True, 2.5):
            with self.subTest(value=value):
                root = Path(self.tmp.name) / f"pkg_{value!r}"

                def mutate(manifest, _contents, value=value):
                    manifest["transform"]["k_min_applied"] = value

                result = verify_package(build_package(root, mutate=mutate))
                self.assert_blocked(result, "K_MIN")

    def test_k_min_source_ausente_ou_invalida_bloqueia(self):
        def mutate(manifest, _contents):
            manifest["transform"]["k_min_source"] = "assumido"

        self.assert_blocked(verify_package(self.build(mutate=mutate)), "K_MIN_INVALID")

    def test_celula_abaixo_do_k_min_declarado_bloqueia(self):
        def mutate(manifest, contents):
            contents["data/origin.csv"] = ORIGIN_CSV.replace("GO,12", "GO,4")
            refresh_hashes(manifest, contents)

        self.assert_blocked(
            verify_package(self.build(mutate=mutate)), "K_MIN_CELL_BELOW_DECLARED"
        )

    # --- manifesto presente / layout ---
    def test_manifesto_ausente_bloqueia(self):
        package = self.build()
        (package / "manifest.json").unlink()
        self.assert_blocked(verify_package(package), "MANIFEST_MISSING")

    def test_manifesto_json_invalido_bloqueia(self):
        package = self.build()
        (package / "manifest.json").write_text("{quebrado", encoding="utf-8")
        self.assert_blocked(verify_package(package), "MANIFEST_INVALID_JSON")

    def test_readme_ausente_e_arquivo_nao_listado_bloqueiam(self):
        package = self.build()
        (package / "README.txt").unlink()
        (package / "data" / "extra.csv").write_text("a\n1\n", encoding="utf-8")
        result = verify_package(package)
        self.assert_blocked(result, "README_MISSING")
        self.assert_blocked(result, "FILE_UNLISTED")

    def test_pacote_zip_valido_e_entrada_insegura(self):
        package = self.build()
        archive_path = Path(self.tmp.name) / "export.zip"
        with zipfile.ZipFile(archive_path, "w") as archive:
            for item in sorted(package.rglob("*")):
                if item.is_file():
                    archive.write(item, item.relative_to(package).as_posix())
        self.assertTrue(verify_package(archive_path).ok)
        with zipfile.ZipFile(archive_path, "a") as archive:
            archive.writestr("../fora.csv", "a\n1\n")
        self.assert_blocked(verify_package(archive_path), "UNEXPECTED_FILE")

    # --- hashes ---
    def test_csv_adulterado_quebra_hash(self):
        package = self.build()
        target = package / "data" / "origin.csv"
        target.write_text(ORIGIN_CSV.replace("TO,30", "TO,31"), encoding="utf-8")
        result = verify_package(package)
        self.assert_blocked(result, "HASH_MISMATCH")
        self.assert_blocked(result, "DATASET_HASH_MISMATCH")

    def test_dataset_hash_adulterado_bloqueia(self):
        def mutate(manifest, _contents):
            manifest["dataset_hash"] = "0" * 64

        self.assert_blocked(
            verify_package(self.build(mutate=mutate)), "DATASET_HASH_MISMATCH"
        )

    def test_rows_e_bytes_divergentes_bloqueiam(self):
        def mutate(manifest, _contents):
            manifest["files"][0]["rows"] = 99
            manifest["files"][0]["bytes"] = 1

        result = verify_package(self.build(mutate=mutate))
        self.assert_blocked(result, "ROWS_MISMATCH")
        self.assert_blocked(result, "BYTES_MISMATCH")

    def test_arquivo_listado_ausente_bloqueia(self):
        package = self.build()
        (package / "data" / "origin.csv").unlink()
        self.assert_blocked(verify_package(package), "FILE_MISSING")

    # --- versões ---
    def test_versoes_invalidas_bloqueiam(self):
        cases = [
            ("spec_version", lambda m: m.update(spec_version="1.0")),
            ("dict_version", lambda m: m["transform"].update(dict_version="v1")),
            ("view_version", lambda m: m["files"][0].update(view_version="1")),
            ("schema_versions", lambda m: m["lineage"].update(schema_versions=["x"])),
            (
                "quality spec_version",
                lambda m: m["lineage"]["quality"]["report_refs"][0].update(
                    spec_version="1.0.0.0"
                ),
            ),
        ]
        for name, change in cases:
            with self.subTest(name=name):
                root = Path(self.tmp.name) / ("pkg_" + name.replace(" ", "_"))
                result = verify_package(
                    build_package(root, mutate=lambda m, _c, ch=change: ch(m))
                )
                self.assert_blocked(result, "VERSION_INVALID")

    def test_dict_version_divergente_entre_transform_e_lineage(self):
        def mutate(manifest, _contents):
            manifest["lineage"]["dict_version"] = "2.0.0"

        self.assert_blocked(verify_package(self.build(mutate=mutate)), "VERSION_MISMATCH")

    def test_view_versions_do_lineage_nao_espelha_files(self):
        def mutate(manifest, _contents):
            manifest["lineage"]["view_versions"]["research.origin"] = "9.9.9"

        self.assert_blocked(verify_package(self.build(mutate=mutate)), "VERSION_MISMATCH")

    # --- ausência de campos suprimir / PII ---
    def test_colunas_suprimir_e_pii_bloqueiam(self):
        for column in (
            "guest_name", "contact_phone", "owner_name", "group_name",
            "notes", "actor_id", "device_id", "tablet_id", "email",
            "receipt_number", "token", "visit_notes",
        ):
            with self.subTest(column=column):
                root = Path(self.tmp.name) / f"pkg_{column}"
                files = {
                    "data/flow_place_day.csv": FLOW_CSV,
                    "data/origin.csv": ORIGIN_CSV.replace(
                        "origin_uf,cell_count", f"origin_uf,cell_count,{column}"
                    ).replace("TO,30", "TO,30,sintetico").replace(
                        "GO,12", "GO,12,sintetico"
                    ),
                }

                def mutate(manifest, contents):
                    refresh_hashes(manifest, contents)

                result = verify_package(
                    build_package(root, files=files, mutate=mutate)
                )
                self.assert_blocked(result, "FORBIDDEN_FIELD")

    def test_padrao_pii_na_celula_bloqueia_sem_ecoar_valor(self):
        secret = "pessoa.sintetica@example.invalid"
        files = {
            "data/flow_place_day.csv": FLOW_CSV.replace("plc_synth01", secret),
            "data/origin.csv": ORIGIN_CSV,
        }

        def mutate(manifest, contents):
            refresh_hashes(manifest, contents)

        result = verify_package(self.build(files=files, mutate=mutate))
        self.assert_blocked(result, "PII_PATTERN")
        self.assertNotIn(secret, json.dumps(result.to_dict()))

    def test_pseudonimo_em_aggregate_bloqueia_mas_linked_passa(self):
        files = {
            "data/flow_place_day.csv": FLOW_CSV.replace(
                "place_id,civil_date", "place_id,group_ref,civil_date"
            ).replace("plc_synth01,2026", "plc_synth01,grp_synth1,2026").replace(
                "plc_synth02,2026", "plc_synth02,grp_synth2,2026"
            ),
            "data/origin.csv": ORIGIN_CSV,
        }

        def refresh(manifest, contents):
            refresh_hashes(manifest, contents)

        aggregate = verify_package(
            build_package(Path(self.tmp.name) / "agg", files=files, mutate=refresh)
        )
        self.assert_blocked(aggregate, "FORBIDDEN_FIELD")

        def linked(manifest, contents):
            manifest["request"]["grain"] = "linked"
            manifest["transform"]["techniques"].append("pseudonimizar")
            manifest["transform"]["pseudonym_salt_fingerprint"] = "a" * 64
            refresh_hashes(manifest, contents)

        result = verify_package(
            build_package(Path(self.tmp.name) / "linked", files=files, mutate=linked)
        )
        self.assertTrue(result.ok, result.to_dict())

    def test_linked_sem_purpose_e_sal_no_pacote_bloqueiam(self):
        def mutate(manifest, _contents):
            manifest["request"]["grain"] = "linked"
            manifest["request"]["purpose"] = ""
            manifest["transform"]["pseudonym_salt_fingerprint"] = "a" * 64
            manifest["transform"]["salt"] = "nunca-no-pacote"

        result = verify_package(self.build(mutate=mutate))
        self.assert_blocked(result, "GRAIN_NEEDS_PURPOSE")
        self.assert_blocked(result, "SALT_IN_PACKAGE")

    def test_pedido_citando_campo_pii_bloqueia(self):
        def mutate(manifest, _contents):
            manifest["request"]["fields"] = ["guest_name"]

        self.assert_blocked(
            verify_package(self.build(mutate=mutate)), "PII_FIELD_REQUESTED"
        )

    # --- qualidade: summary/overall failing/insufficient bloqueia ---
    def test_overall_failing_bloqueia(self):
        def mutate(manifest, _contents):
            ref = manifest["lineage"]["quality"]["report_refs"][0]
            ref["overall"] = "failing"
            ref["summary"].update(fail=1, overall="failing")
            manifest["lineage"]["quality"]["gate_result"] = "pass"

        self.assert_blocked(verify_package(self.build(mutate=mutate)), "QUALITY_FAILING")

    def test_overall_insufficient_bloqueia(self):
        def mutate(manifest, _contents):
            ref = manifest["lineage"]["quality"]["report_refs"][0]
            ref["overall"] = "insufficient"
            ref["summary"].update(overall="insufficient")

        self.assert_blocked(
            verify_package(self.build(mutate=mutate)), "INSUFFICIENT_DATA"
        )

    def test_summary_failing_no_lineage_bloqueia_mesmo_com_ref_healthy(self):
        def mutate(manifest, _contents):
            manifest["lineage"]["quality"]["summary"] = {
                "pass": 10, "warn": 0, "fail": 2,
                "insufficient_data": 0, "not_computable": 0,
                "overall": "failing",
            }

        self.assert_blocked(verify_package(self.build(mutate=mutate)), "QUALITY_FAILING")

    def test_summary_insufficient_no_topo_bloqueia(self):
        def mutate(manifest, _contents):
            manifest["summary"] = {"overall": "insufficient"}

        self.assert_blocked(
            verify_package(self.build(mutate=mutate)), "INSUFFICIENT_DATA"
        )

    def test_attention_emite_com_aviso_e_gate_coerente(self):
        def mutate(manifest, _contents):
            ref = manifest["lineage"]["quality"]["report_refs"][0]
            ref["overall"] = "attention"
            ref["summary"].update(warn=1, overall="attention")
            manifest["lineage"]["quality"]["gate_result"] = "pass_with_warnings"

        result = verify_package(self.build(mutate=mutate))
        self.assertTrue(result.ok, result.to_dict())
        self.assertTrue(any("QUALITY_ATTENTION" in w for w in result.warnings))

    def test_sem_relatorio_de_qualidade_bloqueia(self):
        def mutate(manifest, _contents):
            manifest["lineage"]["quality"]["report_refs"] = []

        self.assert_blocked(
            verify_package(self.build(mutate=mutate)), "QUALITY_REPORT_MISSING"
        )

    # --- escopo, papel, restrições, janela ---
    def test_papel_sem_export_bloqueia(self):
        def mutate(manifest, _contents):
            manifest["request"]["requested_by_role"] = "gerente"

        self.assert_blocked(verify_package(self.build(mutate=mutate)), "ROLE_NO_EXPORT")

    def test_restricoes_ausentes_bloqueiam(self):
        def mutate(manifest, _contents):
            manifest["restrictions"] = ["research_only"]

        self.assert_blocked(
            verify_package(self.build(mutate=mutate)), "RESTRICTIONS_MISSING"
        )

    def test_periodo_civil_divergente_bloqueia(self):
        def mutate(manifest, _contents):
            manifest["scope"]["period"]["to"] = "2026-11-15T03:00:00Z"

        self.assert_blocked(verify_package(self.build(mutate=mutate)), "PERIOD_INVALID")

    def test_janela_vazia_bloqueia(self):
        files = {
            "data/flow_place_day.csv": "place_id,civil_date,pax_total\n",
            "data/origin.csv": "place_id,period,origin_uf,cell_count\n",
        }

        def mutate(manifest, contents):
            refresh_hashes(manifest, contents)

        self.assert_blocked(
            verify_package(self.build(files=files, mutate=mutate)), "EMPTY_WINDOW"
        )

    def test_manifesto_do_exemplo_15_sem_summary_tambem_passa(self):
        # O exemplo §15 não ecoa summary no lineage; summary é opcional,
        # overall do report_ref é a evidência mínima (§8/§10).
        def mutate(manifest, _contents):
            del manifest["lineage"]["quality"]["report_refs"][0]["summary"]

        result = verify_package(self.build(mutate=mutate))
        self.assertTrue(result.ok, result.to_dict())

    # --- CLI ---
    def test_cli_exit_codes_e_json(self):
        package = self.build()
        ok = subprocess.run(
            [sys.executable, str(HERE / "verify_export.py"), str(package)],
            capture_output=True, text=True,
        )
        self.assertEqual(ok.returncode, 0, ok.stdout + ok.stderr)
        self.assertIn("PASS", ok.stdout)

        (package / "data" / "origin.csv").write_text(
            ORIGIN_CSV.replace("TO,30", "TO,31"), encoding="utf-8"
        )
        bad = subprocess.run(
            [sys.executable, str(HERE / "verify_export.py"), "--json", str(package)],
            capture_output=True, text=True,
        )
        self.assertEqual(bad.returncode, 1, bad.stdout + bad.stderr)
        payload = json.loads(bad.stdout)
        self.assertFalse(payload["ok"])
        self.assertTrue(any("HASH_MISMATCH" in e for e in payload["errors"]))


if __name__ == "__main__":
    unittest.main()
