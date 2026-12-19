#!/usr/bin/env python3
"""Gerador determinístico de pacote de export de pesquisa (#11).

Produz o pacote de ``docs/contracts/research-export.md`` §5
(``manifest.json`` + ``README.txt`` + ``data/<visão>.csv``) a partir
de visões **já agregadas e minimizadas** em CSV/JSON, descritas por
um arquivo de especificação JSON. Somente stdlib, sem rede.

Determinismo: mesmos insumos (spec + arquivos) -> mesmos bytes.
``export_id`` e ``generated_at`` vêm da spec (o gerador não lê o
relógio nem sorteia id); linhas são ordenadas por todas as colunas;
colunas de JSON são ordenadas alfabeticamente; o manifesto sai com
chaves ordenadas, indentação 2 e ``LF``; hashes e ``dataset_hash``
seguem o §7.

Recusas (nenhum pacote parcial é emitido — a montagem é em diretório
temporário irmão e só vira saída após passar no verificador):

- coluna ``suprimir``/``pii``/``admin`` ou pseudônimo em
  ``grain=aggregate`` -> ``PII_FIELD_REQUESTED`` (reusa as listas de
  ``verify_export.py``, caso N4);
- padrão determinístico de PII em célula (e-mail/CPF/telefone) ->
  ``PII_IN_CELL`` sem ecoar o valor;
- ``k_min_applied`` ausente/inválido ou ``k_min_source`` inválida ->
  ``K_MIN_MISSING``/``K_MIN_INVALID`` (limiar nunca inventado: o
  candidato ``k_min >= 5`` segue lacuna D1, só declarado);
- célula ``cell_count`` abaixo do ``k_min`` declarado ->
  ``K_MIN_CELL_BELOW_DECLARED``;
- qualidade ``failing``/``insufficient``/sem relatório ->
  ``QUALITY_FAILING``/``INSUFFICIENT_DATA``/``QUALITY_REPORT_MISSING``
  (§10: não emite);
- visão vazia -> ``EMPTY_WINDOW``; saída existente não-vazia ->
  ``OUTPUT_EXISTS`` (export emitido é imutável, §1 regra 7).

Ao final o pacote montado é conferido com ``verify_package`` do
verificador irmão; qualquer achado bloqueante apaga a montagem e
recusa a emissão com os códigos do verificador.

Formato da spec (caminhos relativos ao arquivo da spec)::

    {
      "export_id": "exp_synth01",
      "spec_version": "1.0.0",
      "generated_at": "2026-11-21T14:30:00Z",
      "request": { ... export_request do §3 ... },
      "scope": { ... recorte efetivo do §6 ... },
      "transform": {"dict_version": "1.0.0", "k_min_applied": 5,
                    "k_min_source": "candidate_pending_D1",
                    "techniques": ["agregar", "generalizar"],
                    "pseudonym_salt_fingerprint": null,
                    "pii_detector": "pii-det-1.0"},
      "lineage": { ... §8, sem view_versions (calculado) ... },
      "inputs": [
        {"view": "research.flow_place_day", "view_version": "1.0.0",
         "path": "flow_place_day.csv"},
        {"view": "research.origin", "view_version": "1.0.0",
         "path": "origin.json"}
      ]
    }

CSV de entrada: UTF-8, header obrigatório. JSON de entrada: lista de
objetos (ou ``{"rows": [...]}``) com valores escalares. O gerador
não agrega nem minimiza dado bruto: quem chama entrega a visão já
agregada; aqui ela é conferida, canonizada e empacotada.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import shutil
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from verify_export import (  # noqa: E402
    GATE_BY_OVERALL,
    K_MIN_SOURCES,
    PSEUDONYM_COLUMNS,
    QUALITY_OVERALLS,
    REQUIRED_RESTRICTIONS,
    VIEW_FILES,
    _is_forbidden_column,
    _normalize_column,
    _pii_pattern_kind,
    verify_package,
)

GENERATOR = {"name": "research-export-generator", "version": "1.0.0"}


class GenerateError(ValueError):
    """Recusa de emissão com código estável (sem valor de célula)."""

    def __init__(self, code: str, message: str):
        super().__init__(f"[{code}] {message}")
        self.code = code


def _sha256(content: bytes) -> str:
    return hashlib.sha256(content).hexdigest()


def _scalar_text(value: object, where: str) -> str:
    if value is None:
        return ""
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, int):
        return str(value)
    if isinstance(value, float):
        return format(value, ".15g")
    if isinstance(value, str):
        return value
    raise GenerateError(
        "INVALID_INPUT", f"{where}: valor não-escalar em visão agregada")


def _read_csv(path: Path) -> tuple[list[str], list[list[str]]]:
    try:
        text = path.read_text(encoding="utf-8-sig")
    except (OSError, UnicodeDecodeError) as exc:
        raise GenerateError(
            "INVALID_INPUT", f"CSV ilegível {path.name} ({type(exc).__name__})"
        ) from None
    rows = list(csv.reader(io.StringIO(text)))
    rows = [row for row in rows if row and any(cell.strip() for cell in row)]
    if not rows:
        raise GenerateError("EMPTY_WINDOW", f"{path.name} sem header/linhas")
    header = [cell.strip() for cell in rows[0]]
    body = []
    for index, row in enumerate(rows[1:], start=2):
        if len(row) != len(header):
            raise GenerateError(
                "INVALID_INPUT",
                f"{path.name} linha {index}: {len(row)} células para "
                f"{len(header)} colunas")
        body.append(row)
    return header, body


def _read_json(path: Path) -> tuple[list[str], list[list[str]]]:
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise GenerateError(
            "INVALID_INPUT", f"JSON ilegível {path.name} ({type(exc).__name__})"
        ) from None
    if isinstance(payload, dict) and isinstance(payload.get("rows"), list):
        payload = payload["rows"]
    if not isinstance(payload, list) or not all(
            isinstance(item, dict) for item in payload):
        raise GenerateError(
            "INVALID_INPUT",
            f"{path.name} deve ser lista de objetos (ou {{rows: [...]}})")
    header = sorted({key for item in payload for key in item})
    body = [[_scalar_text(item.get(column), f"{path.name}.{column}")
             for column in header] for item in payload]
    return header, body


def _check_view(header: list[str], body: list[list[str]], view: str,
                grain: str, k_min: int) -> None:
    if not header or any(not column for column in header):
        raise GenerateError("INVALID_INPUT", f"{view}: header vazio")
    normalized = [_normalize_column(column) for column in header]
    if len(set(normalized)) != len(normalized):
        raise GenerateError("INVALID_INPUT", f"{view}: coluna duplicada")
    for column in header:
        if _is_forbidden_column(column):
            raise GenerateError(
                "PII_FIELD_REQUESTED",
                f"{view}: coluna suprimir/pii/admin {column!r} (N4)")
        if grain == "aggregate" and _normalize_column(column) in PSEUDONYM_COLUMNS:
            raise GenerateError(
                "PII_FIELD_REQUESTED",
                f"{view}: pseudônimo {column!r} em grain=aggregate (§9.4)")
    if not body:
        raise GenerateError(
            "EMPTY_WINDOW", f"{view}: visão sem linhas não emite (§11)")
    cell_count_idx = (normalized.index("cell_count")
                      if "cell_count" in normalized else None)
    for row in body:
        for column, cell in zip(header, row):
            kind = _pii_pattern_kind(cell)
            if kind:
                raise GenerateError(
                    "PII_IN_CELL",
                    f"{view}.{column}: padrão de PII ({kind}) em célula; "
                    "valor não ecoado")
        if cell_count_idx is not None:
            raw = row[cell_count_idx].strip()
            try:
                count = int(raw)
            except ValueError:
                raise GenerateError(
                    "INVALID_INPUT",
                    f"{view}.cell_count não-inteiro") from None
            if count < k_min:
                raise GenerateError(
                    "K_MIN_CELL_BELOW_DECLARED",
                    f"{view}: célula com cell_count abaixo do k_min "
                    f"declarado ({k_min})")


def _canonical_csv(header: list[str], body: list[list[str]]) -> bytes:
    buffer = io.StringIO(newline="")
    writer = csv.writer(buffer, lineterminator="\n", quoting=csv.QUOTE_MINIMAL)
    writer.writerow(header)
    writer.writerows(sorted(body))
    return buffer.getvalue().encode("utf-8")


def _check_k_min(transform: dict) -> int:
    k_min = transform.get("k_min_applied", transform.get("k_min"))
    if k_min is None:
        raise GenerateError(
            "K_MIN_MISSING",
            "transform.k_min_applied ausente: k_min declarado é "
            "obrigatório e nenhum limiar é inventado (lacuna D1)")
    if not isinstance(k_min, int) or isinstance(k_min, bool) or k_min < 1:
        raise GenerateError(
            "K_MIN_INVALID", "transform.k_min_applied deve ser inteiro ≥ 1")
    if transform.get("k_min_source") not in K_MIN_SOURCES:
        raise GenerateError(
            "K_MIN_INVALID",
            "transform.k_min_source deve ser approved ou "
            "candidate_pending_D1")
    return k_min


def _check_quality(lineage: dict) -> str:
    quality = lineage.get("quality")
    refs = quality.get("report_refs") if isinstance(quality, dict) else None
    if not isinstance(refs, list) or not refs:
        raise GenerateError(
            "QUALITY_REPORT_MISSING",
            "lineage.quality.report_refs ausente: sem relatório não "
            "emite (§10)")
    overalls = []
    for ref in refs:
        if not isinstance(ref, dict):
            raise GenerateError("INVALID_INPUT", "report_ref deve ser objeto")
        overall = ref.get("overall")
        summary = ref.get("summary") if isinstance(ref.get("summary"), dict) else {}
        overall = overall or summary.get("overall")
        if overall not in QUALITY_OVERALLS:
            raise GenerateError(
                "QUALITY_REPORT_MISSING",
                "report_ref sem overall válido (healthy/attention/"
                "failing/insufficient)")
        if overall == "failing":
            raise GenerateError(
                "QUALITY_FAILING",
                "overall=failing bloqueia a emissão (§10)")
        if overall == "insufficient":
            raise GenerateError(
                "INSUFFICIENT_DATA",
                "overall=insufficient bloqueia a emissão (§10)")
        overalls.append(overall)
    gate = ("pass_with_warnings" if "attention" in overalls
            else GATE_BY_OVERALL["healthy"])
    declared = quality.get("gate_result")
    if declared is not None and declared != gate:
        raise GenerateError(
            "INVALID_INPUT",
            f"gate_result declarado diverge do overall ({gate})")
    return gate


def _readme(manifest: dict) -> str:
    lines = [
        "Pacote de export de pesquisa — Jalapão Monitor",
        f"export_id: {manifest['export_id']}",
        f"spec_version: {manifest['spec_version']}",
        f"dataset_hash: {manifest['dataset_hash']}",
        "",
        "Arquivos:",
    ]
    for entry in manifest["files"]:
        lines.append(
            f"  {entry['path']}  view={entry['view']} "
            f"view_version={entry['view_version']} rows={entry['rows']} "
            f"sha256={entry['sha256']}")
    lines += [
        "",
        "Verificação: recompute o SHA-256 de cada arquivo em data/ e",
        "confira contra manifest.json (files[].sha256); dataset_hash é o",
        "SHA-256 das linhas \"<sha256>  <path>\" ordenadas por path",
        "(formato sha256sum). Ou rode:",
        "  python3 tooling/research_export/verify_export.py <este-diretorio>",
        "",
        "Restrições: research_only, no_reidentification,",
        "no_external_linkage. Dado agregado/minimizado; k_min e qualidade",
        "declarados no manifesto (transform/lineage.quality).",
        "",
    ]
    return "\n".join(lines)


def generate(spec: dict, base_dir: Path, output: Path) -> dict:
    """Gera o pacote em ``output``; retorna o manifesto. Recusa sem
    deixar pacote parcial (montagem temporária + verificador)."""
    if not isinstance(spec, dict):
        raise GenerateError("INVALID_INPUT", "spec deve ser objeto JSON")
    for key in ("export_id", "spec_version", "generated_at", "request",
                "scope", "transform", "lineage", "inputs"):
        if key not in spec:
            raise GenerateError("INVALID_INPUT", f"spec.{key} ausente")
    request = spec["request"] if isinstance(spec["request"], dict) else {}
    transform = dict(spec["transform"]) if isinstance(spec["transform"], dict) else {}
    lineage = dict(spec["lineage"]) if isinstance(spec["lineage"], dict) else {}
    grain = request.get("grain", "aggregate")
    k_min = _check_k_min(transform)
    gate = _check_quality(lineage)

    inputs = spec["inputs"]
    if not isinstance(inputs, list) or not inputs:
        raise GenerateError("INVALID_INPUT", "spec.inputs deve ser lista não-vazia")
    seen_views: set[str] = set()
    contents: dict[str, bytes] = {}
    file_entries = []
    view_versions: dict[str, str] = {}
    for item in inputs:
        if not isinstance(item, dict):
            raise GenerateError("INVALID_INPUT", "spec.inputs[] deve ser objeto")
        view = item.get("view")
        if view not in VIEW_FILES:
            raise GenerateError("INVALID_INPUT", f"visão desconhecida: {view!r}")
        if view in seen_views:
            raise GenerateError("INVALID_INPUT", f"visão duplicada: {view}")
        seen_views.add(view)
        raw_path = item.get("path")
        if not isinstance(raw_path, str) or not raw_path:
            raise GenerateError("INVALID_INPUT", f"{view}: path ausente")
        path = (base_dir / raw_path).resolve()
        if not path.is_file():
            raise GenerateError("INVALID_INPUT", f"{view}: arquivo ausente {raw_path}")
        fmt = item.get("format") or path.suffix.lower().lstrip(".")
        if fmt == "csv":
            header, body = _read_csv(path)
        elif fmt == "json":
            header, body = _read_json(path)
        else:
            raise GenerateError(
                "INVALID_INPUT", f"{view}: formato deve ser csv ou json")
        _check_view(header, body, view, grain, k_min)
        content = _canonical_csv(header, body)
        rel = VIEW_FILES[view]
        contents[rel] = content
        view_version = item.get("view_version", "1.0.0")
        view_versions[view] = view_version
        file_entries.append({
            "path": rel, "view": view, "view_version": view_version,
            "rows": len(body), "bytes": len(content),
            "sha256": _sha256(content),
        })
    file_entries.sort(key=lambda entry: entry["path"])
    dataset_hash = _sha256("".join(
        f"{entry['sha256']}  {entry['path']}\n" for entry in file_entries
    ).encode("utf-8"))

    lineage = dict(lineage)
    lineage["view_versions"] = view_versions
    lineage["dict_version"] = transform.get("dict_version")
    lineage.setdefault("generator", dict(GENERATOR))
    quality = dict(lineage.get("quality") or {})
    quality["gate_result"] = gate
    lineage["quality"] = quality

    manifest = {
        "export_id": spec["export_id"],
        "spec_version": spec["spec_version"],
        "generated_at": spec["generated_at"],
        "request": request,
        "scope": spec["scope"],
        "transform": transform,
        "lineage": lineage,
        "files": file_entries,
        "dataset_hash": dataset_hash,
        "restrictions": sorted(REQUIRED_RESTRICTIONS),
    }

    if output.exists() and any(output.iterdir()):
        raise GenerateError(
            "OUTPUT_EXISTS",
            "saída já existe e não está vazia; export emitido é "
            "imutável (§1 regra 7) — escolha outro diretório")
    output.parent.mkdir(parents=True, exist_ok=True)
    staging = Path(tempfile.mkdtemp(
        prefix=output.name + ".staging-", dir=output.parent))
    try:
        (staging / "data").mkdir()
        for rel, content in contents.items():
            (staging / rel).write_bytes(content)
        (staging / "README.txt").write_text(_readme(manifest), encoding="utf-8")
        (staging / "manifest.json").write_text(
            json.dumps(manifest, ensure_ascii=False, indent=2, sort_keys=True)
            + "\n", encoding="utf-8")
        result = verify_package(staging)
        if not result.ok:
            raise GenerateError(
                "VERIFY_FAILED",
                "pacote montado não passou no verificador: "
                + "; ".join(result.errors))
        if output.exists():
            output.rmdir()  # existia vazio (conferido acima)
        staging.rename(output)
    except BaseException:
        shutil.rmtree(staging, ignore_errors=True)
        raise
    return manifest


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Gera pacote de export de pesquisa determinístico "
                    "(#11) a partir de visões agregadas CSV/JSON.")
    parser.add_argument("--spec", type=Path, required=True,
                        help="JSON da spec (request/scope/transform/"
                             "lineage/inputs)")
    parser.add_argument("--output", type=Path, required=True,
                        help="diretório do pacote (novo ou vazio)")
    args = parser.parse_args(argv)
    try:
        spec = json.loads(args.spec.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
        print(json.dumps({"error": f"[INVALID_INPUT] spec ilegível "
                                   f"({type(exc).__name__})"}),
              file=sys.stderr)
        return 2
    try:
        manifest = generate(spec, args.spec.resolve().parent, args.output)
    except GenerateError as exc:
        print(json.dumps({"error": str(exc), "code": exc.code},
                         ensure_ascii=False), file=sys.stderr)
        return 2
    print(json.dumps({
        "export_id": manifest["export_id"],
        "output": str(args.output),
        "dataset_hash": manifest["dataset_hash"],
        "files": [{"path": f["path"], "rows": f["rows"]}
                  for f in manifest["files"]],
    }, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
