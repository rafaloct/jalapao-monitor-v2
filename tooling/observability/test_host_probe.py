"""Testes sintéticos da sonda de host (#14, OBSERVABILITY_PLAN F1.4).

Sem host real, sem rede: parsers e limiares com fixtures em memória e
arquivos temporários. Rodar:
    python3 -m unittest discover -s tooling/observability -v
"""
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import host_probe  # noqa: E402

MEMINFO_OK = "MemTotal:       1000000 kB\nMemFree:         100000 kB\nMemAvailable:    500000 kB\n"


class TestParsers(unittest.TestCase):
    def test_meminfo_pct_uses_mem_available(self):
        self.assertEqual(host_probe.parse_meminfo_pct(MEMINFO_OK), 50.0)

    def test_meminfo_missing_available_fails_closed(self):
        with self.assertRaises(ValueError):
            host_probe.parse_meminfo_pct("MemTotal: 1000000 kB\n")

    def test_meminfo_available_above_total_fails_closed(self):
        with self.assertRaises(ValueError):
            host_probe.parse_meminfo_pct(
                "MemTotal: 100 kB\nMemAvailable: 200 kB\n")

    def test_loadavg_reads_load15(self):
        self.assertEqual(
            host_probe.parse_loadavg_load15("1.00 2.00 3.50 4/500 1234\n"),
            3.50)

    def test_loadavg_incomplete_fails_closed(self):
        with self.assertRaises(ValueError):
            host_probe.parse_loadavg_load15("1.00 2.00\n")

    def test_disk_pct_from_bavail(self):
        self.assertEqual(host_probe.disk_used_pct(1000, 250), 75.0)

    def test_disk_invalid_statvfs_fails_closed(self):
        with self.assertRaises(ValueError):
            host_probe.disk_used_pct(0, 0)


class TestEvaluate(unittest.TestCase):
    def test_healthy_host_has_no_findings(self):
        self.assertEqual(host_probe.evaluate(50.0, 50.0, 1.0, 4), [])

    def test_disk_warn_at_80_and_crit_at_90(self):
        warn = host_probe.evaluate(80.0, 10.0, 0.0, 4)
        self.assertEqual([(f["check"], f["severity"]) for f in warn],
                         [("disk", "warn")])
        crit = host_probe.evaluate(90.0, 10.0, 0.0, 4)
        self.assertEqual([(f["check"], f["severity"]) for f in crit],
                         [("disk", "crit")])

    def test_memory_crit_at_90(self):
        findings = host_probe.evaluate(10.0, 90.0, 0.0, 4)
        self.assertEqual([(f["check"], f["severity"]) for f in findings],
                         [("memory", "crit")])

    def test_load15_crit_at_four_per_core(self):
        self.assertEqual(host_probe.evaluate(10.0, 10.0, 15.9, 4), [])
        findings = host_probe.evaluate(10.0, 10.0, 16.0, 4)
        self.assertEqual([(f["check"], f["severity"]) for f in findings],
                         [("load15", "crit")])
        self.assertEqual(findings[0]["threshold"], 16.0)

    def test_invalid_cores_fails_closed(self):
        with self.assertRaises(ValueError):
            host_probe.evaluate(10.0, 10.0, 0.0, 0)


class TestCollectAndCli(unittest.TestCase):
    def _fixtures(self, tmp: str, meminfo: str, loadavg: str):
        mem = Path(tmp) / "meminfo"
        load = Path(tmp) / "loadavg"
        mem.write_text(meminfo)
        load.write_text(loadavg)
        return str(mem), str(load)

    def test_collect_ok_with_synthetic_files(self):
        with tempfile.TemporaryDirectory() as tmp:
            mem, load = self._fixtures(tmp, MEMINFO_OK, "0.10 0.20 0.30 1/100 1\n")
            result = host_probe.collect(tmp, mem, load, cores=4)
        # Disco do tmp pode variar; memória/load sintéticos estão ok e
        # nenhum achado pode vir deles.
        self.assertEqual(result["metrics"]["memory_used_pct"], 50.0)
        self.assertEqual(result["metrics"]["load15"], 0.30)
        self.assertTrue(all(f["check"] == "disk"
                            for f in result["findings"]))

    def test_cli_error_exit_2_on_missing_meminfo(self):
        script = Path(__file__).resolve().parent / "host_probe.py"
        proc = subprocess.run(
            [sys.executable, str(script), "--meminfo", "/nonexistent/meminfo"],
            capture_output=True, text=True)
        self.assertEqual(proc.returncode, 2)
        self.assertEqual(json.loads(proc.stdout)["status"], "error")

    def test_cli_crit_exit_1_on_saturated_memory(self):
        with tempfile.TemporaryDirectory() as tmp:
            mem, load = self._fixtures(
                tmp,
                "MemTotal: 1000000 kB\nMemAvailable: 10000 kB\n",
                "0.10 0.20 0.30 1/100 1\n")
            script = Path(__file__).resolve().parent / "host_probe.py"
            proc = subprocess.run(
                [sys.executable, str(script), "--path", tmp,
                 "--meminfo", mem, "--loadavg", load, "--cores", "4"],
                capture_output=True, text=True)
        self.assertEqual(proc.returncode, 1)
        payload = json.loads(proc.stdout)
        self.assertEqual(payload["status"], "crit")
        self.assertIn("memory", [f["check"] for f in payload["findings"]])


if __name__ == "__main__":
    unittest.main()
