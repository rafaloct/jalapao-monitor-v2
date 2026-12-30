"""Testes do adapter read-only device_status -> fotografia (#14).

Fixtures 100% sintéticas; PocketBase é um fake de GET injetado —
nenhuma rede, nenhum staging real, nenhum token de verdade. Rodar::

    python3 -m unittest discover -s tooling/fleet_alert -v
"""

import io
import json
import os
import sys
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from datetime import datetime, timezone
from pathlib import Path
from unittest import mock

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import adapter  # noqa: E402
import runner  # noqa: E402

NOW = datetime(2026, 11, 21, 14, 20, tzinfo=timezone.utc)


def record(**over):
    base = {"id": "rec-sintetico-1", "tablet_id": "tablet-sintetico-01",
            "account_kind": "posto", "posto_label": "posto-01",
            "token_valid": True, "place_id": "plc_synth01",
            "updated": "2026-11-21 14:00:00.000Z",
            "reported_at": "2026-11-21 09:00:00.000Z"}
    base.update(over)
    return base


class BuildSnapshotTest(unittest.TestCase):
    def test_mapeia_e_runner_aceita(self):
        snapshot, counters = adapter.build_snapshot(
            [record()], NOW, coverage_class="continuous")
        self.assertEqual(counters["devices"], 1)
        device = snapshot["devices"][0]
        self.assertEqual(device["device_id"], "tablet-sintetico-01")
        self.assertEqual(device["place_id"], "plc_synth01")
        self.assertEqual(device["pairing_status"], "paired")
        # updated do servidor manda; reported_at (relógio) é ignorado.
        self.assertEqual(device["last_seen_at"], "2026-11-21T14:00:00Z")
        self.assertEqual(snapshot["now"], "2026-11-21T14:20:00Z")
        # A fotografia é exatamente o formato do runner.
        _now, devices, _beats, _failures = runner.parse_snapshot(snapshot)
        self.assertEqual([d.device_id for d in devices],
                         ["tablet-sintetico-01"])
        self.assertTrue(devices[0].expected)

    def test_mais_recente_por_tablet_vence(self):
        old = record(id="rec-a", place_id="plc_synth09",
                     updated="2026-11-20 10:00:00.000Z")
        new = record(id="rec-b", updated="2026-11-21 14:00:00.000Z")
        snapshot, counters = adapter.build_snapshot([old, new], NOW)
        self.assertEqual(len(snapshot["devices"]), 1)
        self.assertEqual(snapshot["devices"][0]["place_id"], "plc_synth01")
        self.assertEqual(counters["duplicates_collapsed"], 1)

    def test_sem_conta_ou_token_vencido_sem_expectativa(self):
        snapshot, counters = adapter.build_snapshot([
            record(tablet_id="tablet-sintetico-02", account_kind="nenhuma"),
            record(tablet_id="tablet-sintetico-03", token_valid=False),
        ], NOW)
        self.assertEqual(
            [d["pairing_status"] for d in snapshot["devices"]],
            ["unpaired", "unpaired"])
        self.assertEqual(counters["unpaired"], 2)
        _n, devices, _b, _f = runner.parse_snapshot(snapshot)
        self.assertFalse(any(d.expected for d in devices))

    def test_sem_place_nao_agrega_sitio_falso(self):
        snapshot, counters = adapter.build_snapshot([
            record(tablet_id="tablet-sintetico-04", place_id=""),
            record(tablet_id="tablet-sintetico-05", place_id=None),
        ], NOW)
        places = [d["place_id"] for d in snapshot["devices"]]
        self.assertEqual(len(set(places)), 2)  # sítios únicos
        self.assertTrue(all(p.startswith("unassigned:") for p in places))
        self.assertEqual(counters["without_place"], 2)

    def test_campos_extras_e_pii_descartados(self):
        snapshot, _ = adapter.build_snapshot(
            [record(email="pessoa@sintetico.invalid", nome="Pessoa Sintética",
                    token="segredo-sintetico")], NOW)
        text = json.dumps(snapshot)
        for forbidden in ("pessoa@sintetico", "Pessoa Sintética",
                          "segredo-sintetico", "posto-01"):
            self.assertNotIn(forbidden, text)

    def test_id_invalido_e_sem_updated(self):
        snapshot, counters = adapter.build_snapshot([
            record(tablet_id="com espaço e @"),
            record(tablet_id="tablet-sintetico-06", updated=""),
        ], NOW)
        self.assertEqual(counters["skipped_invalid_tablet_id"], 1)
        self.assertEqual(snapshot["devices"][0]["last_seen_at"], None)
        self.assertEqual(counters["without_last_seen"], 1)

    def test_formatos_de_export(self):
        for payload in ([record()], {"items": [record()]},
                        {"device_status": [record()]},
                        {"records": [record()]}):
            self.assertEqual(len(adapter.extract_records(payload)), 1)
        with self.assertRaises(adapter.AdapterError):
            adapter.extract_records({"outra_coisa": []})


class PocketBaseFakeTest(unittest.TestCase):
    def test_get_paginado_somente_leitura_sem_vazar_token(self):
        calls = []

        def fake_get(url, token):
            calls.append((url, token))
            page = 1 if "page=1" in url else 2
            items = [record(tablet_id=f"tablet-sintetico-{i:03d}")
                     for i in range(200)] if page == 1 else [record()]
            return {"items": items}

        records = adapter.fetch_device_status(
            "https://pb.sintetico.invalid", "token-sintetico",
            get_json=fake_get)
        self.assertEqual(len(records), 201)
        self.assertEqual(len(calls), 2)
        for url, token in calls:
            self.assertIn("/api/collections/device_status/records?", url)
            self.assertIn("fields=id%2Ctablet_id", url)
            self.assertNotIn("token-sintetico", url)
            self.assertEqual(token, "token-sintetico")

    def test_http_fora_de_loopback_recusado(self):
        with self.assertRaises(adapter.AdapterError):
            adapter.fetch_device_status(
                "http://pb.sintetico.invalid", "token-sintetico",
                get_json=lambda url, token: {"items": []})
        # Loopback HTTP (teste local sintético) é aceito.
        records = adapter.fetch_device_status(
            "http://127.0.0.1:8090", "token-sintetico",
            get_json=lambda url, token: {"items": []})
        self.assertEqual(records, [])

    def test_cli_arquivo_e_pb_via_env(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = Path(tmp) / "device_status.json"
            out = Path(tmp) / "fotografia.json"
            src.write_text(json.dumps({"items": [record()]}),
                           encoding="utf-8")
            buf = io.StringIO()
            with redirect_stdout(buf):
                code = adapter.main([
                    "--input", str(src), "--output", str(out),
                    "--now", "2026-11-21T14:20:00Z",
                    "--coverage-class", "continuous"])
            self.assertEqual(code, 0)
            summary = json.loads(buf.getvalue())
            self.assertEqual(summary["devices"], 1)
            snapshot = json.loads(out.read_text(encoding="utf-8"))
            runner.parse_snapshot(snapshot)  # não levanta

            # PB via env: fake no lugar do GET; token não aparece na saída.
            err = io.StringIO()
            with mock.patch.dict(os.environ,
                                 {"PB_FLEET_TOKEN": "token-sintetico"}), \
                    mock.patch.object(
                        adapter, "_http_get_json",
                        lambda url, token: {"items": [record()]}), \
                    redirect_stdout(io.StringIO()) as out_buf, \
                    redirect_stderr(err):
                code = adapter.main([
                    "--pb-url", "https://pb.sintetico.invalid",
                    "--now", "2026-11-21T14:20:00Z"])
            self.assertEqual(code, 0)
            self.assertNotIn("token-sintetico",
                             out_buf.getvalue() + err.getvalue())

            # Sem token no ambiente: falha fechado, exit 2.
            with mock.patch.dict(os.environ, {}, clear=True), \
                    redirect_stderr(io.StringIO()):
                code = adapter.main(
                    ["--pb-url", "https://pb.sintetico.invalid"])
            self.assertEqual(code, 2)


if __name__ == "__main__":
    unittest.main()
