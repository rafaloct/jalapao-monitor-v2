#!/usr/bin/env python3
"""Guarda de funcionalidades: nada que está pronto some sem decisão explícita.

Lê docs/funcionalidades.json e falha quando:
  1. uma funcionalidade `ativa` perdeu o ponto de entrada (arquivo ou trecho
     de código listado em `ancoras`);
  2. uma funcionalidade foi apagada do inventário (comparado com --base, ex.:
     origin/main) em vez de marcada `superada`;
  3. uma `superada` não diz o que a substituiu (`superada_por`);
  4. há ids repetidos ou status desconhecido.

Uso: python3 tooling/ci/feature_guard.py [--base origin/main]
Só biblioteca padrão. Regra completa:
.claude/skills/preservar-funcionalidades/SKILL.md
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path

INVENTARIO = "docs/funcionalidades.json"
STATUS = {"ativa", "superada"}


def carregar(texto: str) -> list[dict]:
    return json.loads(texto)["funcionalidades"]


def verificar(funcs: list[dict], raiz: Path, base: list[dict] | None = None) -> list[str]:
    erros: list[str] = []
    vistos: set[str] = set()
    for f in funcs:
        fid = f.get("id", "?")
        if fid in vistos:
            erros.append(f"{fid}: id repetido")
        vistos.add(fid)
        st = f.get("status")
        if st not in STATUS:
            erros.append(f"{fid}: status '{st}' inválido (use ativa ou superada)")
            continue
        if st == "superada":
            if not str(f.get("superada_por", "")).strip():
                erros.append(f"{fid}: superada sem 'superada_por' (diga o que a substitui)")
            continue
        ancoras = f.get("ancoras") or []
        if not ancoras:
            erros.append(f"{fid}: ativa sem âncoras")
        for a in ancoras:
            arq = raiz / a["arquivo"]
            if not arq.is_file():
                erros.append(f"{fid} ({f.get('nome')}): arquivo sumiu: {a['arquivo']}")
            elif a["contem"] not in arq.read_text(encoding="utf-8", errors="replace"):
                erros.append(
                    f"{fid} ({f.get('nome')}): ponto de entrada sumiu: '{a['contem']}' não está mais em {a['arquivo']}"
                )
    if base is not None:
        atuais = {f.get("id") for f in funcs}
        for f in base:
            if f.get("id") not in atuais:
                erros.append(
                    f"{f.get('id')} ({f.get('nome')}): apagada do inventário. Não apague: marque "
                    "status 'superada' com 'superada_por'"
                )
    return erros


def inventario_base(ref: str) -> list[dict] | None:
    try:
        texto = subprocess.run(
            ["git", "show", f"{ref}:{INVENTARIO}"], check=True, capture_output=True, text=True
        ).stdout
    except (subprocess.CalledProcessError, FileNotFoundError):
        return None  # base sem inventário (primeiro PR) ou sem git
    return carregar(texto)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--base", help="ref git para comparar o inventário (ex.: origin/main)")
    args = ap.parse_args(argv)
    raiz = Path(__file__).resolve().parents[2]
    funcs = carregar((raiz / INVENTARIO).read_text(encoding="utf-8"))
    base = inventario_base(args.base) if args.base else None
    erros = verificar(funcs, raiz, base)
    ativas = sum(1 for f in funcs if f.get("status") == "ativa")
    if erros:
        print(f"::error::{len(erros)} problema(s) no inventário de funcionalidades")
        for e in erros:
            print(f"  - {e}")
        print(
            "\nSe a remoção é intencional, no MESMO PR marque a funcionalidade como "
            "\"status\": \"superada\" e preencha \"superada_por\" (ver "
            ".claude/skills/preservar-funcionalidades/SKILL.md)."
        )
        return 1
    print(f"ok: {ativas} funcionalidades ativas com ponto de entrada; {len(funcs) - ativas} superadas")
    return 0


if __name__ == "__main__":
    sys.exit(main())
