"""Testes da persistência + runner one-shot de ``fleet_alert`` (#14).

Fixtures 100% sintéticas em diretório temporário: nenhum dado real,
nenhuma rede, nenhuma notificação. Rodar:

    python3 -m unittest discover -s tooling/fleet_alert -v
"""

import json
import stat
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import runner  # noqa: E402
from persistence import StateStoreError, load_evaluator, save_evaluator  # noqa: E402
from evaluator import Device, FleetAlertEvaluator, SiteProfile  # noqa: E402
from datetime import datetime, timezone  # noqa: E402

T0 = "2026-11-21T14:00:00Z"          # última batida sintética
OFFLINE_AT = "2026-11-21T14:20:00Z"  # tablet continuous: >15 min de silêncio


def snapshot(now, last_seen=T0, **extra):
    base = {
        "now": now,
        "devices": [{
            "device_id": "dev_synth01", "type": "tablet",
            "place_id": "plc_synth01", "last_seen_at": last_seen,
            "site_profile": {"coverage_class": "continuous"},
        }],
    }
    base.update(extra)
    return base


class RunnerTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self.tmp.name)
        self.input = self.dir / "fotografia.json"
        self.state = self.dir / "estado.json"
        self.alerts = self.dir / "alertas.jsonl"

    def tearDown(self):
        self.tmp.cleanup()

    def run_snapshot(self, data):
        self.input.write_text(json.dumps(data), encoding="utf-8")
        return runner.run_once(self.input, self.state, str(self.alerts))

    def jsonl(self):
        if not self.alerts.exists():
            return []
        return [json.loads(line) for line in
                self.alerts.read_text(encoding="utf-8").splitlines()]

    def test_offline_abre_alerta_e_persiste_estado(self):
        summary = self.run_snapshot(snapshot(OFFLINE_AT))
        self.assertEqual(summary["reachability"], {"dev_synth01": "offline"})
        self.assertEqual(len(summary["alerts_opened"]), 1)
        records = self.jsonl()
        self.assertEqual([r["record"] for r in records],
                         ["event", "alert_opened"])
        self.assertEqual(records[0]["type"], "device.offline_detected")
        self.assertEqual(records[1]["kind"], "device_offline")
        self.assertTrue(self.state.exists())
        # Estado local sem leitura para grupo/outros e sem segredo/PII.
        mode = stat.S_IMODE(self.state.stat().st_mode)
        self.assertEqual(mode, 0o600)
        text = self.state.read_text(encoding="utf-8")
        for forbidden in ("token", "password", "secret", "cpf", "@"):
            self.assertNotIn(forbidden, text.lower())

    def test_reexecucao_identica_e_idempotente(self):
        first = self.run_snapshot(snapshot(OFFLINE_AT))
        lines_after_first = self.alerts.read_text(encoding="utf-8")
        second = self.run_snapshot(snapshot(OFFLINE_AT))
        self.assertEqual(second["jsonl_lines"], 0)
        self.assertEqual(second["alerts_opened"], [])
        self.assertEqual(second["open_alerts"], first["open_alerts"])
        self.assertEqual(self.alerts.read_text(encoding="utf-8"),
                         lines_after_first)

    def test_restart_preserva_dedup_e_resolve_na_volta(self):
        opened = self.run_snapshot(snapshot(OFFLINE_AT))["alerts_opened"]
        # "Reinício": nova execução, mesmo silêncio, instante posterior —
        # dedup §7 sobrevive via estado, sem alerta/evento novo.
        later = self.run_snapshot(snapshot("2026-11-21T15:00:00Z"))
        self.assertEqual(later["jsonl_lines"], 0)
        self.assertEqual(later["open_alerts"], opened)
        # Batida nova resolve o mesmo alert_ref com back_online.
        back = self.run_snapshot(snapshot(
            "2026-11-21T15:01:00Z", last_seen="2026-11-21T15:00:30Z"))
        self.assertEqual(back["alerts_resolved"], opened)
        self.assertEqual(back["open_alerts"], [])
        records = self.jsonl()
        self.assertEqual(records[-2]["type"], "device.back_online")
        self.assertEqual(records[-1]["record"], "alert_resolved")
        self.assertEqual(records[-1]["resolution"], "recovered")

    def test_estado_corrompido_falha_fechado_sem_sobrescrever(self):
        self.run_snapshot(snapshot(OFFLINE_AT))
        self.state.write_text("{corrompido", encoding="utf-8")
        before = self.alerts.read_text(encoding="utf-8")
        with self.assertRaises(StateStoreError):
            self.run_snapshot(snapshot(OFFLINE_AT))
        self.assertEqual(self.state.read_text(encoding="utf-8"),
                         "{corrompido")
        self.assertEqual(self.alerts.read_text(encoding="utf-8"), before)
        # CLI traduz para exit 2.
        self.input.write_text(json.dumps(snapshot(OFFLINE_AT)),
                              encoding="utf-8")
        code = runner.main(["--input", str(self.input), "--state",
                            str(self.state), "--alerts", str(self.alerts)])
        self.assertEqual(code, 2)

    def test_versao_de_estado_desconhecida_rejeitada(self):
        self.state.write_text(json.dumps(
            {"schema_version": 99, "evaluator": {}}), encoding="utf-8")
        with self.assertRaises(StateStoreError):
            load_evaluator(self.state)

    def test_streak_de_periferico_sobrevive_a_restart(self):
        devices = [
            {"device_id": "dev_synth01", "type": "tablet",
             "place_id": "plc_synth01",
             "site_profile": {"coverage_class": "continuous"}},
            {"device_id": "dev_synth_prn01", "type": "thermal_printer",
             "place_id": "plc_synth01", "host_device_id": "dev_synth01"},
        ]

        def beat(minute):
            return {"now": f"2026-11-21T14:{minute:02d}:00Z",
                    "devices": devices,
                    "heartbeats": [{
                        "device_id": "dev_synth01",
                        "received_at": f"2026-11-21T14:{minute:02d}:00Z",
                        "peripherals": [{
                            "peripheral_ref": "dev_synth_prn01",
                            "kind": "thermal_printer",
                            "status": "unreachable"}]}]}

        self.assertEqual(self.run_snapshot(beat(1))["alerts_opened"], [])
        self.assertEqual(self.run_snapshot(beat(2))["alerts_opened"], [])
        # 3ª batida unreachable (§3.1.1), já noutro processo: offline.
        third = self.run_snapshot(beat(3))
        self.assertEqual(third["reachability"]["dev_synth_prn01"], "offline")
        self.assertEqual(len(third["alerts_opened"]), 1)
        self.assertEqual(self.jsonl()[-1]["kind"], "peripheral_offline")
        # Replay da mesma batida não reconta nem reemite (§3.3).
        replay = self.run_snapshot(beat(3))
        self.assertEqual(replay["heartbeats_accepted"], 0)
        self.assertEqual(replay["jsonl_lines"], 0)

    def test_backend_suspected_emite_finding_uma_vez(self):
        data = snapshot(OFFLINE_AT,
                        net_diag_api_failures=["plc_synth01", "plc_synth02"])
        first = self.run_snapshot(data)
        self.assertEqual(first["findings"], ["backend_suspected"])
        self.assertEqual(first["alerts_opened"], [])
        self.assertEqual([r["record"] for r in self.jsonl()], ["finding"])
        second = self.run_snapshot(data)
        self.assertEqual(second["jsonl_lines"], 0)

    def test_fotografia_invalida_nao_toca_estado_nem_jsonl(self):
        bad = snapshot(OFFLINE_AT)
        bad["devices"][0]["last_seen_at"] = "2026-11-21T14:00:00"  # sem tz
        with self.assertRaises(runner.InputError):
            self.run_snapshot(bad)
        self.assertFalse(self.state.exists())
        self.assertFalse(self.alerts.exists())

    def test_cli_stdout_jsonl_e_exit_zero(self):
        self.input.write_text(json.dumps(snapshot(OFFLINE_AT)),
                              encoding="utf-8")
        code = runner.main(["--input", str(self.input), "--state",
                            str(self.state), "--alerts", str(self.alerts)])
        self.assertEqual(code, 0)
        self.assertEqual(len(self.jsonl()), 2)


class StateRoundTripTest(unittest.TestCase):
    def test_export_import_preserva_alert_seq_e_supressao(self):
        ev = FleetAlertEvaluator()
        t0 = datetime(2026, 11, 21, 14, 0, tzinfo=timezone.utc)
        devices = [
            Device(f"dev_synth0{i}", "tablet", "plc_synth01",
                   last_seen_at=t0, site_profile=SiteProfile("continuous"))
            for i in (1, 2)
        ]
        from datetime import timedelta
        result = ev.evaluate(t0 + timedelta(minutes=20), devices)
        self.assertEqual([a.kind for a in result.opened_alerts],
                         ["site_unreachable"])
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "estado.json"
            save_evaluator(path, ev, [])
            restored, findings = load_evaluator(path)
        self.assertEqual(findings, [])
        self.assertEqual([a.alert_ref for a in restored.open_alerts],
                         [a.alert_ref for a in result.open_alerts])
        # Reavaliar após restore: sem evento/alerta novo (§7 dedup).
        again = restored.evaluate(t0 + timedelta(minutes=21), devices)
        self.assertEqual(again.events, [])
        self.assertEqual(again.opened_alerts, [])

    def test_estado_invalido_do_avaliador_rejeitado(self):
        with self.assertRaises(ValueError):
            FleetAlertEvaluator.from_state({"alert_seq": -1})
        with self.assertRaises(ValueError):
            FleetAlertEvaluator.from_state(
                {"reachability": {"dev_synth01": "voando"}})


if __name__ == "__main__":
    unittest.main()
