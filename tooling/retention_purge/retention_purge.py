#!/usr/bin/env python3
"""Purga/anonimização de retenção LGPD — dry-run por padrão (issue #13).

Implementa os prazos aprovados por Rafael em 2026-12-19
(``docs/security/ATA_DECISOES_LGPD_2026-12-19.md``, LGPD-4;
``docs/security/RETENTION_POLICY.md`` §3/§5) sobre os registros que o
schema PocketBase atual realmente tem:

===========  ====================================  ==========================
Regra        Recorte                               Destinação
===========  ====================================  ==========================
R3           ``reservations`` terminal             check-out/cancelamento
             (``concluida``/``cancelada``)         + 90 dias → limpa
                                                   ``guest_name``,
                                                   ``contact_phone``, ``notes``
R5           ``visits``/``place_visits``            fim do dia civil
                                                   America/Sao_Paulo →
                                                   limpa ``group_name``
                                                   (+ ``place_visits.notes``)
R4           ``places`` ``archived``               arquivado + 12 meses →
                                                   minimiza ``owner_name``/
                                                   ``contact_phone``
R6           ``users`` (equipe)                    vínculo + 30 dias →
                                                   **só sinaliza** revisão
                                                   manual (ver abaixo)
R10          arquivos de backup em diretório       rotação de 30 dias →
             explícito                             expira arquivo regular
CONSENT      ``offer_subscribers``                 180 dias sem interação
             (consentimento de ofertas)            expira; revogação
                                                   (``opt_out_at``) vira
                                                   tombstone em 24h →
                                                   limpa ``contact``/
                                                   ``interests``
R11          ``data_subject_requests``             5 anos → limpa resumos/
             (pedido de titular)                   responsável; o fato do
                                                   pedido permanece
===========  ====================================  ==========================

Princípios de segurança (não negociáveis):

- **Dry-run é o padrão.** Nada é alterado sem ``--apply`` explícito; no
  modo PocketBase e no de backups, ``--apply`` ainda exige
  ``--confirm-apply``. No modo JSON, ``--apply`` exige ``--output``
  distinto da entrada (a entrada nunca é sobrescrita).
- **Anonimização por sobrescrita, nunca DELETE de registro** (política
  §5.1): a linha operacional permanece (``pax_qty``, tempos,
  ``origin_city``); só os campos PII são limpos. Campo obrigatório no
  schema (``places.owner_name``) recebe o marcador neutro
  ``[minimizado]`` em vez de vazio.
- **Sem âncora temporal confiável, não purga.** Registro terminal sem
  data de check-out/cancelamento legível entra como ``indeterminate``
  no relatório e fica intacto — a ferramenta nunca adivinha prazo.
- **Idempotente:** campo já limpo não gera ação; rodar de novo após um
  apply produz zero ações.
- **Tombstones sem PII:** cada apply pode anexar ao ledger JSONL
  ``{ts, collection, record_id, rule, fields}`` — nunca valores. O
  ledger serve à reaplicação pós-restore (política §5.3):
  ``--reapply-tombstones`` força a limpeza dos campos listados mesmo
  que o prazo ainda não tenha vencido no backup restaurado.
- **Relatório sem PII:** o relatório JSON lista coleção, id, regra,
  campos e datas — jamais o conteúdo dos campos.
- **``users`` nunca é alterado automaticamente:** o schema atual não
  tem campo de fim de vínculo; a regra R6 só sinaliza para revisão
  manual quando o registro traz ``vinculo_encerrado_em`` /
  ``link_ended_at`` / ``disabled_at`` vencido há 30+ dias. Desativar
  conta de autenticação é ato humano (offboarding), não desta rotina.

As collections de consentimento/pedido e ``users.link_ended_at``
entram no schema pela migration ``1798900000_lgpd9_retention_schema``
(#13); esta ferramenta já sabe purgá-las em export JSON/PocketBase,
mas aplicar a migration ou a purga em staging/produção segue gate
humano. Fora do alcance: operacional granular (ciclo do Plano de
Manejo + 12 meses, que exige agregação própria).

Uso típico (dry-run sobre export JSON)::

    python3 retention_purge.py --input export.json

Apply sobre cópia JSON + ledger::

    python3 retention_purge.py --input export.json --apply \\
        --output export-anonimizado.json --tombstones ledger.jsonl

Dry-run contra PocketBase (token de superuser via variável de
ambiente, nunca em argv)::

    PB_SUPERUSER_TOKEN=... python3 retention_purge.py \\
        --pb-url https://staging.exemplo --pb-token-env PB_SUPERUSER_TOKEN

Somente stdlib. Sem rede no modo JSON.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

TZ_LOCAL = ZoneInfo("America/Sao_Paulo")
MINIMIZED = "[minimizado]"

# Prazos aprovados (ata LGPD-4, 2026-12-19).
RESERVATION_PII_DAYS = 90
ARCHIVED_PLACE_DAYS = 365  # 12 meses
TEAM_LINK_DAYS = 30
BACKUP_ROTATION_DAYS = 30
CONSENT_EXPIRY_DAYS = 180
CONSENT_REVOCATION_HOURS = 24
SUBJECT_REQUEST_YEARS = 5

RESERVATION_TERMINAL = {"concluida", "concluída", "cancelada",
                        "completed", "cancelled", "canceled"}
RESERVATION_PII_FIELDS = ("guest_name", "contact_phone", "notes")
GROUP_PII_FIELDS = {"visits": ("group_name",),
                    "place_visits": ("group_name", "notes")}
PLACE_PII_FIELDS = ("owner_name", "contact_phone")
USER_LINK_END_FIELDS = ("vinculo_encerrado_em", "link_ended_at", "disabled_at")
BACKUP_SUFFIXES = (".zip", ".tar", ".tar.gz", ".tgz", ".gz", ".db", ".sqlite",
                   ".sqlite3", ".bak")

CONSENT_PII_FIELDS = ("contact", "interests")
SUBJECT_REQUEST_PII_FIELDS = ("request_summary", "response_summary",
                              "handler_user_id")

COLLECTIONS = ("reservations", "visits", "place_visits", "places", "users",
               "offer_subscribers", "data_subject_requests")


@dataclass
class Action:
    collection: str
    record_id: str
    rule: str
    fields: list[str]
    anchor: str | None = None
    due_since: str | None = None
    # Valores não-PII gravados junto da limpeza (ex.: status=expired,
    # anonymized_at). Nunca contém conteúdo de campo PII.
    updates: dict = field(default_factory=dict)

    def as_dict(self) -> dict:
        out = {"collection": self.collection, "id": self.record_id,
               "rule": self.rule, "fields": self.fields,
               "anchor": self.anchor, "due_since": self.due_since}
        if self.updates:
            out["updates"] = dict(self.updates)
        return out


@dataclass
class Plan:
    actions: list[Action] = field(default_factory=list)
    manual_review: list[dict] = field(default_factory=list)
    indeterminate: list[dict] = field(default_factory=list)
    already_clean: int = 0
    scanned: dict[str, int] = field(default_factory=dict)


def parse_dt(value: object) -> datetime | None:
    """Parseia datetime PocketBase/ISO; ``None`` se ausente/ilegível."""
    if not isinstance(value, str) or not value.strip():
        return None
    text = value.strip().replace("Z", "+00:00")
    if "T" not in text and " " in text:
        text = text.replace(" ", "T", 1)
    try:
        parsed = datetime.fromisoformat(text)
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)


def _dirty_fields(record: dict, fields: tuple[str, ...]) -> list[str]:
    """Campos ainda com conteúdo (vazio/marcador = já anonimizado)."""
    dirty = []
    for name in fields:
        value = record.get(name)
        if value is None:
            continue
        if isinstance(value, str) and value.strip() in ("", MINIMIZED):
            continue
        if isinstance(value, (list, tuple)) and not value:
            continue
        dirty.append(name)
    return dirty


def _plan_reservations(records: list[dict], now: datetime, plan: Plan) -> None:
    for rec in records:
        status = str(rec.get("status") or "").strip().lower()
        if status not in RESERVATION_TERMINAL:
            continue
        dirty = _dirty_fields(rec, RESERVATION_PII_FIELDS)
        if not dirty:
            plan.already_clean += 1
            continue
        # Check-out real quando existe; senão `updated` como proxy
        # conservador do cancelamento/conclusão (edição posterior só
        # adia a purga, nunca antecipa).
        anchor = parse_dt(rec.get("exit_time")) or parse_dt(rec.get("updated"))
        if anchor is None:
            plan.indeterminate.append(
                {"collection": "reservations", "id": rec.get("id"),
                 "rule": "R3", "reason": "sem exit_time/updated legível"})
            continue
        due = anchor + timedelta(days=RESERVATION_PII_DAYS)
        if now >= due:
            plan.actions.append(Action(
                "reservations", str(rec.get("id")), "R3", dirty,
                anchor.isoformat(), due.isoformat()))


def _plan_groups(collection: str, records: list[dict], now: datetime,
                 plan: Plan) -> None:
    fields = GROUP_PII_FIELDS[collection]
    today_local = now.astimezone(TZ_LOCAL).date()
    for rec in records:
        dirty = _dirty_fields(rec, fields)
        if not dirty:
            plan.already_clean += 1
            continue
        anchor = (parse_dt(rec.get("arrival_time"))
                  or parse_dt(rec.get("entry_time"))
                  or parse_dt(rec.get("created")))
        if anchor is None:
            plan.indeterminate.append(
                {"collection": collection, "id": rec.get("id"),
                 "rule": "R5", "reason": "sem arrival/entry/created legível"})
            continue
        if anchor.astimezone(TZ_LOCAL).date() < today_local:
            plan.actions.append(Action(
                collection, str(rec.get("id")), "R5", dirty,
                anchor.isoformat(),
                anchor.astimezone(TZ_LOCAL).date().isoformat()))


def _plan_places(records: list[dict], now: datetime, plan: Plan) -> None:
    for rec in records:
        if str(rec.get("status") or "").strip().lower() != "archived":
            continue
        dirty = _dirty_fields(rec, PLACE_PII_FIELDS)
        if not dirty:
            plan.already_clean += 1
            continue
        # Sem `archived_at` no schema: `updated` é o proxy conservador
        # do arquivamento (qualquer edição adia a minimização).
        anchor = parse_dt(rec.get("archived_at")) or parse_dt(rec.get("updated"))
        if anchor is None:
            plan.indeterminate.append(
                {"collection": "places", "id": rec.get("id"), "rule": "R4",
                 "reason": "sem archived_at/updated legível"})
            continue
        due = anchor + timedelta(days=ARCHIVED_PLACE_DAYS)
        if now >= due:
            plan.actions.append(Action(
                "places", str(rec.get("id")), "R4", dirty,
                anchor.isoformat(), due.isoformat()))


def _plan_users(records: list[dict], now: datetime, plan: Plan) -> None:
    """R6 é só sinalização: conta de equipe nunca é alterada aqui."""
    for rec in records:
        anchor = None
        for name in USER_LINK_END_FIELDS:
            anchor = parse_dt(rec.get(name))
            if anchor is not None:
                break
        if anchor is None:
            continue  # sem fim de vínculo registrado: nada a sinalizar
        due = anchor + timedelta(days=TEAM_LINK_DAYS)
        if now >= due:
            plan.manual_review.append(
                {"collection": "users", "id": rec.get("id"), "rule": "R6",
                 "anchor": anchor.isoformat(), "due_since": due.isoformat(),
                 "reason": "vínculo encerrado há 30+ dias; desativação/"
                           "anonimização da conta é ato manual de "
                           "offboarding"})


def _add_years(moment: datetime, years: int) -> datetime:
    try:
        return moment.replace(year=moment.year + years)
    except ValueError:  # 29/02 -> 28/02 no ano de destino
        return moment.replace(year=moment.year + years, day=28)


def _plan_offer_subscribers(records: list[dict], now: datetime,
                            plan: Plan) -> None:
    """Consentimento de ofertas: 180d sem interação; revogação em 24h.

    Revogado tem precedência: com ``opt_out_at`` legível, o contato só
    pode permanecer até ``opt_out_at + 24h`` (teto de efetivação);
    depois vira tombstone (``contact``/``interests`` limpos,
    ``status=revoked``). Ativo expira em ``consent_expires_at`` quando
    gravado, senão ``last_interaction_at``/``opt_in_at`` + 180 dias.
    """
    for rec in records:
        dirty = _dirty_fields(rec, CONSENT_PII_FIELDS)
        if not dirty:
            plan.already_clean += 1
            continue
        opt_out = parse_dt(rec.get("opt_out_at"))
        status = str(rec.get("status") or "").strip().lower()
        if opt_out is not None or status == "revoked":
            if opt_out is None:
                plan.indeterminate.append(
                    {"collection": "offer_subscribers",
                     "id": rec.get("id"), "rule": "CONSENT_REVOCATION_24H",
                     "reason": "status revoked sem opt_out_at legível"})
                continue
            due = opt_out + timedelta(hours=CONSENT_REVOCATION_HOURS)
            if now >= due:
                fields = dirty + [f for f in ("status", "anonymized_at")
                                  if f not in dirty]
                plan.actions.append(Action(
                    "offer_subscribers", str(rec.get("id")),
                    "CONSENT_REVOCATION_24H", fields,
                    opt_out.isoformat(), due.isoformat(),
                    updates={"status": "revoked",
                             "anonymized_at": now.isoformat()}))
            continue
        anchor = (parse_dt(rec.get("last_interaction_at"))
                  or parse_dt(rec.get("opt_in_at")))
        due = parse_dt(rec.get("consent_expires_at"))
        if due is None and anchor is not None:
            due = anchor + timedelta(days=CONSENT_EXPIRY_DAYS)
        if due is None:
            plan.indeterminate.append(
                {"collection": "offer_subscribers", "id": rec.get("id"),
                 "rule": "CONSENT_180D",
                 "reason": "sem consent_expires_at/last_interaction_at/"
                           "opt_in_at legível"})
            continue
        if now >= due:
            fields = dirty + [f for f in ("status", "anonymized_at")
                              if f not in dirty]
            plan.actions.append(Action(
                "offer_subscribers", str(rec.get("id")), "CONSENT_180D",
                fields, (anchor or due).isoformat(), due.isoformat(),
                updates={"status": "expired",
                         "anonymized_at": now.isoformat()}))


def _plan_subject_requests(records: list[dict], now: datetime,
                           plan: Plan) -> None:
    """R11: pedido de titular por 5 anos; depois só o fato permanece."""
    for rec in records:
        dirty = _dirty_fields(rec, SUBJECT_REQUEST_PII_FIELDS)
        if not dirty:
            plan.already_clean += 1
            continue
        received = parse_dt(rec.get("received_at"))
        due = parse_dt(rec.get("retention_until"))
        if due is None and received is not None:
            due = _add_years(received, SUBJECT_REQUEST_YEARS)
        if due is None:
            plan.indeterminate.append(
                {"collection": "data_subject_requests",
                 "id": rec.get("id"), "rule": "R11",
                 "reason": "sem retention_until/received_at legível"})
            continue
        if now >= due:
            fields = dirty + (["anonymized_at"]
                              if "anonymized_at" not in dirty else [])
            plan.actions.append(Action(
                "data_subject_requests", str(rec.get("id")), "R11", fields,
                (received or due).isoformat(), due.isoformat(),
                updates={"anonymized_at": now.isoformat()}))


def build_plan(data: dict[str, list[dict]], now: datetime) -> Plan:
    plan = Plan()
    for collection in COLLECTIONS:
        records = data.get(collection) or []
        plan.scanned[collection] = len(records)
    _plan_reservations(data.get("reservations") or [], now, plan)
    _plan_groups("visits", data.get("visits") or [], now, plan)
    _plan_groups("place_visits", data.get("place_visits") or [], now, plan)
    _plan_places(data.get("places") or [], now, plan)
    _plan_users(data.get("users") or [], now, plan)
    _plan_offer_subscribers(data.get("offer_subscribers") or [], now, plan)
    _plan_subject_requests(data.get("data_subject_requests") or [], now, plan)
    return plan


def _target_value(action: Action, name: str):
    if name in action.updates:
        return action.updates[name]
    if name == "owner_name":
        return MINIMIZED
    if name == "interests":
        return []
    return ""


def apply_actions_to_data(data: dict[str, list[dict]],
                          actions: list[Action]) -> int:
    """Sobrescreve os campos PII no dict (modo JSON). Retorna nº de campos."""
    by_id = {c: {str(r.get("id")): r for r in (data.get(c) or [])}
             for c in COLLECTIONS}
    changed = 0
    for action in actions:
        record = by_id.get(action.collection, {}).get(action.record_id)
        if record is None:
            continue
        for name in action.fields:
            record[name] = _target_value(action, name)
            changed += 1
    return changed


def load_tombstones(path: Path) -> list[dict]:
    entries = []
    if not path.is_file():
        return entries
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line:
            entries.append(json.loads(line))
    return entries


def tombstone_actions(entries: list[dict],
                      data: dict[str, list[dict]]) -> list[Action]:
    """Ações de reaplicação pós-restore (política §5.3), sem PII."""
    actions: list[Action] = []
    seen: set[tuple[str, str, str]] = set()
    for entry in entries:
        collection = entry.get("collection")
        record_id = str(entry.get("record_id"))
        fields = [f for f in entry.get("fields") or [] if isinstance(f, str)]
        if collection not in COLLECTIONS or not fields:
            continue
        key = (collection, record_id, ",".join(sorted(fields)))
        if key in seen:
            continue
        seen.add(key)
        record = next((r for r in data.get(collection) or []
                       if str(r.get("id")) == record_id), None)
        if record is None:
            continue
        updates = entry.get("updates") if isinstance(
            entry.get("updates"), dict) else {}
        probe = Action(collection, record_id, "TOMBSTONE", fields,
                       updates=dict(updates))
        dirty = [f for f in fields
                 if record.get(f) != _target_value(probe, f)
                 and not (f not in updates
                          and f not in _dirty_fields(record, (f,)))]
        if dirty:
            actions.append(Action(collection, record_id, "TOMBSTONE", dirty,
                                  updates={k: v for k, v in updates.items()
                                           if k in dirty}))
    return actions


def append_tombstones(path: Path, actions: list[Action], now: datetime) -> int:
    existing = {(e.get("collection"), str(e.get("record_id")), e.get("rule"),
                 ",".join(sorted(e.get("fields") or [])))
                for e in load_tombstones(path)}
    appended = 0
    with path.open("a", encoding="utf-8") as fh:
        for action in actions:
            if action.rule == "TOMBSTONE":
                continue  # reaplicação não gera tombstone novo
            key = (action.collection, action.record_id, action.rule,
                   ",".join(sorted(action.fields)))
            if key in existing:
                continue
            entry = {"ts": now.isoformat(), "collection": action.collection,
                     "record_id": action.record_id, "rule": action.rule,
                     "fields": action.fields}
            if action.updates:
                entry["updates"] = dict(action.updates)
            fh.write(json.dumps(entry, ensure_ascii=False) + "\n")
            existing.add(key)
            appended += 1
    return appended


def plan_backups(directory: Path, now: datetime) -> list[dict]:
    """Arquivos regulares de backup com mtime além da rotação de 30 dias."""
    expired = []
    cutoff = now - timedelta(days=BACKUP_ROTATION_DAYS)
    for entry in sorted(directory.iterdir()):
        if entry.is_symlink() or not entry.is_file():
            continue
        if not entry.name.lower().endswith(BACKUP_SUFFIXES):
            continue
        mtime = datetime.fromtimestamp(entry.stat().st_mtime,
                                       tz=timezone.utc)
        if mtime < cutoff:
            expired.append({"path": str(entry), "mtime": mtime.isoformat(),
                            "rule": "R10"})
    return expired


# ---------------------------------------------------------------- PocketBase

def _pb_request(url: str, token: str, method: str = "GET",
                payload: dict | None = None) -> dict:
    body = json.dumps(payload).encode() if payload is not None else None
    request = urllib.request.Request(
        url, data=body, method=method,
        headers={"Authorization": f"Bearer {token}",
                 "Content-Type": "application/json"})
    with urllib.request.urlopen(request, timeout=30) as response:
        raw = response.read()
    return json.loads(raw) if raw else {}


def pb_fetch_all(base_url: str, token: str) -> dict[str, list[dict]]:
    data: dict[str, list[dict]] = {}
    for collection in COLLECTIONS:
        items: list[dict] = []
        page = 1
        while True:
            query = urllib.parse.urlencode(
                {"page": page, "perPage": 200, "skipTotal": "true"})
            url = (f"{base_url.rstrip('/')}/api/collections/"
                   f"{collection}/records?{query}")
            payload = _pb_request(url, token)
            batch = payload.get("items") or []
            items.extend(batch)
            if len(batch) < 200:
                break
            page += 1
        data[collection] = items
    return data


def pb_apply(base_url: str, token: str, actions: list[Action]) -> int:
    applied = 0
    for action in actions:
        patch = {name: _target_value(action, name)
                 for name in action.fields}
        url = (f"{base_url.rstrip('/')}/api/collections/"
               f"{action.collection}/records/"
               f"{urllib.parse.quote(action.record_id, safe='')}")
        _pb_request(url, token, method="PATCH", payload=patch)
        applied += 1
    return applied


# ----------------------------------------------------------------------- CLI

def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Purga/anonimização de retenção LGPD (#13). "
                    "Dry-run por padrão; --apply é explícito.")
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--input", type=Path,
                        help="JSON {collection: [registros]} (export)")
    source.add_argument("--pb-url",
                        help="base do PocketBase (ex.: staging)")
    parser.add_argument("--pb-token-env", default="PB_SUPERUSER_TOKEN",
                        help="nome da variável de ambiente com o token "
                             "de superuser (nunca o valor em argv)")
    parser.add_argument("--apply", action="store_true",
                        help="executa a anonimização (padrão: dry-run)")
    parser.add_argument("--confirm-apply", action="store_true",
                        help="segunda confirmação exigida para apply em "
                             "PocketBase/backups")
    parser.add_argument("--output", type=Path,
                        help="JSON de saída do apply (modo --input); "
                             "deve ser distinto da entrada")
    parser.add_argument("--tombstones", type=Path,
                        help="ledger JSONL de tombstones (append no apply)")
    parser.add_argument("--reapply-tombstones", type=Path,
                        help="ledger a reaplicar (pós-restore, §5.3)")
    parser.add_argument("--backups-dir", type=Path,
                        help="diretório de backups p/ rotação R10 (30d)")
    parser.add_argument("--now",
                        help="instante de referência ISO (testes/auditoria)")
    args = parser.parse_args(argv)

    now = parse_dt(args.now) if args.now else datetime.now(timezone.utc)
    if now is None:
        parser.error("--now ilegível")

    if args.input:
        if args.apply:
            if args.output is None:
                parser.error("--apply em modo JSON exige --output")
            if args.output.resolve() == args.input.resolve():
                parser.error("--output deve ser distinto de --input "
                             "(entrada nunca é sobrescrita)")
        data = json.loads(args.input.read_text(encoding="utf-8"))
        if not isinstance(data, dict):
            parser.error("--input deve ser objeto {collection: [registros]}")
    else:
        token = os.environ.get(args.pb_token_env, "")
        if not token:
            parser.error(f"variável {args.pb_token_env} vazia/ausente")
        if args.apply and not args.confirm_apply:
            parser.error("apply em PocketBase exige --apply --confirm-apply")
        try:
            data = pb_fetch_all(args.pb_url, token)
        except (urllib.error.URLError, TimeoutError) as exc:
            print(json.dumps({"error": f"PocketBase inacessível: {exc}"}),
                  file=sys.stderr)
            return 2

    plan = build_plan(data, now)
    actions = list(plan.actions)
    if args.reapply_tombstones:
        known = {(a.collection, a.record_id) for a in actions}
        for extra in tombstone_actions(
                load_tombstones(args.reapply_tombstones), data):
            if (extra.collection, extra.record_id) not in known:
                actions.append(extra)

    backups_expired: list[dict] = []
    if args.backups_dir:
        if not args.backups_dir.is_dir():
            parser.error("--backups-dir não é diretório existente")
        if args.apply and not args.confirm_apply:
            parser.error("expirar backups exige --apply --confirm-apply")
        backups_expired = plan_backups(args.backups_dir, now)

    report: dict = {
        "mode": "apply" if args.apply else "dry-run",
        "now": now.isoformat(),
        "scanned": plan.scanned,
        "actions": [a.as_dict() for a in actions],
        "manual_review": plan.manual_review,
        "indeterminate": plan.indeterminate,
        "already_clean": plan.already_clean,
        "backups_expired": backups_expired,
    }

    if args.apply:
        if args.input:
            changed = apply_actions_to_data(data, actions)
            args.output.write_text(
                json.dumps(data, ensure_ascii=False, indent=2) + "\n",
                encoding="utf-8")
            report["fields_anonymized"] = changed
            report["output"] = str(args.output)
        else:
            report["records_patched"] = pb_apply(args.pb_url, token, actions)
        if args.tombstones:
            report["tombstones_appended"] = append_tombstones(
                args.tombstones, actions, now)
        removed = []
        for item in backups_expired:
            Path(item["path"]).unlink()
            removed.append(item["path"])
        if removed:
            report["backups_removed"] = removed

    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
