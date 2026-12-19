"""Testes do avaliador de fleet_alert (epic #14).

Fixtures 100% sintéticas, relógio injetado, nenhuma rede/persistência.
Limiares e regras conforme docs/contracts/device-heartbeat.md §2–§8.3.
Rodar:

    python3 -m unittest discover -s tooling/fleet_alert -v
"""

import sys
import unittest
from datetime import datetime, time, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from evaluator import (  # noqa: E402
    Device,
    FleetAlertEvaluator,
    PeripheralReport,
    SiteProfile,
)

T0 = datetime(2026, 11, 21, 14, 0, tzinfo=timezone.utc)  # 11:00 BRT
MIN = timedelta(minutes=1)
HOUR = timedelta(hours=1)

CONTINUOUS = SiteProfile("continuous")
INTERMITTENT = SiteProfile("intermittent")
NONE = SiteProfile("none")


def tablet(device_id="dev_synth01", place="plc_synth01", last_seen=T0,
           profile=CONTINUOUS, **kw):
    return Device(device_id, "tablet", place, last_seen_at=last_seen,
                  site_profile=profile, **kw)


def tv(device_id="dev_synth_tv01", place="plc_synth01", last_seen=T0,
       profile=CONTINUOUS, **kw):
    return Device(device_id, "tv_display", place, last_seen_at=last_seen,
                  site_profile=profile, **kw)


class ThresholdsTest(unittest.TestCase):
    """§5 tabela normativa + §6 fronteiras (online <= warn < degraded
    <= offline_after < offline; max_silence é teto absoluto)."""

    def reach(self, device, now):
        return FleetAlertEvaluator().evaluate(now, [device]).reachability[
            device.device_id]

    def test_tablet_continuous_boundaries(self):
        d = tablet()
        self.assertEqual(self.reach(d, T0 + 5 * MIN), "online")
        self.assertEqual(self.reach(d, T0 + 5 * MIN + timedelta(seconds=1)),
                         "degraded")
        self.assertEqual(self.reach(d, T0 + 15 * MIN), "degraded")
        self.assertEqual(self.reach(d, T0 + 15 * MIN + timedelta(seconds=1)),
                         "offline")

    def test_tablet_intermittent_and_default_profile(self):
        # §4 regra 1: sem site_profile -> intermittent + janela integral.
        d = tablet(profile=None)
        self.assertEqual(self.reach(d, T0 + 30 * MIN), "online")
        self.assertEqual(self.reach(d, T0 + 31 * MIN), "degraded")
        self.assertEqual(self.reach(d, T0 + 2 * HOUR), "degraded")
        self.assertEqual(self.reach(d, T0 + 2 * HOUR + MIN), "offline")

    def test_tablet_none_coverage_only_max_silence(self):
        d = tablet(profile=NONE)
        self.assertEqual(self.reach(d, T0 + 25 * HOUR), "online")
        self.assertEqual(self.reach(d, T0 + 26 * HOUR), "online")
        self.assertEqual(self.reach(d, T0 + 26 * HOUR + MIN), "offline")

    def test_tv_thresholds_tighter_than_tablet(self):
        d = tv()
        self.assertEqual(self.reach(d, T0 + 10 * MIN), "degraded")
        self.assertEqual(self.reach(d, T0 + 11 * MIN), "offline")
        d_none = tv(profile=NONE)
        self.assertEqual(self.reach(d_none, T0 + 12 * HOUR), "online")
        self.assertEqual(self.reach(d_none, T0 + 12 * HOUR + MIN), "offline")
        d_int = tv(profile=INTERMITTENT)
        self.assertEqual(self.reach(d_int, T0 + 20 * MIN), "online")
        self.assertEqual(self.reach(d_int, T0 + 21 * MIN), "degraded")
        self.assertEqual(self.reach(d_int, T0 + 61 * MIN), "offline")

    def test_max_silence_context_in_alert(self):
        ev = FleetAlertEvaluator()
        result = ev.evaluate(T0 + 27 * HOUR, [tablet(profile=NONE)])
        [alert] = result.opened_alerts
        self.assertEqual(alert.kind, "device_offline")
        self.assertEqual(alert.context["threshold"], "max_silence")
        self.assertEqual(alert.context["coverage_class"], "none")
        self.assertEqual(alert.severity, "warn")  # §7 severidade fixa
        self.assertTrue(alert.alert_ref.startswith("fal_"))


class ExpectationTest(unittest.TestCase):
    """§2/§4/§6: unknown e not_expected nunca viram alerta."""

    def test_never_seen_is_unknown_without_alert(self):
        ev = FleetAlertEvaluator()
        result = ev.evaluate(T0 + 72 * HOUR, [tablet(last_seen=None)])
        self.assertEqual(result.reachability["dev_synth01"], "unknown")
        self.assertEqual(result.open_alerts, [])
        self.assertEqual(result.events, [])

    def test_not_active_or_not_paired_is_not_expected(self):
        for kw in ({"state": "maintenance"}, {"state": "lost"},
                   {"state": "registered"}, {"pairing_status": "unpaired"}):
            ev = FleetAlertEvaluator()
            result = ev.evaluate(T0 + 72 * HOUR, [tablet(**kw)])
            self.assertEqual(result.reachability["dev_synth01"],
                             "not_expected", kw)
            self.assertEqual(result.open_alerts, [], kw)

    def test_camera_router_other_not_expected(self):
        devices = [Device(f"dev_synth_{t}", t, "plc_synth01",
                          last_seen_at=T0, site_profile=CONTINUOUS)
                   for t in ("camera", "router", "other")]
        result = FleetAlertEvaluator().evaluate(T0 + 72 * HOUR, devices)
        self.assertEqual(set(result.reachability.values()), {"not_expected"})
        self.assertEqual(result.open_alerts, [])

    def test_outside_operating_window_no_new_alert_but_max_silence_fires(self):
        # Janela civil BRT 08:00-18:00; T0 = 11:00 BRT.
        profile = SiteProfile("continuous", (time(8, 0), time(18, 0)))
        ev = FleetAlertEvaluator()
        night = T0 + 12 * HOUR  # 23:00 BRT, silêncio de 12 h
        result = ev.evaluate(night, [tablet(profile=profile)])
        self.assertEqual(result.reachability["dev_synth01"], "not_expected")
        self.assertEqual(result.open_alerts, [])
        # §4 regra 2 exceção: max_silence (26 h) vigora fora da janela.
        result = ev.evaluate(T0 + 27 * HOUR, [tablet(profile=profile)])
        self.assertEqual(result.reachability["dev_synth01"], "offline")
        self.assertEqual(len(result.open_alerts), 1)


class AlertLifecycleTest(unittest.TestCase):
    """§6/§7: eventos só nas fronteiras, dedup, ack não resolve,
    resoluções recovered/state_change/context_change, idempotência."""

    def test_degraded_has_no_event_or_alert(self):
        ev = FleetAlertEvaluator()
        result = ev.evaluate(T0 + 10 * MIN, [tablet()])
        self.assertEqual(result.reachability["dev_synth01"], "degraded")
        self.assertEqual(result.events, [])
        self.assertEqual(result.open_alerts, [])

    def test_offline_opens_once_and_reevaluation_is_idempotent(self):
        ev = FleetAlertEvaluator()
        first = ev.evaluate(T0 + 20 * MIN, [tablet()])
        self.assertEqual([e.type for e in first.events],
                         ["device.offline_detected"])
        self.assertEqual(len(first.opened_alerts), 1)
        for _ in range(3):
            again = ev.evaluate(T0 + 20 * MIN, [tablet()])
            self.assertEqual(again.events, [])
            self.assertEqual(again.opened_alerts, [])
            self.assertEqual(again.transitions, [])
            self.assertEqual(len(again.open_alerts), 1)
            self.assertEqual(again.open_alerts[0].alert_ref,
                             first.opened_alerts[0].alert_ref)

    def test_back_online_resolves_recovered(self):
        ev = FleetAlertEvaluator()
        ev.evaluate(T0 + 20 * MIN, [tablet()])
        back = T0 + 25 * MIN
        self.assertTrue(ev.record_heartbeat("dev_synth01", back))
        result = ev.evaluate(back, [tablet(last_seen=T0)])  # batida registrada vale
        self.assertEqual(result.reachability["dev_synth01"], "online")
        self.assertEqual([e.type for e in result.events], ["device.back_online"])
        [alert] = result.resolved_alerts
        self.assertEqual(alert.resolution, "recovered")
        self.assertEqual(alert.resolved_at, back)
        self.assertEqual(result.open_alerts, [])
        self.assertEqual(result.events[0].silence_duration, 25 * MIN)

    def test_duplicate_or_old_heartbeat_is_idempotent(self):
        ev = FleetAlertEvaluator()
        self.assertTrue(ev.record_heartbeat("dev_synth01", T0))
        self.assertFalse(ev.record_heartbeat("dev_synth01", T0))
        self.assertFalse(ev.record_heartbeat("dev_synth01", T0 - MIN))
        result = ev.evaluate(T0 + 4 * MIN, [tablet(last_seen=None)])
        self.assertEqual(result.reachability["dev_synth01"], "online")

    def test_acknowledge_does_not_resolve(self):
        ev = FleetAlertEvaluator()
        [alert] = ev.evaluate(T0 + 20 * MIN, [tablet()]).opened_alerts
        ev.acknowledge(alert.alert_ref, "coord_synth01", T0 + 21 * MIN)
        result = ev.evaluate(T0 + 22 * MIN, [tablet()])
        self.assertEqual(len(result.open_alerts), 1)
        self.assertEqual(result.open_alerts[0].acknowledged_by, "coord_synth01")
        self.assertIsNone(result.open_alerts[0].resolution)

    def test_state_change_resolves(self):
        ev = FleetAlertEvaluator()
        ev.evaluate(T0 + 20 * MIN, [tablet()])
        result = ev.evaluate(T0 + 21 * MIN, [tablet(state="maintenance")])
        self.assertEqual(result.reachability["dev_synth01"], "not_expected")
        [alert] = result.resolved_alerts
        self.assertEqual(alert.resolution, "state_change")
        self.assertEqual(result.events, [])  # sem back_online sem batida

    def test_context_change_resolves_without_heartbeat(self):
        ev = FleetAlertEvaluator()
        ev.evaluate(T0 + 20 * MIN, [tablet()])  # continuous: offline
        # Reclassificado para none: só max_silence vigora (§4 regra 3).
        result = ev.evaluate(T0 + 21 * MIN, [tablet(profile=NONE)])
        self.assertEqual(result.reachability["dev_synth01"], "online")
        [alert] = result.resolved_alerts
        self.assertEqual(alert.resolution, "context_change")

    def test_window_end_does_not_resolve_open_alert(self):
        profile = SiteProfile("continuous", (time(8, 0), time(18, 0)))
        ev = FleetAlertEvaluator()
        ev.evaluate(T0 + 20 * MIN, [tablet(profile=profile)])
        night = T0 + 12 * HOUR
        result = ev.evaluate(night, [tablet(profile=profile)])
        self.assertEqual(result.reachability["dev_synth01"], "not_expected")
        self.assertEqual(len(result.open_alerts), 1)
        self.assertEqual(result.resolved_alerts, [])


class PeripheralTest(unittest.TestCase):
    """§3.1.1/§5: periférico mediado por batidas do host."""

    def setUp(self):
        self.ev = FleetAlertEvaluator()
        self.host = tablet()
        self.printer = Device("dev_synth_printer01", "thermal_printer",
                              "plc_synth01", host_device_id="dev_synth01")

    def beat(self, at, status):
        return self.ev.record_heartbeat(
            "dev_synth01", at,
            (PeripheralReport("dev_synth_printer01", "thermal_printer", status),))

    def test_three_unreachable_beats_open_peripheral_alert(self):
        self.beat(T0 + 1 * MIN, "unreachable")
        r = self.ev.evaluate(T0 + 1 * MIN, [self.host, self.printer])
        self.assertEqual(r.reachability["dev_synth_printer01"], "degraded")
        self.assertEqual(r.open_alerts, [])
        self.beat(T0 + 2 * MIN, "unreachable")
        self.beat(T0 + 3 * MIN, "unreachable")
        r = self.ev.evaluate(T0 + 3 * MIN, [self.host, self.printer])
        self.assertEqual(r.reachability["dev_synth_printer01"], "offline")
        [alert] = r.open_alerts
        self.assertEqual(alert.kind, "peripheral_offline")
        self.assertEqual(alert.via_device_id, "dev_synth01")
        # Idempotente: reavaliar não duplica; batida duplicada não reconta.
        self.assertFalse(self.beat(T0 + 3 * MIN, "unreachable"))
        r = self.ev.evaluate(T0 + 3 * MIN, [self.host, self.printer])
        self.assertEqual(r.events, [])
        self.assertEqual(len(r.open_alerts), 1)

    def test_ok_recovers_and_degraded_from_offline_recovers(self):
        for i in (1, 2, 3):
            self.beat(T0 + i * MIN, "unreachable")
        self.ev.evaluate(T0 + 3 * MIN, [self.host, self.printer])
        self.beat(T0 + 4 * MIN, "degraded")  # §3.1.1: retorna a online
        r = self.ev.evaluate(T0 + 4 * MIN, [self.host, self.printer])
        self.assertEqual(r.reachability["dev_synth_printer01"], "online")
        self.assertEqual([e.type for e in r.events], ["device.back_online"])
        self.assertEqual(r.resolved_alerts[0].resolution, "recovered")
        # Reavaliar o mesmo relatório não oscila para degraded.
        r = self.ev.evaluate(T0 + 4 * MIN, [self.host, self.printer])
        self.assertEqual(r.reachability["dev_synth_printer01"], "online")
        self.assertEqual(r.transitions, [])

    def test_degraded_from_online_is_degraded(self):
        self.beat(T0 + 1 * MIN, "degraded")  # §5 warn_after do periférico
        r = self.ev.evaluate(T0 + 1 * MIN, [self.host, self.printer])
        self.assertEqual(r.reachability["dev_synth_printer01"], "degraded")
        self.assertEqual(r.open_alerts, [])

    def test_host_offline_rebases_peripheral_to_unknown_never_offline(self):
        for i in (1, 2, 3):
            self.beat(T0 + i * MIN, "unreachable")
        # Host mudo há 20 min (continuous): offline; periférico unknown.
        r = self.ev.evaluate(T0 + 23 * MIN, [self.host, self.printer])
        self.assertEqual(r.reachability["dev_synth01"], "offline")
        self.assertEqual(r.reachability["dev_synth_printer01"], "unknown")
        self.assertEqual([a.kind for a in r.open_alerts], ["device_offline"])

    def test_never_reported_peripheral_is_unknown(self):
        self.ev.record_heartbeat("dev_synth01", T0 + MIN)
        r = self.ev.evaluate(T0 + MIN, [self.host, self.printer])
        self.assertEqual(r.reachability["dev_synth_printer01"], "unknown")


class SiteCorrelationTest(unittest.TestCase):
    """§7/§8.3: site_unreachable agrega e suprime; backend suspeito não
    abre fleet_alert; site resolve quando >=1 volta."""

    def two_tablets(self, place="plc_synth01"):
        return [tablet("dev_synth01", place), tablet("dev_synth02", place)]

    def test_all_site_offline_opens_one_site_alert_suppressing_individuals(self):
        ev = FleetAlertEvaluator()
        r = ev.evaluate(T0 + 20 * MIN, self.two_tablets())
        self.assertEqual([a.kind for a in r.open_alerts], ["site_unreachable"])
        [alert] = r.open_alerts
        self.assertEqual(alert.affected_devices, ("dev_synth01", "dev_synth02"))
        self.assertIsNone(alert.device_id)
        self.assertEqual([e.type for e in r.events], ["site.unreachable"])
        again = ev.evaluate(T0 + 20 * MIN, self.two_tablets())
        self.assertEqual(again.events, [])
        self.assertEqual(len(again.open_alerts), 1)

    def test_one_offline_others_online_is_device_alert(self):
        ev = FleetAlertEvaluator()
        devices = [tablet("dev_synth01"), tablet("dev_synth02", last_seen=T0 + 19 * MIN)]
        r = ev.evaluate(T0 + 20 * MIN, devices)
        self.assertEqual([a.kind for a in r.open_alerts], ["device_offline"])
        self.assertEqual(r.open_alerts[0].device_id, "dev_synth01")

    def test_single_expected_device_site_is_device_alert(self):
        # Interpretação registrada: agregação exige >=2 esperados.
        r = FleetAlertEvaluator().evaluate(T0 + 20 * MIN, [tablet()])
        self.assertEqual([a.kind for a in r.open_alerts], ["device_offline"])

    def test_site_resolves_when_one_returns_remaining_gets_device_alert(self):
        ev = FleetAlertEvaluator()
        ev.evaluate(T0 + 20 * MIN, self.two_tablets())
        back = T0 + 25 * MIN
        ev.record_heartbeat("dev_synth01", back)
        r = ev.evaluate(back, self.two_tablets())
        self.assertEqual(r.reachability["dev_synth01"], "online")
        self.assertEqual(r.reachability["dev_synth02"], "offline")
        self.assertIn("device.back_online", [e.type for e in r.events])
        resolved_kinds = {(a.kind, a.resolution) for a in r.resolved_alerts}
        self.assertIn(("site_unreachable", "recovered"), resolved_kinds)
        self.assertEqual([a.kind for a in r.open_alerts], ["device_offline"])
        self.assertEqual(r.open_alerts[0].device_id, "dev_synth02")

    def test_individual_alert_suppressed_when_site_correlation_forms(self):
        ev = FleetAlertEvaluator()
        # Primeiro só um offline -> alerta individual.
        devices = [tablet("dev_synth01"),
                   tablet("dev_synth02", last_seen=T0 + 10 * MIN)]
        r = ev.evaluate(T0 + 20 * MIN, devices)
        self.assertEqual([a.kind for a in r.open_alerts], ["device_offline"])
        individual_ref = r.open_alerts[0].alert_ref
        # Depois o segundo também silencia além do limiar -> site agrega.
        r = ev.evaluate(T0 + 30 * MIN, devices)
        self.assertEqual([a.kind for a in r.open_alerts], ["site_unreachable"])
        # Um volta: site resolve e o individual suprimido reabre (mesmo ref).
        ev.record_heartbeat("dev_synth02", T0 + 31 * MIN)
        r = ev.evaluate(T0 + 31 * MIN, devices)
        self.assertEqual([a.kind for a in r.open_alerts], ["device_offline"])
        self.assertEqual(r.open_alerts[0].alert_ref, individual_ref)
        self.assertEqual(r.open_alerts[0].device_id, "dev_synth01")

    def test_whole_fleet_silent_is_backend_finding_not_alerts(self):
        ev = FleetAlertEvaluator()
        devices = self.two_tablets("plc_synth01") + [
            tablet("dev_synth03", "plc_synth02"),
            tablet("dev_synth04", "plc_synth02"),
        ]
        r = ev.evaluate(T0 + 20 * MIN, devices)
        self.assertEqual(r.open_alerts, [])
        self.assertEqual(r.events, [])
        self.assertEqual([f.kind for f in r.findings], ["backend_suspected"])

    def test_net_diag_api_failure_in_multiple_sites_suppresses_alerts(self):
        ev = FleetAlertEvaluator()
        r = ev.evaluate(T0 + 20 * MIN, self.two_tablets(),
                        net_diag_api_failures=("plc_synth01", "plc_synth02"))
        self.assertEqual(r.open_alerts, [])
        self.assertEqual([f.kind for f in r.findings], ["backend_suspected"])
        # Um site só reportando não suprime (§8.3: múltiplos sites).
        ev2 = FleetAlertEvaluator()
        r2 = ev2.evaluate(T0 + 20 * MIN, self.two_tablets(),
                          net_diag_api_failures=("plc_synth01",))
        self.assertEqual([a.kind for a in r2.open_alerts], ["site_unreachable"])


if __name__ == "__main__":
    unittest.main()
