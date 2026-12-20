"""Testes do scheduler staging/sintético de fleet_alert (#14).

Fixtures 100% sintéticas em diretório temporário; relógio/sleep
injetados — nenhum teste dorme, abre rede ou notifica.
"""

from __future__ import annotations

import json
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from scheduler import SchedulerError, check_pb_url_staging, run_scheduler, tick  # noqa: E402

UTC = timezone.utc
T0 = datetime(2026, 12, 20, 14, 0, tzinfo=UTC)


def _record(updated: datetime) -> dict:
    return {"id": "rec_synth01", "tablet_id": "tab_synth01",
            "account_kind": "posto", "token_valid": True,
            "place_id": "plc_synth01",
            "updated": updated.strftime("%Y-%m-%d %H:%M:%S.000Z")}


class SchedulerTest(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self._tmp.name)
        self.source = self.dir / "device_status.json"
        self.state = self.dir / "estado.json"
        self.alerts = self.dir / "alertas.jsonl"

    def tearDown(self):
        self._tmp.cleanup()

    def _write_source(self, updated: datetime):
        self.source.write_text(json.dumps([_record(updated)]),
                               encoding="utf-8")

    def _tick(self, now):
        return tick(now, device_status=self.source, pb_url=None,
                    state=self.state, alerts=str(self.alerts),
                    workdir=self.dir, coverage_class="continuous")

    def test_tick_abre_alerta_e_segundo_tick_dedup(self):
        # Silêncio de 20 min > offline_after continuous (15 min).
        self._write_source(T0 - timedelta(minutes=20))
        first = self._tick(T0)
        self.assertEqual(len(first["alerts_opened"]), 1)
        second = self._tick(T0 + timedelta(minutes=1))
        self.assertEqual(second["alerts_opened"], [])
        self.assertEqual(second["open_alerts"], first["alerts_opened"])
        lines = self.alerts.read_text(encoding="utf-8").strip().splitlines()
        opened = [json.loads(x) for x in lines
                  if json.loads(x)["record"] == "alert_opened"]
        self.assertEqual(len(opened), 1)

    def test_fonte_relida_resolve_quando_tablet_volta(self):
        self._write_source(T0 - timedelta(minutes=20))
        self._tick(T0)
        self._write_source(T0 + timedelta(minutes=2))
        summary = self._tick(T0 + timedelta(minutes=2))
        self.assertEqual(len(summary["alerts_resolved"]), 1)
        self.assertEqual(summary["open_alerts"], [])

    def test_loop_max_runs_e_sleep_entre_ticks(self):
        self._write_source(T0)
        sleeps = []
        summaries = run_scheduler(
            interval_seconds=30, max_runs=3, tick_fn=self._tick,
            clock=lambda: T0, sleep=sleeps.append)
        self.assertEqual([s["tick"] for s in summaries], [1, 2, 3])
        self.assertTrue(all(s["ok"] for s in summaries))
        self.assertEqual(sleeps, [30, 30])

    def test_tick_invalido_nao_mata_loop_nem_toca_estado(self):
        self.source.write_text("{quebrado", encoding="utf-8")
        summaries = run_scheduler(
            interval_seconds=0, max_runs=1, tick_fn=self._tick,
            clock=lambda: T0, sleep=lambda _: None)
        self.assertFalse(summaries[0]["ok"])
        self.assertFalse(self.state.exists())
        self.assertFalse(self.alerts.exists())

    def test_pb_url_producao_recusada_staging_e_loopback_ok(self):
        with self.assertRaises(SchedulerError):
            check_pb_url_staging(
                "https://pb-jalapao.ipexdesenvolvimento.cloud")
        self.assertTrue(check_pb_url_staging(
            "https://pb-jalapao-staging.ipexdesenvolvimento.cloud"))
        self.assertTrue(check_pb_url_staging("http://127.0.0.1:8090"))

    def test_intervalo_negativo_recusado(self):
        with self.assertRaises(SchedulerError):
            run_scheduler(interval_seconds=-1, max_runs=1,
                          tick_fn=self._tick)


if __name__ == "__main__":
    unittest.main()
