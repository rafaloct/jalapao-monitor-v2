#!/usr/bin/env python3
"""Verificador puro (stdlib) de pacote de export de pesquisa — epic #11.

Implementa a verificação pelo receptor descrita em
``docs/contracts/research-export.md`` (§5–§10) usando as classificações de
``docs/contracts/data-dictionary.md`` (§1, §7):

- ``manifest.json`` presente na raiz do pacote (diretório ou ``.zip``),
  com todos os campos do ``export_manifest`` (§6);
- hashes: ``files[].sha256``/``bytes``/``rows`` conferem com os bytes em
  ``data/**`` e ``dataset_hash`` é recomputado pela regra do §7;
- versões declaradas e coerentes: ``spec_version``, ``dict_version``
  (``transform`` × ``lineage``), ``view_version`` por arquivo ×
  ``lineage.view_versions`` e ``schema_versions`` do lineage — todas SemVer;
- minimização: nenhuma coluna ``suprimir``/``pii``/``admin`` do dicionário
  nos CSVs, nenhum pseudônimo em ``grain=aggregate``, sal/mapa de
  pseudonimização nunca dentro do pacote (§9) e varredura determinística
  de padrões de PII (e-mail, CPF, telefone formatado) sem ecoar o valor;
- qualidade como pré-condição (§10): ``overall``/``summary.overall`` em
  ``failing`` ou ``insufficient`` **bloqueia** — pacote assim não deveria
  ter sido emitido e não deve ser consumido;
- ``k_min`` declarado é obrigatório (``transform.k_min_applied`` +
  ``k_min_source``), mas o verificador **não inventa limiar**: o candidato
  ``k_min >= 5`` é lacuna D1 (dicionário §1 regra 3), então nenhum valor
  mínimo é assumido como aprovado. ``candidate_pending_D1`` gera aviso,
  não bloqueio; quando o produtor declara uma coluna ``cell_count``, ela
  é conferida contra o ``k_min`` **declarado no manifesto**.

Uso::

    python3 tooling/research_export/verify_export.py <pacote> [--json]

Saída: ``0`` = pacote íntegro e consumível; ``1`` = achados bloqueantes
(listados com código estável); ``2`` = erro de uso (argparse).

Limites honestos: o verificador confere o pacote entregue, não reproduz a
geração (sem sal nem série de origem — §7 regra 5 é da origem), não decide
o ``k_min`` definitivo (D1) e não certifica o dado — declara a evidência
do manifesto para o consumidor decidir (research-export §10).
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import re
import sys
import zipfile
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
from pathlib import Path, PurePosixPath

# Visões exportáveis e arquivo fixo por visão (research-export §2).
VIEW_FILES = {
    "research.flow_place_day": "data/flow_place_day.csv",
    "research.origin": "data/origin.csv",
    "research.reservation": "data/reservation.csv",
    "research.environment": "data/environment.csv",
    "research.limits": "data/limits.csv",
    "research.revenue": "data/revenue.csv",
    "research.sessions": "data/sessions.csv",
}
FILE_VIEWS = {path: view for view, path in VIEW_FILES.items()}

ROLES_WITH_EXPORT = {"pesquisador", "coordenador", "admin"}  # §4 / matriz §3
REQUIRED_RESTRICTIONS = {"research_only", "no_reidentification", "no_external_linkage"}
INPUT_MODES = {"canonical", "legacy", "mixed"}
SOURCE_BY_INPUT_MODE = {
    "canonical": "canonical_events",
    "legacy": "legacy_collections",
    "mixed": "mixed",
}
K_MIN_SOURCES = {"approved", "candidate_pending_D1"}
TECHNIQUES = {"manter", "agregar", "generalizar", "pseudonimizar", "suprimir", "texto livre"}
QUALITY_OVERALLS = {"healthy", "attention", "failing", "insufficient"}
GATE_BY_OVERALL = {"healthy": "pass", "attention": "pass_with_warnings"}

# Colunas que nunca entram na visão pesquisa: campos `suprimir`, `pii`,
# `pii`-adjacentes de supressão default e `admin` do dicionário
# (§3–§7.1). A comparação usa o nome normalizado (minúsculas, sufixo após
# o último ponto) e também variantes com prefixo/sufixo separados por "_"
# (ex.: `visit_notes`, `contact_email`).
FORBIDDEN_COLUMNS = {
    # pii (dicionário §7.1)
    "guest_name", "contact_phone", "owner_name", "group_name", "email",
    "avatar", "phone", "telefone", "celular", "whatsapp", "cpf", "rg",
    "passport", "passaporte", "birth_date", "date_of_birth", "address",
    "endereco",
    # pii-adjacentes / texto livre com supressão default (§1, §7.1)
    "notes", "group_label", "ticket_label", "void_reason", "rationale",
    "detail", "reason", "instrument_ref", "responsible_ref",
    # suprimir operacional / proveniência (§3–§5, §7.2)
    "actor_id", "device_id", "tablet_id", "created_by_tablet_id",
    "approved_by_user_id", "approved_at", "idempotency_key",
    "receipt_number", "verify_code", "printer_ref", "print_ref",
    "photo_ids", "camera_ref", "verified_by", "closed_by", "responsible",
    "owner",
    # admin: credenciais e ciclo de pareamento (§3.5, §5.9)
    "password", "senha", "secret", "token", "token_ref", "api_key",
    "private_key", "credential", "credentials", "pairing_code",
    "pairing_status", "pair_generation", "token_rotation_seq", "serial",
    "make_model",
}
# Nomes qualificados cujo sufixo sozinho é ambíguo (ex.: `places.name` é
# `manter`, `users.name` é `suprimir`).
FORBIDDEN_QUALIFIED = {"users.name", "users.email", "users.avatar"}

# Colunas pseudonimizadas (dicionário §1 regra 2): só existem com
# `grain=linked`; em `aggregate` nenhum pseudônimo é emitido (§9.4).
PSEUDONYM_COLUMNS = {
    "id", "group_id", "group_ref", "visit_ref", "session_id",
    "payment_ref", "event_id", "entity_id", "receipt_id",
    "observation_id", "linked_ref", "agency_ref", "voucher_ref",
    "reservation_ref", "decision_ref", "evidence_ref", "informed_by",
}

# Chaves que jamais podem estar no manifesto: o sal e o mapa de resolução
# ficam no backend (research-export §9 regras 2–3).
FORBIDDEN_MANIFEST_KEYS = {
    "salt", "pseudonym_salt", "salt_value", "pseudonym_map",
    "ref_map", "mapping",
}

SEMVER_RE = re.compile(
    r"^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)"
    r"(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)"
    r"(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?"
    r"(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$"
)
SHA256_RE = re.compile(r"^[0-9a-f]{64}$")
EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
CPF_FORMATTED_RE = re.compile(r"\b\d{3}\.\d{3}\.\d{3}-\d{2}\b")
PHONE_FORMATTED_RE = re.compile(
    r"(?:\+55[\s-]?)?\(\d{2}\)\s?9?\d{4}-\d{4}|\+\d{2}\s\d{2}\s9?\d{4}-\d{4}"
)


@dataclass
class VerificationResult:
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)

    @property
    def ok(self) -> bool:
        return not self.errors

    def error(self, code: str, message: str) -> None:
        self.errors.append(f"[{code}] {message}")

    def warn(self, code: str, message: str) -> None:
        self.warnings.append(f"[{code}] {message}")

    def to_dict(self) -> dict:
        return {"ok": self.ok, "errors": self.errors, "warnings": self.warnings}


def _is_int(value: object) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _is_semver(value: object) -> bool:
    return isinstance(value, str) and bool(SEMVER_RE.match(value))


def _parse_rfc3339_utc(value: object) -> datetime | None:
    if not isinstance(value, str) or not value.endswith("Z"):
        return None
    try:
        parsed = datetime.fromisoformat(value[:-1] + "+00:00")
    except ValueError:
        return None
    return parsed.astimezone(timezone.utc)


def _normalize_column(raw: str) -> str:
    name = raw.strip().lower().replace("-", "_").replace(" ", "_")
    return name.rsplit(".", 1)[-1]


def _is_forbidden_column(raw: str) -> bool:
    qualified = raw.strip().lower().replace("-", "_").replace(" ", "_")
    if qualified in FORBIDDEN_QUALIFIED:
        return True
    name = _normalize_column(raw)
    if name in FORBIDDEN_COLUMNS:
        return True
    return any(
        name.startswith(f"{f}_") or name.endswith(f"_{f}")
        for f in FORBIDDEN_COLUMNS
    )


def _cpf_checksum_ok(digits: str) -> bool:
    if len(digits) != 11 or digits == digits[0] * 11:
        return False
    for size in (9, 10):
        total = sum(int(digits[i]) * (size + 1 - i) for i in range(size))
        check = (total * 10) % 11
        if check == 10:
            check = 0
        if check != int(digits[size]):
            return False
    return True


def _pii_pattern_kind(cell: str) -> str | None:
    """Padrões determinísticos do detector (§3.6 de data-quality).

    Retorna só o tipo do padrão — o valor nunca é copiado para o achado.
    """
    if EMAIL_RE.search(cell):
        return "e-mail"
    if CPF_FORMATTED_RE.search(cell):
        return "CPF formatado"
    stripped = cell.strip()
    if re.fullmatch(r"\d{11}", stripped) and _cpf_checksum_ok(stripped):
        return "CPF"
    if PHONE_FORMATTED_RE.search(cell):
        return "telefone formatado"
    return None


def _load_package(path: Path, result: VerificationResult) -> dict[str, bytes] | None:
    """Lê o pacote (diretório ou .zip) como {caminho_posix: bytes}."""
    if path.is_file() and path.name == "manifest.json":
        path = path.parent
    if path.is_dir():
        entries: dict[str, bytes] = {}
        for item in sorted(path.rglob("*")):
            rel = item.relative_to(path).as_posix()
            if item.is_symlink():
                result.error("SYMLINK_NOT_ALLOWED", f"link simbólico no pacote: {rel}")
                continue
            if item.is_dir():
                if rel != "data":
                    result.error("UNEXPECTED_FILE", f"diretório fora do layout §5: {rel}/")
                continue
            entries[rel] = item.read_bytes()
        return entries
    if path.is_file() and zipfile.is_zipfile(path):
        entries = {}
        with zipfile.ZipFile(path) as archive:
            for info in archive.infolist():
                name = info.filename
                if info.is_dir():
                    continue
                pure = PurePosixPath(name)
                if pure.is_absolute() or ".." in pure.parts:
                    result.error("UNEXPECTED_FILE", f"entrada insegura no zip: {name}")
                    continue
                if name in entries:
                    result.error("UNEXPECTED_FILE", f"entrada duplicada no zip: {name}")
                    continue
                entries[name] = archive.read(info)
        return entries
    result.error(
        "PACKAGE_NOT_FOUND",
        f"pacote não é diretório nem .zip legível: {path}",
    )
    return None


def _require_fields(
    result: VerificationResult, obj: dict, fields: list[str], where: str
) -> None:
    for name in fields:
        if name not in obj:
            result.error("MISSING_FIELD", f"{where}.{name} ausente (obrigatório)")


def _check_semver(result: VerificationResult, value: object, where: str) -> None:
    if not _is_semver(value):
        result.error("VERSION_INVALID", f"{where} não é SemVer válido: {value!r}")


def _check_quality_summary(
    result: VerificationResult, summary: object, where: str
) -> str | None:
    """Valida um `summary` de data_quality_report; retorna o overall."""
    if summary is None:
        return None
    if not isinstance(summary, dict):
        result.error("INVALID_FIELD", f"{where} deve ser objeto")
        return None
    overall = summary.get("overall")
    if overall is not None:
        if overall not in QUALITY_OVERALLS:
            result.error("INVALID_FIELD", f"{where}.overall inválido: {overall!r}")
            overall = None
        elif overall == "failing":
            result.error(
                "QUALITY_FAILING",
                f"{where}.overall=failing bloqueia o export "
                "(research-export §10); pacote não deve ser consumido",
            )
        elif overall == "insufficient":
            result.error(
                "INSUFFICIENT_DATA",
                f"{where}.overall=insufficient bloqueia o export "
                "(research-export §10); janela sem base de conclusão",
            )
    fail_count = summary.get("fail")
    if _is_int(fail_count) and fail_count > 0 and overall in ("healthy", "attention"):
        result.error(
            "QUALITY_FAILING",
            f"{where} declara fail={fail_count} mas overall={overall} "
            "(data-quality §5: ≥1 fail ⇒ overall=failing)",
        )
    for key in ("pass", "warn", "fail", "insufficient_data", "not_computable"):
        if key in summary and not (_is_int(summary[key]) and summary[key] >= 0):
            result.error("INVALID_FIELD", f"{where}.{key} deve ser inteiro ≥ 0")
    return overall if isinstance(overall, str) else None


def _scan_manifest_keys(
    result: VerificationResult, node: object, where: str = "manifest"
) -> None:
    if isinstance(node, dict):
        for key, value in node.items():
            normalized = _normalize_column(str(key))
            if normalized in FORBIDDEN_MANIFEST_KEYS:
                result.error(
                    "SALT_IN_PACKAGE",
                    f"{where}.{key}: sal/mapa de pseudonimização nunca entra "
                    "no pacote (research-export §9)",
                )
            elif _is_forbidden_column(str(key)):
                result.error(
                    "FORBIDDEN_FIELD",
                    f"{where}.{key}: campo suprimir/pii/admin no manifesto "
                    "(dicionário §7.1; caso N4)",
                )
            _scan_manifest_keys(result, value, f"{where}.{key}")
    elif isinstance(node, list):
        for index, value in enumerate(node):
            _scan_manifest_keys(result, value, f"{where}[{index}]")


def _scan_request_values(result: VerificationResult, node: object) -> None:
    """Pedido citando campo suprimir/pii/admin = PII_FIELD_REQUESTED (§11)."""
    if isinstance(node, dict):
        for value in node.values():
            _scan_request_values(result, value)
    elif isinstance(node, list):
        for value in node:
            _scan_request_values(result, value)
    elif isinstance(node, str) and _is_forbidden_column(node):
        result.error(
            "PII_FIELD_REQUESTED",
            f"request cita campo suprimir/pii/admin: {node!r} (N4, §11)",
        )


def verify_package(path: str | Path) -> VerificationResult:
    """Verifica um pacote de export de pesquisa. Função pura de leitura."""
    result = VerificationResult()
    entries = _load_package(Path(path), result)
    if entries is None:
        return result

    # --- layout (§5): manifest.json + README.txt + data/<visão>.csv ---
    if "manifest.json" not in entries:
        result.error(
            "MANIFEST_MISSING",
            "manifest.json ausente na raiz — CSV solto não é export de "
            "pesquisa (research-export §1 regra 2)",
        )
        return result
    if "README.txt" not in entries:
        result.error("README_MISSING", "README.txt ausente (layout §5)")
    elif not entries["README.txt"].strip():
        result.error("README_MISSING", "README.txt vazio (layout §5)")

    try:
        manifest = json.loads(entries["manifest.json"].decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        result.error("MANIFEST_INVALID_JSON", f"manifest.json ilegível: {exc}")
        return result
    if not isinstance(manifest, dict):
        result.error("MANIFEST_NOT_OBJECT", "manifest.json deve ser um objeto JSON")
        return result

    _scan_manifest_keys(result, manifest)
    _require_fields(
        result,
        manifest,
        ["export_id", "spec_version", "generated_at", "request", "scope",
         "transform", "lineage", "files", "dataset_hash", "restrictions"],
        "manifest",
    )

    export_id = manifest.get("export_id")
    if not (isinstance(export_id, str) and re.fullmatch(r"exp_[A-Za-z0-9_-]+", export_id)):
        result.error("INVALID_FIELD", f"export_id deve ser exp_*: {export_id!r}")
    _check_semver(result, manifest.get("spec_version"), "spec_version")
    if _parse_rfc3339_utc(manifest.get("generated_at")) is None:
        result.error(
            "INVALID_FIELD",
            f"generated_at deve ser RFC 3339 UTC: {manifest.get('generated_at')!r}",
        )
    restrictions = manifest.get("restrictions")
    if not isinstance(restrictions, list) or not REQUIRED_RESTRICTIONS.issubset(
        set(restrictions)
    ):
        result.error(
            "RESTRICTIONS_MISSING",
            "restrictions deve conter research_only, no_reidentification e "
            "no_external_linkage (§6)",
        )
    # summary ecoado no topo do manifesto, quando presente (§10).
    _check_quality_summary(result, manifest.get("summary"), "manifest.summary")

    request = manifest.get("request") if isinstance(manifest.get("request"), dict) else {}
    if not isinstance(manifest.get("request"), dict):
        result.error("INVALID_FIELD", "request deve ser objeto (§3/§6)")
    scope = manifest.get("scope") if isinstance(manifest.get("scope"), dict) else {}
    if not isinstance(manifest.get("scope"), dict):
        result.error("INVALID_FIELD", "scope deve ser objeto (§6)")
    transform = (
        manifest.get("transform") if isinstance(manifest.get("transform"), dict) else {}
    )
    if not isinstance(manifest.get("transform"), dict):
        result.error("INVALID_FIELD", "transform deve ser objeto (§6/§9)")
    lineage = manifest.get("lineage") if isinstance(manifest.get("lineage"), dict) else {}
    if not isinstance(manifest.get("lineage"), dict):
        result.error("INVALID_FIELD", "lineage deve ser objeto (§8)")

    grain = _check_request(result, request)
    input_mode = _check_scope(result, scope, request)
    k_min = _check_transform(result, transform, grain)
    _check_lineage(result, lineage, transform, input_mode, request)
    _check_files(result, manifest, entries, grain, k_min, request, lineage)
    return result


def _check_request(result: VerificationResult, request: dict) -> str:
    _require_fields(
        result, request,
        ["request_id", "requested_by_role", "place_ids", "grain", "quality_window"],
        "request",
    )
    _scan_request_values(result, request)
    request_id = request.get("request_id")
    if not (isinstance(request_id, str) and re.fullmatch(r"exr_[A-Za-z0-9_-]+", request_id)):
        result.error("INVALID_FIELD", f"request.request_id deve ser exr_*: {request_id!r}")
    role = request.get("requested_by_role")
    if role not in ROLES_WITH_EXPORT:
        result.error(
            "ROLE_NO_EXPORT",
            f"requested_by_role={role!r} sem E na linha de exportação de "
            "pesquisa (matriz §3; §4/§11)",
        )
    grain = request.get("grain")
    if grain not in ("aggregate", "linked"):
        result.error("INVALID_FIELD", f"request.grain inválido: {grain!r}")
        grain = "aggregate"
    if grain == "linked":
        purpose = request.get("purpose")
        if not (isinstance(purpose, str) and purpose.strip()):
            result.error(
                "GRAIN_NEEDS_PURPOSE",
                "grain=linked exige purpose declarado (§3/§11)",
            )
    if request.get("quality_window") not in ("strict", "latest"):
        result.error(
            "INVALID_FIELD",
            f"request.quality_window inválido: {request.get('quality_window')!r}",
        )
    if "period" not in request and "civil_dates" not in request:
        result.error(
            "MISSING_FIELD",
            "request.period ou request.civil_dates obrigatório (§3)",
        )
    views = request.get("views")
    if views is not None:
        if not isinstance(views, list) or not views:
            result.error("INVALID_FIELD", "request.views deve ser lista não vazia (§3)")
        else:
            for view in views:
                if view not in VIEW_FILES:
                    result.error("INVALID_FIELD", f"request.views desconhecida: {view!r}")
    place_ids = request.get("place_ids")
    if not isinstance(place_ids, list) or not all(
        isinstance(p, str) and p for p in place_ids or []
    ):
        result.error("INVALID_FIELD", "request.place_ids deve ser lista de strings (§3)")
    return grain


def _civil_window(civil_dates: object) -> tuple[datetime, datetime] | None:
    """Janela UTC de civil_dates: meia-noite BRT = 03:00 UTC (§1 regra 5).

    Aceita o objeto {from,to} do exemplo §15 e a lista [{date}] da
    tabela §3; `to` civil é inclusivo, o fim UTC é exclusivo (dia
    seguinte), como no exemplo.
    """
    try:
        if isinstance(civil_dates, dict):
            first = date.fromisoformat(civil_dates["from"])
            last = date.fromisoformat(civil_dates["to"])
        elif isinstance(civil_dates, list) and civil_dates:
            days = sorted(date.fromisoformat(item["date"]) for item in civil_dates)
            first, last = days[0], days[-1]
        else:
            return None
    except (KeyError, TypeError, ValueError):
        return None
    if last < first:
        return None
    start = datetime(first.year, first.month, first.day, 3, tzinfo=timezone.utc)
    end_day = last + timedelta(days=1)
    end = datetime(end_day.year, end_day.month, end_day.day, 3, tzinfo=timezone.utc)
    return start, end


def _check_scope(
    result: VerificationResult, scope: dict, request: dict
) -> str | None:
    _require_fields(
        result, scope, ["period", "place_ids", "input_mode", "record_counts"], "scope"
    )
    period = scope.get("period") if isinstance(scope.get("period"), dict) else {}
    start = _parse_rfc3339_utc(period.get("from"))
    end = _parse_rfc3339_utc(period.get("to"))
    if start is None or end is None or start >= end:
        result.error(
            "PERIOD_INVALID",
            f"scope.period deve ser {{from,to}} RFC 3339 UTC com from<to: {period!r}",
        )
        start = end = None

    if "civil_dates" in request:
        if scope.get("civil_tz") != "America/Sao_Paulo":
            result.error(
                "INVALID_FIELD",
                "scope.civil_tz deve ser America/Sao_Paulo em pedido civil (§6)",
            )
        window = _civil_window(request.get("civil_dates"))
        if window is None:
            result.error(
                "PERIOD_INVALID",
                f"request.civil_dates malformada: {request.get('civil_dates')!r}",
            )
        elif start is not None and (start, end) != window:
            result.error(
                "PERIOD_INVALID",
                "scope.period não corresponde a civil_dates convertida "
                "(meia-noite BRT = 03:00 UTC; §1 regra 5)",
            )
    elif isinstance(request.get("period"), dict) and start is not None:
        req_start = _parse_rfc3339_utc(request["period"].get("from"))
        req_end = _parse_rfc3339_utc(request["period"].get("to"))
        if (req_start, req_end) != (start, end):
            result.error(
                "PERIOD_INVALID",
                "scope.period diverge do request.period ecoado (§6)",
            )

    place_ids = scope.get("place_ids")
    if (
        not isinstance(place_ids, list)
        or not place_ids
        or not all(isinstance(p, str) and p for p in place_ids)
    ):
        result.error("INVALID_FIELD", "scope.place_ids resolvidos obrigatórios (§6)")
    else:
        requested = request.get("place_ids")
        if (
            isinstance(requested, list)
            and requested
            and requested != ["*"]
            and set(requested) != set(place_ids)
        ):
            result.error(
                "INVALID_FIELD",
                "scope.place_ids diverge do request.place_ids (filtros só "
                "restringem; §4)",
            )

    input_mode = scope.get("input_mode")
    if input_mode not in INPUT_MODES:
        result.error("INVALID_FIELD", f"scope.input_mode inválido: {input_mode!r}")
        input_mode = None
    counts = scope.get("record_counts")
    if not isinstance(counts, dict) or not counts or not all(
        _is_int(v) and v >= 0 for v in counts.values()
    ):
        result.error(
            "INVALID_FIELD", "scope.record_counts deve mapear fonte → inteiro ≥ 0 (§6)"
        )
    return input_mode


def _check_transform(
    result: VerificationResult, transform: dict, grain: str
) -> int | None:
    _require_fields(
        result, transform,
        ["dict_version", "k_min_source", "techniques",
         "pseudonym_salt_fingerprint", "pii_detector"],
        "transform",
    )
    _check_semver(result, transform.get("dict_version"), "transform.dict_version")

    # k_min declarado é obrigatório; limiar nenhum é assumido (lacuna D1).
    k_min = transform.get("k_min_applied", transform.get("k_min"))
    if "k_min_applied" in transform and "k_min" in transform and (
        transform["k_min_applied"] != transform["k_min"]
    ):
        result.error(
            "K_MIN_INVALID",
            "transform.k_min_applied diverge de transform.k_min",
        )
    if k_min is None:
        result.error(
            "K_MIN_MISSING",
            "transform.k_min_applied ausente: k_min declarado é obrigatório "
            "(§6); o verificador não assume o candidato k_min>=5 nem "
            "qualquer outro limiar (lacuna D1, dicionário §1 regra 3)",
        )
        k_min = None
    elif not _is_int(k_min) or k_min < 1:
        result.error(
            "K_MIN_INVALID",
            f"transform.k_min_applied deve ser inteiro positivo declarado: {k_min!r}",
        )
        k_min = None

    source = transform.get("k_min_source")
    if source not in K_MIN_SOURCES:
        result.error(
            "K_MIN_INVALID",
            f"transform.k_min_source deve ser approved ou "
            f"candidate_pending_D1: {source!r} (§6)",
        )
    elif source == "candidate_pending_D1":
        result.warn(
            "K_MIN_CANDIDATE_PENDING_D1",
            "k_min aplicado é candidato pendente da decisão D1 — declarado "
            "no manifesto, não aprovado (dicionário §1 regra 3)",
        )

    techniques = transform.get("techniques")
    if not isinstance(techniques, list) or not techniques:
        result.error("INVALID_FIELD", "transform.techniques deve ser lista não vazia (§6)")
        techniques = []
    normalized = {str(t).strip().lower().replace("_", " ") for t in techniques}
    for technique in sorted(normalized - TECHNIQUES):
        result.error(
            "INVALID_FIELD",
            f"transform.techniques desconhecida: {technique!r} (dicionário §1)",
        )
    pii_detector = transform.get("pii_detector")
    if pii_detector is not None and not (
        isinstance(pii_detector, str) and pii_detector.strip()
    ):
        result.error(
            "INVALID_FIELD", "transform.pii_detector deve ser string ou null (§10)"
        )
    if "texto livre" in normalized and not pii_detector:
        result.error(
            "INVALID_FIELD",
            "técnica texto livre exige pii_detector declarado e limpo "
            "(dicionário §1; §10)",
        )

    fingerprint = transform.get("pseudonym_salt_fingerprint")
    if grain == "linked":
        if not (isinstance(fingerprint, str) and SHA256_RE.match(fingerprint)):
            result.error(
                "INVALID_FIELD",
                "grain=linked exige pseudonym_salt_fingerprint SHA-256 hex "
                "do sal guardado no backend (§9)",
            )
    elif fingerprint is not None:
        result.error(
            "INVALID_FIELD",
            "grain=aggregate não emite pseudônimo: "
            "pseudonym_salt_fingerprint deve ser null (§9 regra 4)",
        )
    return k_min


def _check_lineage(
    result: VerificationResult,
    lineage: dict,
    transform: dict,
    input_mode: str | None,
    request: dict,
) -> None:
    _require_fields(
        result, lineage,
        ["source", "first_event_id", "last_event_id", "record_window",
         "event_count", "record_count", "schema_versions", "view_versions",
         "quality", "generator", "dict_version"],
        "lineage",
    )
    source = lineage.get("source")
    if input_mode is not None and source != SOURCE_BY_INPUT_MODE[input_mode]:
        result.error(
            "INVALID_FIELD",
            f"lineage.source={source!r} não espelha scope.input_mode="
            f"{input_mode!r} (§8)",
        )
    first, last = lineage.get("first_event_id"), lineage.get("last_event_id")
    window = lineage.get("record_window")
    if input_mode in ("canonical", "mixed"):
        if not (isinstance(first, str) and first and isinstance(last, str) and last):
            result.error(
                "MISSING_FIELD",
                "lineage.first/last_event_id são as âncoras da série "
                "canônica (§8)",
            )
    if input_mode == "legacy" and (first is not None or last is not None):
        result.error(
            "INVALID_FIELD",
            "legado puro não tem event_id: first/last_event_id devem ser "
            "null e a âncora é record_window (§8)",
        )
    if input_mode in ("legacy", "mixed"):
        if not isinstance(window, dict) or not isinstance(
            window.get("collections"), list
        ) or not window["collections"]:
            result.error(
                "MISSING_FIELD",
                "lineage.record_window.collections obrigatório em "
                "legacy/mixed (§8)",
            )
        elif _parse_rfc3339_utc(window.get("min_created")) is None or (
            _parse_rfc3339_utc(window.get("max_created")) is None
        ):
            result.error(
                "INVALID_FIELD",
                "lineage.record_window.min/max_created devem ser RFC 3339 UTC (§8)",
            )
    for key in ("event_count", "record_count"):
        if not (_is_int(lineage.get(key)) and lineage[key] >= 0):
            result.error("INVALID_FIELD", f"lineage.{key} deve ser inteiro ≥ 0 (§8)")

    schema_versions = lineage.get("schema_versions")
    if not isinstance(schema_versions, list) or not schema_versions:
        result.error(
            "MISSING_FIELD", "lineage.schema_versions não vazio obrigatório (§8)"
        )
    else:
        for version in schema_versions:
            _check_semver(result, version, "lineage.schema_versions[]")
    if not isinstance(lineage.get("view_versions"), dict) or not lineage.get(
        "view_versions"
    ):
        result.error("MISSING_FIELD", "lineage.view_versions obrigatório (§8)")
    else:
        for view, version in lineage["view_versions"].items():
            if view not in VIEW_FILES:
                result.error(
                    "INVALID_FIELD", f"lineage.view_versions desconhecida: {view!r}"
                )
            _check_semver(result, version, f"lineage.view_versions[{view}]")

    generator = lineage.get("generator")
    if not isinstance(generator, dict) or not (
        isinstance(generator.get("name"), str) and generator["name"].strip()
    ) or not (
        isinstance(generator.get("version"), str) and generator["version"].strip()
    ):
        result.error(
            "INVALID_FIELD", "lineage.generator deve ser {name, version} (§8)"
        )
    _check_semver(result, lineage.get("dict_version"), "lineage.dict_version")
    if lineage.get("dict_version") != transform.get("dict_version"):
        result.error(
            "VERSION_MISMATCH",
            "lineage.dict_version diverge de transform.dict_version (§8)",
        )
    _check_quality_summary(result, lineage.get("summary"), "lineage.summary")

    quality = lineage.get("quality")
    if not isinstance(quality, dict):
        result.error("QUALITY_REPORT_MISSING", "lineage.quality ausente (§8/§10)")
        return
    _check_quality_summary(result, quality.get("summary"), "lineage.quality.summary")
    refs = quality.get("report_refs")
    if not isinstance(refs, list) or not refs:
        result.error(
            "QUALITY_REPORT_MISSING",
            "lineage.quality.report_refs vazio: sem relatório do recorte "
            "não há emissão (§10)",
        )
        return
    overalls: list[str] = []
    for index, ref in enumerate(refs):
        where = f"lineage.quality.report_refs[{index}]"
        if not isinstance(ref, dict):
            result.error("INVALID_FIELD", f"{where} deve ser objeto (§8)")
            continue
        report_id = ref.get("report_id")
        if not (isinstance(report_id, str) and re.fullmatch(r"dqr_[A-Za-z0-9_-]+", report_id)):
            result.error("INVALID_FIELD", f"{where}.report_id deve ser dqr_*: {report_id!r}")
        _check_semver(result, ref.get("spec_version"), f"{where}.spec_version")
        overall = ref.get("overall")
        if overall not in QUALITY_OVERALLS:
            result.error("INVALID_FIELD", f"{where}.overall inválido: {overall!r}")
        else:
            overalls.append(overall)
            if overall == "failing":
                result.error(
                    "QUALITY_FAILING",
                    f"{where}.overall=failing bloqueia o export (§10: "
                    "QUALITY_FAILING); dado ruim não vira pesquisa",
                )
            elif overall == "insufficient":
                result.error(
                    "INSUFFICIENT_DATA",
                    f"{where}.overall=insufficient bloqueia o export "
                    "(§10: INSUFFICIENT_DATA)",
                )
        summary_overall = _check_quality_summary(
            result, ref.get("summary"), f"{where}.summary"
        )
        if summary_overall:
            overalls.append(summary_overall)
        if ref.get("stale"):
            if request.get("quality_window") == "strict":
                result.error(
                    "QUALITY_REPORT_MISSING",
                    f"{where} marcado stale com quality_window=strict (§3/§10)",
                )
            else:
                result.warn(
                    "QUALITY_STALE",
                    f"{where} é relatório anterior ao recorte (stale, §8)",
                )
    if overalls and all(o in GATE_BY_OVERALL for o in overalls):
        worst = "attention" if "attention" in overalls else "healthy"
        expected_gate = GATE_BY_OVERALL[worst]
        if quality.get("gate_result") != expected_gate:
            result.error(
                "INVALID_FIELD",
                f"lineage.quality.gate_result deve ser {expected_gate} para "
                f"overall={worst} (§10): {quality.get('gate_result')!r}",
            )
        if worst == "attention":
            result.warn(
                "QUALITY_ATTENTION",
                "overall=attention: emite com gate_result="
                "pass_with_warnings e summary no lineage (§10)",
            )


def _check_csv(
    result: VerificationResult,
    path: str,
    content: bytes,
    grain: str,
    k_min: int | None,
) -> int | None:
    """Valida serialização §5, colunas e células; retorna nº de linhas."""
    if content.startswith(b"\xef\xbb\xbf"):
        result.error("CSV_INVALID", f"{path}: BOM presente (UTF-8 sem BOM, §5)")
        content = content[3:]
    try:
        text = content.decode("utf-8")
    except UnicodeDecodeError:
        result.error("CSV_INVALID", f"{path}: não é UTF-8 (§5)")
        return None
    if "\r" in text:
        result.error("CSV_INVALID", f"{path}: quebra CR presente (LF, §5)")
    if text and not text.endswith("\n"):
        result.error("CSV_INVALID", f"{path}: sem LF final (§5)")
    rows = list(csv.reader(io.StringIO(text)))
    if not rows or not rows[0] or not any(cell.strip() for cell in rows[0]):
        result.error("CSV_INVALID", f"{path}: header obrigatório ausente (§5)")
        return None
    header = rows[0]
    normalized = [_normalize_column(cell) for cell in header]
    if len(set(normalized)) != len(normalized) or "" in normalized:
        result.error("CSV_INVALID", f"{path}: header com coluna vazia ou repetida")
    for raw, name in zip(header, normalized):
        if _is_forbidden_column(raw):
            result.error(
                "FORBIDDEN_FIELD",
                f"{path}: coluna {raw!r} é suprimir/pii/admin no dicionário "
                "e nunca entra na visão pesquisa (§7.1; N4)",
            )
        elif grain == "aggregate" and name in PSEUDONYM_COLUMNS:
            result.error(
                "FORBIDDEN_FIELD",
                f"{path}: coluna pseudônima {raw!r} em grain=aggregate "
                "(§9 regra 4: nenhum pseudônimo emitido)",
            )
    data_rows = [row for row in rows[1:] if row]
    for offset, row in enumerate(data_rows, start=2):
        if len(row) != len(header):
            result.error(
                "CSV_INVALID",
                f"{path}:{offset}: {len(row)} campos, header tem {len(header)}",
            )
            continue
        for column, cell in zip(header, row):
            kind = _pii_pattern_kind(cell)
            if kind:
                result.error(
                    "PII_PATTERN",
                    f"{path}:{offset} coluna {column!r} contém padrão de "
                    f"{kind} (valor omitido; minimização §1 regra 3)",
                )
            if _normalize_column(column) == "cell_count" and k_min is not None:
                try:
                    cell_count = float(cell)
                except ValueError:
                    result.error(
                        "CSV_INVALID",
                        f"{path}:{offset} cell_count não numérico: {cell!r}",
                    )
                    continue
                if cell_count < k_min:
                    result.error(
                        "K_MIN_CELL_BELOW_DECLARED",
                        f"{path}:{offset} cell_count={cell} abaixo do "
                        f"k_min declarado no manifesto ({k_min}); célula "
                        "deveria ter sido generalizada/suprimida "
                        "(dicionário §1)",
                    )
    return len(data_rows)


def _check_files(
    result: VerificationResult,
    manifest: dict,
    entries: dict[str, bytes],
    grain: str,
    k_min: int | None,
    request: dict,
    lineage: dict,
) -> None:
    files = manifest.get("files")
    if not isinstance(files, list) or not files:
        result.error("MISSING_FIELD", "files deve listar ao menos uma visão (§6)")
        files = []
    paths: list[str] = []
    view_versions: dict[str, object] = {}
    total_rows = 0
    for index, entry in enumerate(files):
        where = f"files[{index}]"
        if not isinstance(entry, dict):
            result.error("INVALID_FIELD", f"{where} deve ser objeto (§6)")
            continue
        _require_fields(
            result, entry,
            ["path", "view", "view_version", "rows", "bytes", "sha256"], where,
        )
        path, view = entry.get("path"), entry.get("view")
        if not isinstance(path, str) or path not in FILE_VIEWS:
            result.error(
                "INVALID_FIELD",
                f"{where}.path fora das visões §2: {path!r}",
            )
            continue
        paths.append(path)
        if FILE_VIEWS[path] != view:
            result.error(
                "INVALID_FIELD",
                f"{where}: path {path} é da visão {FILE_VIEWS[path]}, "
                f"não {view!r} (§2)",
            )
        _check_semver(result, entry.get("view_version"), f"{where}.view_version")
        if isinstance(view, str):
            view_versions[view] = entry.get("view_version")
        content = entries.get(path)
        if content is None:
            result.error("FILE_MISSING", f"{path} listado em files[] mas ausente")
            continue
        digest = hashlib.sha256(content).hexdigest()
        declared = entry.get("sha256")
        if not (isinstance(declared, str) and SHA256_RE.match(declared)):
            result.error(
                "HASH_MISMATCH", f"{where}.sha256 deve ser hex lowercase (§7)"
            )
        elif declared != digest:
            result.error(
                "HASH_MISMATCH",
                f"{path}: sha256 diverge do conteúdo (pacote corrompido/"
                "adulterado, §7 regra 4)",
            )
        if entry.get("bytes") != len(content):
            result.error(
                "BYTES_MISMATCH",
                f"{path}: bytes declarado {entry.get('bytes')!r} != "
                f"{len(content)} reais",
            )
        rows = _check_csv(result, path, content, grain, k_min)
        if rows is not None:
            total_rows += rows
            if entry.get("rows") != rows:
                result.error(
                    "ROWS_MISMATCH",
                    f"{path}: rows declarado {entry.get('rows')!r} != "
                    f"{rows} linhas de dados",
                )
    if len(set(paths)) != len(paths):
        result.error("INVALID_FIELD", "files[] com path repetido (§6)")
    if paths != sorted(paths):
        result.error("INVALID_FIELD", "files[] deve estar ordenado por path (§6)")

    listed = set(paths)
    for name in sorted(entries):
        if name in ("manifest.json", "README.txt"):
            continue
        if name not in listed:
            result.error(
                "FILE_UNLISTED",
                f"{name} no pacote mas fora de files[] — arquivo sem "
                "lineage não circula (§1 regra 2)",
            )
    if files and total_rows == 0:
        result.error(
            "EMPTY_WINDOW",
            "todas as visões com zero linhas: janela vazia não emite "
            "pacote (§11 EMPTY_WINDOW)",
        )

    # dataset_hash (§7 regra 2): sha256 da concatenação, em ordem de
    # path, de "<sha256>  <path>\n" — formato sha256sum.
    declared_hash = manifest.get("dataset_hash")
    if not (isinstance(declared_hash, str) and SHA256_RE.match(declared_hash)):
        result.error("DATASET_HASH_MISMATCH", "dataset_hash deve ser SHA-256 hex (§7)")
    elif listed and all(p in entries for p in listed):
        lines = "".join(
            f"{hashlib.sha256(entries[p]).hexdigest()}  {p}\n" for p in sorted(listed)
        )
        recomputed = hashlib.sha256(lines.encode("utf-8")).hexdigest()
        if declared_hash != recomputed:
            result.error(
                "DATASET_HASH_MISMATCH",
                "dataset_hash diverge do recomputado sobre data/** (§7)",
            )

    requested_views = request.get("views")
    if isinstance(requested_views, list) and requested_views:
        if set(requested_views) != set(view_versions):
            result.error(
                "INVALID_FIELD",
                "visões emitidas divergem de request.views (§3/§6)",
            )
    lineage_views = lineage.get("view_versions")
    if isinstance(lineage_views, dict) and lineage_views != view_versions:
        result.error(
            "VERSION_MISMATCH",
            "lineage.view_versions não espelha files[].view_version (§8)",
        )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Verifica um pacote de export de pesquisa (#11): "
        "manifesto, hashes, versões, minimização, qualidade e k_min declarado."
    )
    parser.add_argument("package", help="diretório do pacote (ou .zip / manifest.json)")
    parser.add_argument("--json", action="store_true", help="saída em JSON")
    args = parser.parse_args(argv)

    result = verify_package(args.package)
    if args.json:
        print(json.dumps(result.to_dict(), ensure_ascii=False, indent=2))
    else:
        for warning in result.warnings:
            print(f"AVISO {warning}")
        for error in result.errors:
            print(f"ERRO  {error}")
        print(
            "PASS pacote de export de pesquisa íntegro e consumível"
            if result.ok
            else f"FAIL {len(result.errors)} achado(s) bloqueante(s) — não consumir"
        )
    return 0 if result.ok else 1


if __name__ == "__main__":
    sys.exit(main())
