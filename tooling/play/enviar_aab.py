#!/usr/bin/env python3
"""Envia um .aab para uma faixa da Google Play pela Play Developer API.

Uso (no workflow twa-release.yml, com o token da conta de serviço
play-publisher obtido por Workload Identity — sem chave):

    PLAY_ACCESS_TOKEN=... python3 tooling/play/enviar_aab.py \
        --pacote org.triovia.jalapao.atrativos --aab app-release-bundle.aab \
        --faixa internal --status draft --nome "1.0.0 (1)"

Fluxo da API: edits.insert → edits.bundles.upload → edits.tracks.update →
edits.commit?changesNotSentForReview=true. O parâmetro é obrigatório
enquanto houver mudanças no Console ainda não enviadas para revisão (sem
ele o commit é recusado); ele confirma só este edit, sem enviar as demais
mudanças pendentes para revisão. Enquanto o app nunca foi publicado, a
Play só aceita releases com status "draft" (a promoção é feita no Console).
Só biblioteca padrão.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.request

API = "https://androidpublisher.googleapis.com/androidpublisher/v3/applications"
UPLOAD = "https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications"
FAIXAS = {"internal", "alpha", "beta", "production"}
STATUS = {"draft", "completed"}


def chamar(token: str, metodo: str, url: str, corpo: bytes | None = None, tipo: str = "application/json",
           abrir=urllib.request.urlopen) -> dict:
    req = urllib.request.Request(url, data=corpo, method=metodo)
    req.add_header("Authorization", f"Bearer {token}")
    if corpo is not None:
        req.add_header("Content-Type", tipo)
    try:
        with abrir(req, timeout=300) as resp:
            dados = resp.read()
            return json.loads(dados) if dados else {}
    except urllib.error.HTTPError as err:
        detalhe = err.read().decode("utf-8", "replace")[:600]
        raise SystemExit(f"Play API {metodo} {url.split('/applications/')[-1]}: HTTP {err.code} {detalhe}")


def enviar(token: str, pacote: str, aab: bytes, faixa: str, status: str, nome: str, abrir=urllib.request.urlopen) -> int:
    edit = chamar(token, "POST", f"{API}/{pacote}/edits", b"{}", abrir=abrir)["id"]
    bundle = chamar(token, "POST", f"{UPLOAD}/{pacote}/edits/{edit}/bundles?uploadType=media", aab,
                    "application/octet-stream", abrir=abrir)
    codigo = int(bundle["versionCode"])
    release = {"name": nome, "versionCodes": [str(codigo)], "status": status}
    chamar(token, "PUT", f"{API}/{pacote}/edits/{edit}/tracks/{faixa}",
           json.dumps({"track": faixa, "releases": [release]}).encode(), abrir=abrir)
    chamar(token, "POST", f"{API}/{pacote}/edits/{edit}:commit?changesNotSentForReview=true",
           b"{}", abrir=abrir)
    return codigo


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--pacote", required=True)
    ap.add_argument("--aab", required=True)
    ap.add_argument("--faixa", default="internal", choices=sorted(FAIXAS))
    ap.add_argument("--status", default="draft", choices=sorted(STATUS))
    ap.add_argument("--nome", required=True, help="nome da release mostrado no Console")
    args = ap.parse_args(argv)
    token = os.environ.get("PLAY_ACCESS_TOKEN", "").strip()
    if not token:
        raise SystemExit("defina PLAY_ACCESS_TOKEN")
    with open(args.aab, "rb") as f:
        dados = f.read()
    codigo = enviar(token, args.pacote, dados, args.faixa, args.status, args.nome)
    print(f"enviado: {args.pacote} versionCode {codigo} → faixa {args.faixa} ({args.status})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
