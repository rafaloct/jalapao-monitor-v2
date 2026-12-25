#!/usr/bin/env python3
"""Guarda de infraestrutura: endereço e acesso de servidor não entram no repositório.

O repositório é público. Olha só as linhas ACRESCENTADAS desde --base e falha com:
  1. IP público (v4 ou v6);
  2. `root@` seguido de um servidor;
  3. caminho ou nome de chave de acesso (pasta .ssh, id_*, chaves em /root).

Linha que apareceu e saiu dentro do mesmo branch vira aviso, não falha: já foi
publicada, e corrigir o texto não resolve; é preciso trocar o que vazou.
O valor encontrado nunca é impresso: o log do CI também é público.

Pode: marcador (`<IP_DO_HOST>`, `$HOST`), IP privado e IP de documentação
(203.0.113.0/24). Exceção consciente: `infra-ok: motivo` na mesma linha.

Uso: python3 tooling/ci/infra_guard.py [--base origin/main]
Só biblioteca padrão.
"""
from __future__ import annotations

import argparse
import ipaddress
import re
import subprocess
import sys

IPV4 = re.compile(r"(?<![\w.])\d{1,3}(?:\.\d{1,3}){3}(?!\w|\.\d)")
IPV6 = re.compile(r"(?<![\w:.])[23][0-9a-f]{3}:[0-9a-f:]*[0-9a-f:](?![\w:])", re.I)
ROOT = re.compile(r"\broot@\[?([a-z0-9][\w.:-]*)", re.I)
CHAVE = re.compile(
    r"\.ssh/(?!known_hosts\b|config\b|authorized_keys\b)[\w.-]+"
    r"|\bid_(?:rsa|dsa|ecdsa|ed25519)(?!\.pub)\w*"
    r"|/root/[\w./-]*(?:key|secret|token|senha|password|\.pem)",
    re.I,
)
EXCECAO = re.compile(r"infra-ok:\s*\w.{4,}")
# Resolvedores públicos de DNS e "1.0.0.0", que aqui é número de versão.
IPS_LIVRES = {"1.1.1.1", "1.0.0.1", "8.8.8.8", "8.8.4.4", "1.0.0.0"}
# Borda da Cloudflare: é o que o DNS público já responde e não revela a origem.
REDES_LIVRES = [ipaddress.ip_network(r) for r in ("104.16.0.0/13", "104.24.0.0/14", "172.64.0.0/13")]
HOSTS_LIVRES = {"localhost", "127.0.0.1", "host", "servidor"}


def ip_publico(texto: str) -> bool:
    try:
        ip = ipaddress.ip_address(texto)
    except ValueError:
        return False
    return ip.is_global and texto not in IPS_LIVRES and not any(ip in r for r in REDES_LIVRES)


def problemas(linha: str) -> list[str]:
    if EXCECAO.search(linha):
        return []
    achados = []
    if any(ip_publico(m.group()) for r in (IPV4, IPV6) for m in r.finditer(linha)):
        achados.append("IP público")
    if any(m.group(1).lower().rstrip(".:") not in HOSTS_LIVRES for m in ROOT.finditer(linha)):
        achados.append("acesso root a servidor")
    if CHAVE.search(linha):
        achados.append("caminho ou nome de chave")
    return achados


def verificar(diff: str) -> list[tuple[str, int, str]]:
    """Lê um diff unificado e devolve (arquivo, linha, problema) do que foi acrescentado."""
    achados = []
    arquivo, numero, no_trecho = "?", 0, False
    for linha in diff.split("\n"):
        if linha.startswith("diff --git "):
            no_trecho = False
        elif linha.startswith("@@ "):
            no_trecho = True
            numero = int(re.search(r"\+(\d+)", linha).group(1))
        elif not no_trecho:
            if linha.startswith("+++ "):
                arquivo = linha[4:].rstrip("\t").strip('"').removeprefix("b/")
        elif linha.startswith("+"):
            achados += [(arquivo, numero, p) for p in problemas(linha[1:])]
            numero += 1
        elif linha.startswith(" "):
            numero += 1
    return achados


def git(*args: str) -> str:
    cmd = ["git", "-c", "core.quotepath=false", *args]
    return subprocess.run(cmd, check=True, capture_output=True).stdout.decode("utf-8", "replace")


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--base", default="origin/main", help="ref git de comparação (padrão: origin/main)")
    base = ap.parse_args(argv).base
    formato = ["-U0", "--no-color", "--no-ext-diff", "--no-textconv", "--src-prefix=a/", "--dst-prefix=b/"]
    finais = verificar(git("diff", *formato, f"{base}...HEAD"))
    commits = verificar(git("log", "-p", "--format=", *formato, f"{base}..HEAD"))
    ficaram = {(a, p) for a, _, p in finais}
    sairam = sorted({(a, p) for a, _, p in commits} - ficaram)
    for a, p in sairam:
        print(f"::warning::{a}: {p} passou por um commit deste branch; trate como exposto e troque")
    if finais:
        print(f"::error::{len(finais)} detalhe(s) de infraestrutura em linhas novas (valor omitido)")
        for a, n, p in finais:
            print(f"  - {a}:{n}: {p}")
        print(
            "\nO repositório é público. Troque por um marcador, como <IP_DO_HOST>, e guarde o "
            "valor real fora daqui. Se o branch já foi enviado, trate o valor como exposto. "
            "Exceção consciente: 'infra-ok: motivo' na mesma linha."
        )
        return 1
    print("ok: nenhum IP público, acesso root ou caminho de chave em linhas novas")
    return 0


if __name__ == "__main__":
    sys.exit(main())
