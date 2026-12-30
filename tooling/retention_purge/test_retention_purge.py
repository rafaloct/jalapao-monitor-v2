"""Testes sintéticos da purga de retenção LGPD (#13) — stdlib pura.

Todos os registros são sintéticos e identificáveis como tal; nenhum
dado real, nenhuma rede (PocketBase é exercitado via funções puras e
um fake de ``_pb_request``). Rodar::

    python3 -m unittest discover -s tooling/retention_purge -v

A ponte ``api/tests/test_retention_purge_ci.py`` expõe esta suite ao
job ``ci/api`` existente, sem tocar ``.github/workflows``.
"""

from __future__ import annotations

import importlib.util
import json
import os
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

_HERE = Path(__file__).resolve().parent
_spec = importlib.util.spec_from_file_location(
    "retention_purge", _HERE / "retention_purge.py")
rp = importlib.util.module_from_spec(_spec)
sys.modules["retention_purge"] = rp
_spec.loader.exec_module(rp)

NOW = datetime(2026, 12, 19, 15, 0, tzinfo=timezone.utc)  # 12:00 BRT


def iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%d %H:%M:%S.000Z")


def reservation(**over) -> dict:
    base = {"id": "res-sintetico-1", "status": "concluida",
            "guest_name": "Hóspede Sintético", "contact_phone": "+55 63 90000-0000",
            "notes": "nota sintética", "pax_qty": 2,
            "exit_time": iso(NOW - timedelta(days=91)),
            "updated": iso(NOW - timedelta(days=91))}
    base.update(over)
    return base


class TestR3Reservations(unittest.TestCase):
    def test_checkout_mais_90d_vencido_anonymiza(self):
        plan = rp.build_plan({"reservations": [reservation()]}, NOW)
        self.assertEqual(len(plan.actions), 1)
        action = plan.actions[0]
        self.assertEqual(action.rule, "R3")
        self.assertEqual(sorted(action.fields),
                         ["contact_phone", "guest_name", "notes"])

    def test_dentro_da_janela_nao_toca(self):
        rec = reservation(exit_time=iso(NOW - timedelta(days=89)),
                          updated=iso(NOW - timedelta(days=89)))
        plan = rp.build_plan({"reservations": [rec]}, NOW)
        self.assertEqual(plan.actions, [])

    def test_cancelada_usa_updated_como_proxy(self):
        rec = reservation(status="cancelada", exit_time="",
                          updated=iso(NOW - timedelta(days=120)))
        plan = rp.build_plan({"reservations": [rec]}, NOW)
        self.assertEqual([a.rule for a in plan.actions], ["R3"])

    def test_reserva_ativa_nunca_purga(self):
        rec = reservation(status="no_local",
                          exit_time=iso(NOW - timedelta(days=400)))
        plan = rp.build_plan({"reservations": [rec]}, NOW)
        self.assertEqual(plan.actions, [])

    def test_sem_ancora_e_indeterminado_e_intacto(self):
        rec = reservation(exit_time="", updated="")
        plan = rp.build_plan({"reservations": [rec]}, NOW)
        self.assertEqual(plan.actions, [])
        self.assertEqual(len(plan.indeterminate), 1)
        self.assertEqual(plan.indeterminate[0]["rule"], "R3")

    def test_ja_limpa_e_idempotente(self):
        rec = reservation(guest_name="", contact_phone="", notes="")
        plan = rp.build_plan({"reservations": [rec]}, NOW)
        self.assertEqual(plan.actions, [])
        self.assertEqual(plan.already_clean, 1)


class TestR5GroupName(unittest.TestCase):
    def test_grupo_de_ontem_limpa(self):
        rec = {"id": "v1", "group_name": "Família Sintética",
               "arrival_time": iso(NOW - timedelta(days=1)), "pax_qty": 4}
        plan = rp.build_plan({"visits": [rec]}, NOW)
        self.assertEqual([(a.rule, a.fields) for a in plan.actions],
                         [("R5", ["group_name"])])

    def test_grupo_de_hoje_brt_preserva(self):
        # 2026-12-19 02:30 UTC = 2026-12-18 23:30 BRT -> ontem, limpa;
        # 2026-12-19 04:30 UTC = 01:30 BRT de hoje -> preserva.
        ontem = {"id": "v-ontem", "group_name": "G-001",
                 "arrival_time": "2026-12-19 02:30:00.000Z"}
        hoje = {"id": "v-hoje", "group_name": "G-002",
                "arrival_time": "2026-12-19 04:30:00.000Z"}
        plan = rp.build_plan({"visits": [ontem, hoje]}, NOW)
        self.assertEqual([a.record_id for a in plan.actions], ["v-ontem"])

    def test_place_visits_limpa_group_name_e_notes(self):
        rec = {"id": "pv1", "group_name": "Grupo Sintético",
               "notes": "telefone sintético na nota",
               "arrival_time": iso(NOW - timedelta(days=2))}
        plan = rp.build_plan({"place_visits": [rec]}, NOW)
        self.assertEqual(sorted(plan.actions[0].fields),
                         ["group_name", "notes"])

    def test_sem_data_indeterminado(self):
        rec = {"id": "v-sem-data", "group_name": "Grupo Sintético"}
        plan = rp.build_plan({"visits": [rec]}, NOW)
        self.assertEqual(plan.actions, [])
        self.assertEqual(len(plan.indeterminate), 1)


class TestR4Places(unittest.TestCase):
    def test_arquivado_12_meses_minimiza(self):
        rec = {"id": "p1", "status": "archived",
               "owner_name": "Proprietário Sintético",
               "contact_phone": "+55 63 90000-0001",
               "updated": iso(NOW - timedelta(days=400))}
        data = {"places": [rec]}
        plan = rp.build_plan(data, NOW)
        self.assertEqual([a.rule for a in plan.actions], ["R4"])
        rp.apply_actions_to_data(data, plan.actions)
        # owner_name é obrigatório no schema: marcador neutro, não vazio.
        self.assertEqual(rec["owner_name"], rp.MINIMIZED)
        self.assertEqual(rec["contact_phone"], "")

    def test_ativo_ou_arquivado_recente_nao_toca(self):
        ativo = {"id": "p2", "status": "active", "owner_name": "Sintético",
                 "contact_phone": "x",
                 "updated": iso(NOW - timedelta(days=900))}
        recente = {"id": "p3", "status": "archived",
                   "owner_name": "Sintético", "contact_phone": "x",
                   "updated": iso(NOW - timedelta(days=30))}
        plan = rp.build_plan({"places": [ativo, recente]}, NOW)
        self.assertEqual(plan.actions, [])


class TestR6Users(unittest.TestCase):
    def test_vinculo_encerrado_so_sinaliza(self):
        rec = {"id": "u1", "email": "equipe@sintetico.invalid",
               "name": "Equipe Sintética",
               "vinculo_encerrado_em": iso(NOW - timedelta(days=45))}
        plan = rp.build_plan({"users": [rec]}, NOW)
        self.assertEqual(plan.actions, [])  # nunca altera conta
        self.assertEqual(len(plan.manual_review), 1)
        self.assertEqual(plan.manual_review[0]["rule"], "R6")

    def test_sem_fim_de_vinculo_nada_sinaliza(self):
        rec = {"id": "u2", "email": "equipe@sintetico.invalid"}
        plan = rp.build_plan({"users": [rec]}, NOW)
        self.assertEqual(plan.manual_review, [])


class TestApplyIdempotenciaETombstones(unittest.TestCase):
    def _data(self) -> dict:
        return {"reservations": [reservation()],
                "visits": [{"id": "v1", "group_name": "Família Sintética",
                            "arrival_time": iso(NOW - timedelta(days=3)),
                            "pax_qty": 5, "origin_city": "Palmas – TO"}]}

    def test_apply_preserva_linha_operacional_e_e_idempotente(self):
        data = self._data()
        plan = rp.build_plan(data, NOW)
        changed = rp.apply_actions_to_data(data, plan.actions)
        self.assertEqual(changed, 4)
        res = data["reservations"][0]
        self.assertEqual((res["guest_name"], res["contact_phone"],
                          res["notes"]), ("", "", ""))
        self.assertEqual(res["pax_qty"], 2)  # operacional permanece
        visit = data["visits"][0]
        self.assertEqual(visit["group_name"], "")
        self.assertEqual(visit["origin_city"], "Palmas – TO")
        again = rp.build_plan(data, NOW)
        self.assertEqual(again.actions, [])

    def test_tombstone_sem_pii_e_reaplicacao_pos_restore(self):
        with tempfile.TemporaryDirectory() as tmp:
            ledger = Path(tmp) / "ledger.jsonl"
            data = self._data()
            plan = rp.build_plan(data, NOW)
            rp.apply_actions_to_data(data, plan.actions)
            appended = rp.append_tombstones(ledger, plan.actions, NOW)
            self.assertEqual(appended, 2)
            raw = ledger.read_text(encoding="utf-8")
            self.assertNotIn("Sintétic", raw)  # nenhum valor PII no ledger
            # Reappend idempotente: mesmo apply não duplica o ledger.
            self.assertEqual(
                rp.append_tombstones(ledger, plan.actions, NOW), 0)
            # Restore ressuscitou a PII: reaplicação força a limpeza
            # mesmo com `now` anterior ao vencimento original.
            restored = self._data()
            early = NOW - timedelta(days=365)
            self.assertEqual(rp.build_plan(restored, early).actions, [])
            extra = rp.tombstone_actions(rp.load_tombstones(ledger),
                                         restored)
            self.assertEqual(len(extra), 2)
            rp.apply_actions_to_data(restored, extra)
            self.assertEqual(restored["reservations"][0]["guest_name"], "")
            self.assertEqual(restored["visits"][0]["group_name"], "")


class TestBackupsR10(unittest.TestCase):
    def test_so_expira_backup_regular_antigo(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            old = root / "pb_data-2026-11-01.zip"
            old.write_bytes(b"sintetico")
            recent = root / "pb_data-2026-12-18.zip"
            recent.write_bytes(b"sintetico")
            other = root / "leia-me.txt"
            other.write_bytes(b"sintetico")
            old_ts = (NOW - timedelta(days=45)).timestamp()
            other_ts = (NOW - timedelta(days=90)).timestamp()
            os.utime(old, (old_ts, old_ts))
            os.utime(other, (other_ts, other_ts))
            expired = rp.plan_backups(root, NOW)
            self.assertEqual([Path(e["path"]).name for e in expired],
                             ["pb_data-2026-11-01.zip"])


class TestCliDryRunPadrao(unittest.TestCase):
    def _run_cli(self, tmp: str, extra: list[str]) -> tuple[int, dict]:
        import io
        from contextlib import redirect_stdout
        src = Path(tmp) / "export.json"
        src.write_text(json.dumps(
            {"reservations": [reservation()]}), encoding="utf-8")
        buf = io.StringIO()
        with redirect_stdout(buf):
            code = rp.main(["--input", str(src),
                            "--now", NOW.isoformat(), *extra])
        return code, json.loads(buf.getvalue())

    def test_dry_run_nao_escreve_nem_vaza_pii(self):
        with tempfile.TemporaryDirectory() as tmp:
            code, report = self._run_cli(tmp, [])
            self.assertEqual(code, 0)
            self.assertEqual(report["mode"], "dry-run")
            self.assertEqual(len(report["actions"]), 1)
            self.assertNotIn("Hóspede Sintético", json.dumps(report))
            src = json.loads((Path(tmp) / "export.json").read_text())
            self.assertEqual(src["reservations"][0]["guest_name"],
                             "Hóspede Sintético")  # entrada intacta

    def test_apply_exige_output_distinto(self):
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(SystemExit):
                self._run_cli(tmp, ["--apply"])
            src = Path(tmp) / "export.json"
            with self.assertRaises(SystemExit):
                rp.main(["--input", str(src), "--apply",
                         "--output", str(src)])

    def test_apply_json_escreve_copia_anonimizada(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "saida.json"
            code, report = self._run_cli(
                tmp, ["--apply", "--output", str(out)])
            self.assertEqual(code, 0)
            self.assertEqual(report["mode"], "apply")
            data = json.loads(out.read_text(encoding="utf-8"))
            self.assertEqual(data["reservations"][0]["guest_name"], "")


class TestPocketBaseFake(unittest.TestCase):
    def test_fetch_e_patch_sem_rede(self):
        calls = []

        def fake_request(url, token, method="GET", payload=None):
            calls.append((method, url, payload))
            if method == "GET" and "/reservations/" in url:
                return {"items": [reservation()]}
            if method == "GET":
                return {"items": []}
            return {}

        original = rp._pb_request
        rp._pb_request = fake_request
        try:
            data = rp.pb_fetch_all("https://staging.sintetico.invalid",
                                   "token-sintetico")
            plan = rp.build_plan(data, NOW)
            self.assertEqual(len(plan.actions), 1)
            patched = rp.pb_apply("https://staging.sintetico.invalid",
                                  "token-sintetico", plan.actions)
        finally:
            rp._pb_request = original
        self.assertEqual(patched, 1)
        patch_calls = [c for c in calls if c[0] == "PATCH"]
        self.assertEqual(len(patch_calls), 1)
        self.assertEqual(patch_calls[0][2],
                         {"guest_name": "", "contact_phone": "",
                          "notes": ""})


class TestConsentimentoOfertas(unittest.TestCase):
    def _sub(self, **over):
        base = {"id": "sub-sintetico-1", "contact": "+55 63 90000-0002",
                "consent_basis": "sha256-sintetico v1", "channel": "whatsapp",
                "opt_in_at": iso(NOW - timedelta(days=200)),
                "last_interaction_at": iso(NOW - timedelta(days=181)),
                "status": "active", "interests": ["activity"],
                "region_scope": "territory"}
        base.update(over)
        return base

    def test_180d_sem_interacao_expira_e_anonimiza(self):
        data = {"offer_subscribers": [self._sub()]}
        plan = rp.build_plan(data, NOW)
        self.assertEqual([a.rule for a in plan.actions], ["CONSENT_180D"])
        self.assertEqual(plan.actions[0].updates["status"], "expired")
        rp.apply_actions_to_data(data, plan.actions)
        rec = data["offer_subscribers"][0]
        self.assertEqual((rec["contact"], rec["interests"], rec["status"]),
                         ("", [], "expired"))
        self.assertTrue(rec["anonymized_at"])
        # Idempotente: tombstone não gera ação nova.
        self.assertEqual(rp.build_plan(data, NOW).actions, [])

    def test_interacao_recente_preserva(self):
        rec = self._sub(last_interaction_at=iso(NOW - timedelta(days=10)))
        self.assertEqual(
            rp.build_plan({"offer_subscribers": [rec]}, NOW).actions, [])

    def test_revogacao_vira_tombstone_apos_24h(self):
        rec = self._sub(status="revoked",
                        opt_out_at=iso(NOW - timedelta(hours=25)),
                        last_interaction_at=iso(NOW - timedelta(days=1)))
        data = {"offer_subscribers": [rec]}
        plan = rp.build_plan(data, NOW)
        self.assertEqual([a.rule for a in plan.actions],
                         ["CONSENT_REVOCATION_24H"])
        rp.apply_actions_to_data(data, plan.actions)
        self.assertEqual((rec["contact"], rec["status"]), ("", "revoked"))

    def test_revogacao_dentro_de_24h_ainda_nao_purga(self):
        rec = self._sub(status="revoked",
                        opt_out_at=iso(NOW - timedelta(hours=2)))
        self.assertEqual(
            rp.build_plan({"offer_subscribers": [rec]}, NOW).actions, [])

    def test_sem_ancora_indeterminado(self):
        rec = self._sub(opt_in_at="", last_interaction_at="")
        plan = rp.build_plan({"offer_subscribers": [rec]}, NOW)
        self.assertEqual(plan.actions, [])
        self.assertEqual(plan.indeterminate[0]["rule"], "CONSENT_180D")


class TestPedidoTitularR11(unittest.TestCase):
    def _req(self, **over):
        base = {"id": "dsr-sintetico-1", "request_type": "acesso",
                "status": "respondida", "channel": "email",
                "controller_scope": "triovia_plataforma",
                "received_at": iso(NOW - timedelta(days=365 * 5 + 2)),
                "request_summary": "resumo sintético do pedido",
                "response_summary": "resumo sintético da resposta",
                "handler_user_id": "usr-sintetico"}
        base.update(over)
        return base

    def test_cinco_anos_limpa_resumos_preserva_fato(self):
        data = {"data_subject_requests": [self._req()]}
        plan = rp.build_plan(data, NOW)
        self.assertEqual([a.rule for a in plan.actions], ["R11"])
        rp.apply_actions_to_data(data, plan.actions)
        rec = data["data_subject_requests"][0]
        self.assertEqual((rec["request_summary"], rec["response_summary"],
                          rec["handler_user_id"]), ("", "", ""))
        self.assertEqual((rec["request_type"], rec["status"]),
                         ("acesso", "respondida"))  # fato permanece
        self.assertEqual(rp.build_plan(data, NOW).actions, [])

    def test_dentro_dos_cinco_anos_preserva(self):
        rec = self._req(received_at=iso(NOW - timedelta(days=365)))
        self.assertEqual(
            rp.build_plan({"data_subject_requests": [rec]}, NOW).actions, [])

    def test_retention_until_gravado_manda(self):
        rec = self._req(received_at=iso(NOW - timedelta(days=10)),
                        retention_until=iso(NOW - timedelta(days=1)))
        plan = rp.build_plan({"data_subject_requests": [rec]}, NOW)
        self.assertEqual([a.rule for a in plan.actions], ["R11"])


class TestMigrationRetencaoSchema(unittest.TestCase):
    """Schema 1799000000: fail-closed, sem anônimo, âncoras dos prazos."""

    def test_migration_declarada(self):
        path = (Path(__file__).resolve().parents[2] / "ops" / "pocketbase"
                / "pb_migrations" / "1799000000_lgpd9_retention_schema.js")
        text = path.read_text(encoding="utf-8")
        for needle in ('"link_ended_at"', '"offer_subscribers"',
                       '"data_subject_requests"', '"opt_out_at"',
                       '"consent_expires_at"', '"revocation_due_at"',
                       '"retention_until"', "deleteRule: null",
                       '@request.auth.role = "admin"',
                       '@request.auth.role = "coordenador"'):
            self.assertIn(needle, text)
        # Nenhuma regra aberta ("") nas collections novas.
        self.assertNotIn('listRule: ""', text)
        self.assertNotIn('createRule: ""', text)

    def test_prefixos_de_migration_sao_unicos(self):
        # Colisão real 2026-12-19: token /conta e retenção nasceram
        # ambos 1798900000 em frentes paralelas. Prefixo é a ordem de
        # aplicação; duplicado torna a sequência ambígua entre ambientes.
        migrations = (Path(__file__).resolve().parents[2] / "ops"
                      / "pocketbase" / "pb_migrations")
        prefixes = [p.name.split("_", 1)[0]
                    for p in migrations.glob("*.js")]
        # Legado já aplicado em ambientes: renomear reexecutaria.
        # queue01 + res1 dividem 1795600000; nenhum outro pode repetir.
        legacy = {"1795600000"}
        dupes = {p for p in prefixes if prefixes.count(p) > 1}
        self.assertEqual(dupes, legacy,
                         f"prefixos duplicados: {sorted(dupes)}")

    def test_link_ended_at_canonico_sinaliza_r6(self):
        rec = {"id": "u3", "email": "equipe@sintetico.invalid",
               "link_ended_at": iso(NOW - timedelta(days=31))}
        plan = rp.build_plan({"users": [rec]}, NOW)
        self.assertEqual([m["rule"] for m in plan.manual_review], ["R6"])
        self.assertEqual(plan.actions, [])


if __name__ == "__main__":
    unittest.main()
