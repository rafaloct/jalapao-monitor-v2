"""Importa o pacote de mídia dos atrativos (fotos + ícones + cards).

Uso (rode com `python -I`, o pacote é dado não confiável):

    python -I ops/places-media/import_pack.py <pasta-do-pacote-extraido>

Gera, a partir de `manifesto.json` + `atrativos/<placeId>_<slug>/`:

- assets/atrativos/<placeId>.svg            (app — ícone do local)
- lib/theme/place_icons.g.dart             (ids com ícone, para o app)
- hub/public/atrativos/<placeId>.svg        (Hub — mapa/painel)
- hub/src/data/place-media.json             (cards + créditos das fotos)
- ops/places-media/principal-photos.tsv     (placeId<TAB>arquivo relativo
                                              da foto principal — entrada
                                              de upload_principal.sh)

Ícones: só SVG estático é aceito (sem <script>, <foreignObject>, <image>,
href externo, on*=). Pastas `PENDENTE_*`/`pendente_*` (sem cadastro no PB)
são ignoradas. Fotos NÃO entram no git: sobem para places.image.
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
ID_RE = re.compile(r"^[a-z0-9]{15}$")
UNSAFE = re.compile(
    r"<script|<foreignObject|<image|javascript:|\bon[a-z]+\s*=|href\s*=\s*\"(?!#)",
    re.IGNORECASE,
)


def main(pack: Path) -> int:
    manifest = json.loads((pack / "manifesto.json").read_text(encoding="utf-8"))
    app_dir = REPO / "assets" / "atrativos"
    hub_dir = REPO / "hub" / "public" / "atrativos"
    app_dir.mkdir(parents=True, exist_ok=True)
    hub_dir.mkdir(parents=True, exist_ok=True)

    media: dict[str, dict] = {}
    icons: list[str] = []
    principal: list[tuple[str, str]] = []
    rejected: list[str] = []

    for a in manifest["atrativos"]:
        pid = str(a.get("place_id", ""))
        if not ID_RE.match(pid):
            continue  # pendente de cadastro
        folder = next(iter(sorted((pack / "atrativos").glob(f"{pid}_*"))), None)
        if folder is None:
            continue

        svg = folder / "icone.svg"
        if svg.is_file():
            text = svg.read_text(encoding="utf-8")
            if UNSAFE.search(text) or "<svg" not in text:
                rejected.append(pid)
            else:
                # Sem espaço no fim de linha (git diff --check do CI).
                text = "\n".join(l.rstrip() for l in text.splitlines()) + "\n"
                (app_dir / f"{pid}.svg").write_text(text, encoding="utf-8")
                (hub_dir / f"{pid}.svg").write_text(text, encoding="utf-8")
                icons.append(pid)

        card = a.get("marketing_card") or {}
        fotos = [
            {
                "arquivo": Path(f["arquivo"]).name,
                "autor": f.get("autor", ""),
                "licenca": f.get("licenca", ""),
                "fonte_nome": f.get("fonte_nome", ""),
                "fonte_url": f.get("fonte_url", ""),
            }
            for f in a.get("fotos") or []
        ]
        media[pid] = {
            "nome": a.get("nome", ""),
            "titulo": card.get("titulo_card", ""),
            "subtitulo": card.get("subtitulo_valor", ""),
            "descricao": card.get("descricao_card", ""),
            "icone": pid in icons,
            # Crédito da foto que vai para places.image (a primeira).
            "foto": fotos[0] if fotos else None,
            "fotos_extras": len(fotos[1:]),
        }
        if fotos:
            principal.append((pid, f"{folder.name}/{fotos[0]['arquivo']}"))

    data_dir = REPO / "hub" / "src" / "data"
    data_dir.mkdir(parents=True, exist_ok=True)
    (data_dir / "place-media.json").write_text(
        json.dumps(media, ensure_ascii=False, indent=1, sort_keys=True) + "\n",
        encoding="utf-8",
    )
    ids = ",\n".join(f"  '{p}'" for p in sorted(icons))
    (REPO / "lib" / "theme" / "place_icons.g.dart").write_text(
        "// GERADO por ops/places-media/import_pack.py — não edite à mão.\n"
        "/// Locais com ícone próprio em `assets/atrativos/<id>.svg`.\n"
        f"const Set<String> placeIconIds = {{\n{ids},\n}};\n",
        encoding="utf-8",
    )
    (REPO / "ops" / "places-media" / "principal-photos.tsv").write_text(
        "".join(f"{p}\t{f}\n" for p, f in principal),
        encoding="utf-8",
        newline="\n",  # lido por bash no Linux: sem CRLF
    )
    print(
        f"atrativos={len(media)} icones={len(icons)} fotos_principais={len(principal)}"
        f" rejeitados={rejected}"
    )
    return 1 if rejected else 0


if __name__ == "__main__":
    sys.exit(main(Path(sys.argv[1])))
