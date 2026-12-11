"""Gera as listas offline de origem do turista a partir da API do IBGE.

    python -I ops/geo/build_gazetteer.py

Saídas (compactas, embarcadas no app):
- assets/geo/municipios.json  [[codigo_ibge_7, "Nome", "UF"], ...]
- assets/geo/paises.json      [["ISO2", "Nome em português"], ...]

Fonte: https://servicodados.ibge.gov.br/api/docs/localidades
"""

from __future__ import annotations

import json
import urllib.request
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
API = "https://servicodados.ibge.gov.br/api/v1/localidades"
EXTRA_TERRITORIOS = {
    "TW": "Taiwan",
    "HK": "Hong Kong",
    "MO": "Macau",
    "PR": "Porto Rico",
    "GF": "Guiana Francesa",
    "PS": "Palestina",
    "XK": "Kosovo",
}


def get(path: str):
    req = urllib.request.Request(f"{API}/{path}", headers={"User-Agent": "jalapao-monitor-build"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r)


def main() -> None:
    out = REPO / "assets" / "geo"
    out.mkdir(parents=True, exist_ok=True)

    mun = get("municipios?view=nivelado")
    rows = sorted(
        ([int(m["municipio-id"]), m["municipio-nome"], m["UF-sigla"]] for m in mun),
        key=lambda r: (r[2], r[1]),
    )
    (out / "municipios.json").write_text(
        json.dumps(rows, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )

    paises = get("paises")
    nomes = {
        p["id"]["ISO-ALPHA-2"]: p["nome"]
        for p in paises
        if p.get("id", {}).get("ISO-ALPHA-2")
    }
    # A lista do IBGE traz os 193 membros da ONU; territórios com código ISO
    # próprio que aparecem entre turistas entram à parte.
    for iso, nome in EXTRA_TERRITORIOS.items():
        nomes.setdefault(iso, nome)
    prow = sorted(nomes.items(), key=lambda r: r[1])
    (out / "paises.json").write_text(
        json.dumps([list(r) for r in prow], ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    print(f"municipios={len(rows)} paises={len(prow)}")


if __name__ == "__main__":
    main()
