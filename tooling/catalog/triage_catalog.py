#!/usr/bin/env python3
"""Triagem editorial do catálogo jalapao_serras_2026 (#234, etapa 1).

Somente leitura do catálogo de revisão e do seed operacional. Não publica,
não vincula a `places` e não copia coordenadas, Place IDs ou fotos.
Gera `triage_v1.json` e `reports/triage_v1.md`, e falha se o funil não fechar.
"""

import json
import pathlib
import re
import sys
import unicodedata

ROOT = pathlib.Path(__file__).resolve().parents[2]
DATASET = ROOT / "data" / "catalog" / "jalapao_serras_2026"
CATALOG = DATASET / "catalog_review_v1.json"
SEED = ROOT / "data" / "catalog" / "atrativos_jalapao_seed_v1.json"
OUT_JSON = DATASET / "triage_v1.json"
OUT_MD = DATASET / "reports" / "triage_v1.md"

TAB_NATURAL = "atrativo_natural"
TAB_COMUNITARIO = "experiencia_comunitaria"
TAB_PENDENTE = "categoria_pendente"

CATEGORY_TAB = {
    "Cachoeira": TAB_NATURAL,
    "Formação rochosa / mirante": TAB_NATURAL,
    "Formação rochosa": TAB_NATURAL,
    "Serra/mirante": TAB_NATURAL,
    "Fervedouro": TAB_NATURAL,
    "Praia fluvial": TAB_NATURAL,
    "Cânion": TAB_NATURAL,
    "Lagoa": TAB_NATURAL,
    "Balneário": TAB_NATURAL,
    "Rio e balneário": TAB_NATURAL,
    "Trilha": TAB_NATURAL,
    "Gruta": TAB_NATURAL,
    "Dunas": TAB_NATURAL,
    "Nascente": TAB_NATURAL,
    "Turismo comunitário": TAB_COMUNITARIO,
    "Experiência comunitária e gastronômica": TAB_COMUNITARIO,
    "Vivência produtiva e cultural": TAB_COMUNITARIO,
    "Outros / confirmar categoria": TAB_PENDENTE,
}

SEED_MONITORED_TYPES = {"fervedouro", "cachoeira", "praia_fluvial", "atrativo_cultural"}
NATURAL_CATEGORIES_IN_SEED_CULTURAL = {
    "Serra/mirante", "Formação rochosa / mirante", "Formação rochosa", "Dunas",
}


def norm(text):
    text = unicodedata.normalize("NFKD", text or "")
    text = "".join(c for c in text if not unicodedata.combining(c))
    text = re.sub(r"[^a-z0-9 ]", " ", text.lower())
    return re.sub(r"\s+", " ", text).strip()


def load_json(path):
    with path.open(encoding="utf-8") as fh:
        return json.load(fh)


def main():
    records = load_json(CATALOG)["records"]
    seed = load_json(SEED)["records"]

    seed_monitored = {}
    seed_by_name = {}
    for s in seed:
        seed_by_name.setdefault(norm(s["name"]), []).append(s)
        if s.get("status") == "active" and s.get("type") in SEED_MONITORED_TYPES:
            seed_monitored.setdefault(norm(s["name"]), s)

    triaged = []
    for r in records:
        category = r["category"]
        tab = CATEGORY_TAB.get(category, TAB_PENDENTE)
        canonical = r["names"]["canonical"]
        names = [canonical] + r["names"].get("aliases", [])
        match = next((seed_monitored[norm(n)] for n in names if norm(n) in seed_monitored), None)
        triaged.append({
            "external_key": r["external_key"],
            "canonical_name": canonical,
            "map_number": r.get("map_number"),
            "category_original": category,
            "tab": tab,
            "live_monitoring": {
                "linked": match is not None,
                "seed_name": match["name"] if match else None,
                "note": "vínculo por nome normalizado com seed ativo de tipo monitorado",
            },
            "municipality": r["municipality"]["name"],
            "municipality_status": r["municipality"].get("status"),
            "verification_status": r.get("cadastre_status"),
            "source_provenance": {
                "map": r["sources"].get("map"),
                "institutional": r["sources"].get("institutional"),
            },
            "editorial_state": r["editorial_state"],
            "publication": "nao_publicado",
        })

    tabs = {}
    for t in triaged:
        tabs[t["tab"]] = tabs.get(t["tab"], 0) + 1
    live_natural = sum(1 for t in triaged if t["tab"] == TAB_NATURAL and t["live_monitoring"]["linked"])
    natural_total = tabs.get(TAB_NATURAL, 0)

    funnel = {
        "registros_catalogo": len(triaged),
        "atrativo_natural": natural_total,
        "atrativo_natural_com_monitoramento": live_natural,
        "atrativo_natural_sem_monitoramento": natural_total - live_natural,
        "experiencia_comunitaria": tabs.get(TAB_COMUNITARIO, 0),
        "categoria_pendente": tabs.get(TAB_PENDENTE, 0),
        "hospedagem_gastronomia": 0,
    }
    if sum(tabs.values()) != len(triaged) or funnel["atrativo_natural_com_monitoramento"] + funnel["atrativo_natural_sem_monitoramento"] != natural_total:
        print("funil não fecha", file=sys.stderr)
        return 1

    seed_cultural_conflicts = []
    for s in seed:
        if s.get("type") != "atrativo_cultural":
            continue
        for t in triaged:
            if norm(t["canonical_name"]) == norm(s["name"]) and t["category_original"] in NATURAL_CATEGORIES_IN_SEED_CULTURAL:
                seed_cultural_conflicts.append((s["name"], s["municipality"], t["category_original"]))

    catalog_names = {norm(t["canonical_name"]) for t in triaged}
    seed_only_related = sorted(
        {s["name"] for s in seed if re.search(r"buriti|po[cç]o azul|alecrim|formiga|pedra furada", s["name"], re.I)
         and norm(s["name"]) not in catalog_names}
    )
    catalog_alias_risks = sorted(
        {t["canonical_name"] for t in triaged if re.search(r"pedra furada|buritizinho|formiga", t["canonical_name"], re.I)}
    )

    payload = {
        "dataset": "jalapao_serras_2026_triage",
        "version": "1",
        "source": "catalog_review_v1.json (main)",
        "seed_reference": "data/catalog/atrativos_jalapao_seed_v1.json",
        "publication_permission": "NONE",
        "funnel": funnel,
        "tabs": tabs,
        "records": triaged,
    }
    OUT_JSON.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    lines = [
        "# Triagem do catálogo jalapao_serras_2026 (#234, etapa 1)",
        "",
        "Gerado por `tooling/catalog/triage_catalog.py`. Não publica nada e não vincula a `places`.",
        "",
        "## Funil",
        "",
        f"- Registros no catálogo de revisão: **{funnel['registros_catalogo']}**",
        f"- Atrativos naturais (aba 1): **{natural_total}**",
        f"  - com monitoramento ao vivo (seed ativo): **{live_natural}**",
        f"  - sem monitoramento (catálogo sem cobertura do telão): **{funnel['atrativo_natural_sem_monitoramento']}**",
        f"- Experiência comunitária (fora das duas abas, decisão pendente): **{funnel['experiencia_comunitaria']}**",
        f"- Categoria pendente de confirmação: **{funnel['categoria_pendente']}**",
        f"- Hospedagem e gastronomia (aba 2): **{funnel['hospedagem_gastronomia']}** — o catálogo de revisão não tem essa categoria; ela está no seed operacional (pousadas e restaurantes).",
        "",
        "O funil `80 → 47 → 37` citado na #234 não tem fonte no repositório e não é reproduzido aqui.",
        "",
        "## Conflitos W18 (tipo no seed × natureza no catálogo)",
        "",
        "| Nome | Município (seed) | Categoria no catálogo | Caso |",
        "|---|---|---|---|",
    ]
    for name, mun, cat in seed_cultural_conflicts:
        lines.append(f"| {name} | {mun} | {cat} | seed `atrativo_cultural` para feição natural |")
    lines += [
        "",
        "## Homônimos e aliases a revisar",
        "",
        "- Nomes do catálogo com risco de colisão: " + ", ".join(catalog_alias_risks) + ".",
        "- Nomes do seed relacionados sem par no catálogo: " + ", ".join(seed_only_related) + ".",
        "",
        "## Limites",
        "",
        "- `verification_status` é o `cadastre_status` do registro original; coordenadas, Place IDs e fotos não foram copiados.",
        "- O vínculo de monitoramento é por nome normalizado. Variantes como `Fervedouro Buritizinho` × `Fervedouro do Buritizinho` ficam sem vínculo até revisão humana.",
        "",
    ]
    OUT_MD.write_text("\n".join(lines), encoding="utf-8")

    print(json.dumps(funnel, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
