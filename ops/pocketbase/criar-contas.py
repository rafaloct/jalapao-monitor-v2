#!/usr/bin/env python3
"""Cria (ou atualiza a senha de) contas do PocketBase para gestão e postos.

Uso, na VM de produção (ou em staging), por quem tem a senha de superuser:

    python3 ops/pocketbase/criar-contas.py --pb https://pb-jalapao.ipexdesenvolvimento.cloud \
        --gestor gestor@exemplo.org --postos 4

- Pede o e-mail e a senha do superuser no terminal (nada vai para o histórico).
- Gera senhas aleatórias fortes e as mostra UMA vez, só neste terminal.
  Guarde-as num gerenciador de senhas ou nas variáveis do Dokploy.
- Contas de posto: `posto-01@jalapao-monitor.invalid`, ... com papel `operador`
  (domínio .invalid: nunca recebe e-mail; serve só como identificador).
- Conta existente com o mesmo e-mail: a senha é trocada (o papel também).
- Não grava nada em disco e não depende de bibliotecas fora do Python.

Guardar no Google Secret Manager (recomendado, rode no Cloud Shell):

    python3 ops/pocketbase/criar-contas.py --pb https://pb-jalapao.ipexdesenvolvimento.cloud \
        --gcp-project jalapao-monitor-v2 --trocar-superuser voce@exemplo.org \
        --gestor voce@exemplo.org --postos 4 --servico

- Com --gcp-project nenhuma senha aparece na tela: cada conta vira um secret
  `jalapao-conta-<...>` (JSON com email, senha e papel). Consultar depois:
      gcloud secrets versions access latest --secret=jalapao-conta-posto-01 --project=jalapao-monitor-v2
  ou no console: Segurança → Secret Manager.
- --trocar-superuser gera uma senha nova para o superuser, aplica na VM pelo
  túnel IAP (docker exec, senha pela entrada padrão, nunca na linha de
  comando) e guarda em `jalapao-pb-superuser`. Nas próximas rodadas o
  script lê o superuser desse secret, sem perguntar nada.

Papéis aceitos pelo schema: ver users.role em docs/POCKETBASE_SCHEMA.md.
"""
from __future__ import annotations

import argparse
import getpass
import json
import re
import secrets
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request

POSTO_DOMAIN = "jalapao-monitor.invalid"
ROLES = {
    "operador", "gerente", "coordenador", "pesquisador", "agencia_guia",
    "display_tv", "turista", "admin", "gestor", "lideranca_comunitaria",
    "agente_arrecadador",
}


def gerar_senha() -> str:
    # 18 bytes → 24 caracteres URL-safe; fácil de copiar, difícil de adivinhar.
    return secrets.token_urlsafe(18)


EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$")
SUPERUSER_SECRET = "jalapao-pb-superuser"


def gcloud(args: list[str], entrada: str | None = None, checar: bool = True) -> subprocess.CompletedProcess:
    return subprocess.run(["gcloud", *args], input=entrada, text=True, capture_output=True, check=checar)


class Cofre:
    """Google Secret Manager via gcloud (identidade de quem roda)."""

    def __init__(self, projeto: str):
        self.projeto = projeto
        gcloud(["services", "enable", "secretmanager.googleapis.com", f"--project={projeto}", "--quiet"])

    @staticmethod
    def nome_da_conta(email: str) -> str:
        local = email.split("@")[0] if email.endswith(f"@{POSTO_DOMAIN}") else email
        return "jalapao-conta-" + re.sub(r"[^a-z0-9]+", "-", local.lower()).strip("-")

    def ler(self, nome: str) -> dict | None:
        r = gcloud(["secrets", "versions", "access", "latest", f"--secret={nome}", f"--project={self.projeto}"], checar=False)
        if r.returncode != 0:
            return None
        try:
            return json.loads(r.stdout)
        except ValueError:
            return None

    def gravar(self, nome: str, valor: dict) -> None:
        existe = gcloud(["secrets", "describe", nome, f"--project={self.projeto}"], checar=False).returncode == 0
        if not existe:
            gcloud(["secrets", "create", nome, f"--project={self.projeto}", "--replication-policy=automatic",
                    "--labels=app=jalapao-monitor", "--quiet"])
        gcloud(["secrets", "versions", "add", nome, f"--project={self.projeto}", "--data-file=-", "--quiet"],
               entrada=json.dumps(valor))


def trocar_superuser(email: str, vm: str, zona: str, projeto: str) -> str:
    """Senha nova do superuser aplicada na VM; a senha vai pela entrada padrão."""
    if not EMAIL_RE.match(email):
        raise SystemExit(f"e-mail de superuser inválido: {email!r}")
    senha = gerar_senha()
    remoto = ("sudo docker exec -i vm-pocketbase-1 sh -c "
              f"'IFS= read -r P; /pb/pocketbase superuser upsert {email} \"$P\" --dir=/pb/pb_data >/dev/null'")
    r = gcloud(["compute", "ssh", vm, f"--zone={zona}", f"--project={projeto}", "--tunnel-through-iap", "--quiet",
                f"--command={remoto}"], entrada=senha + "\n", checar=False)
    if r.returncode != 0:
        raise SystemExit(f"troca do superuser na VM falhou: {r.stderr.strip()[-300:]}")
    return senha


def chamar(base: str, metodo: str, caminho: str, token: str | None = None, corpo: dict | None = None):
    dados = None if corpo is None else json.dumps(corpo).encode()
    req = urllib.request.Request(base.rstrip("/") + caminho, data=dados, method=metodo)
    req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("Authorization", token)
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            return resp.status, json.loads(resp.read() or b"{}")
    except urllib.error.HTTPError as err:
        try:
            return err.code, json.loads(err.read() or b"{}")
        except ValueError:
            return err.code, {}


def plano(gestores: list[str], postos: int, coordenadores: list[str], servico: bool = False) -> list[tuple[str, str, str]]:
    """(email, papel, nome) de cada conta pedida."""
    contas = [(e.strip().lower(), "gestor", "Gestor") for e in gestores]
    contas += [(e.strip().lower(), "coordenador", "Coordenação") for e in coordenadores]
    contas += [
        (f"posto-{i:02d}@{POSTO_DOMAIN}", "operador", f"Posto {i:02d}")
        for i in range(1, postos + 1)
    ]
    if servico:
        # Conta de leitura do Hub (PB_SERVICE_EMAIL/PB_SERVICE_PASSWORD no
        # servidor do Hub). Papel pesquisador: só leitura na matriz de acesso.
        contas.append((f"hub-servico@{POSTO_DOMAIN}", "pesquisador", "Hub (serviço)"))
    vistos = set()
    for email, papel, _ in contas:
        if "@" not in email:
            raise SystemExit(f"e-mail inválido: {email!r}")
        if papel not in ROLES:
            raise SystemExit(f"papel desconhecido: {papel}")
        if email in vistos:
            raise SystemExit(f"e-mail repetido: {email}")
        vistos.add(email)
    return contas


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--pb", required=True, help="URL do PocketBase (https://...)")
    ap.add_argument("--gestor", action="append", default=[], help="e-mail de conta gestor (repita para mais)")
    ap.add_argument("--coordenador", action="append", default=[], help="e-mail de conta coordenador")
    ap.add_argument("--postos", type=int, default=0, help="quantas contas de posto (operador) criar")
    ap.add_argument("--servico", action="store_true", help="cria/renova a conta de serviço do Hub")
    ap.add_argument("--superuser-email", help="e-mail do superuser (senão, pergunta)")
    ap.add_argument("--gcp-project", help="guarda as senhas no Secret Manager deste projeto (não mostra na tela)")
    ap.add_argument("--trocar-superuser", metavar="EMAIL", help="gera e aplica senha nova do superuser na VM (exige --gcp-project)")
    ap.add_argument("--vm", default="jalapao-prod")
    ap.add_argument("--zona", default="southamerica-east1-a")
    args = ap.parse_args(argv)
    if args.trocar_superuser and not args.gcp_project:
        raise SystemExit("--trocar-superuser exige --gcp-project (a senha nova precisa ficar guardada)")
    cofre = Cofre(args.gcp_project) if args.gcp_project else None

    if args.postos < 0 or args.postos > 99:
        raise SystemExit("--postos deve ficar entre 0 e 99")
    contas = plano(args.gestor, args.postos, args.coordenador, args.servico)
    if not contas and not args.trocar_superuser:
        raise SystemExit("nada a criar: use --gestor, --coordenador, --postos, --servico e/ou --trocar-superuser")

    if args.trocar_superuser:
        nova = trocar_superuser(args.trocar_superuser, args.vm, args.zona, args.gcp_project)
        try:
            cofre.gravar(SUPERUSER_SECRET, {"email": args.trocar_superuser, "password": nova, "role": "superuser"})
        except subprocess.CalledProcessError as err:
            # A senha já vale na VM: sem cofre, o único jeito de não perdê-la é mostrar.
            print(f"ATENÇÃO: senha nova do superuser aplicada, mas não gravada ({err.stderr.strip()[-200:]}).", file=sys.stderr)
            print(f"Senha do superuser: {nova}", file=sys.stderr)
            return 1
        print(f"superuser {args.trocar_superuser}: senha nova guardada em {SUPERUSER_SECRET}")
        if not contas:
            return 0

    guardado = cofre.ler(SUPERUSER_SECRET) if cofre and not args.superuser_email else None
    if guardado:
        su_email, su_senha = guardado["email"], guardado["password"]
    else:
        su_email = args.superuser_email or input("E-mail do superuser: ").strip()
        su_senha = getpass.getpass("Senha do superuser: ")
    status, body = chamar(args.pb, "POST", "/api/collections/_superusers/auth-with-password",
                          corpo={"identity": su_email, "password": su_senha})
    if status != 200 or "token" not in body:
        print(f"login do superuser falhou (HTTP {status})", file=sys.stderr)
        return 1
    token = body["token"]

    resultado = []
    for email, papel, nome in contas:
        senha = gerar_senha()
        filtro = urllib.parse.quote(f'email = "{email}"')
        st, achado = chamar(args.pb, "GET", f"/api/collections/users/records?perPage=1&filter={filtro}", token)
        if st != 200:
            print(f"{email}: erro ao procurar (HTTP {st})", file=sys.stderr)
            return 1
        payload = {"password": senha, "passwordConfirm": senha, "role": papel, "name": nome, "verified": True}
        itens = achado.get("items") or []
        if itens:
            st, resp = chamar(args.pb, "PATCH", f"/api/collections/users/records/{itens[0]['id']}", token, payload)
            acao = "senha trocada"
        else:
            st, resp = chamar(args.pb, "POST", "/api/collections/users/records", token, {**payload, "email": email})
            acao = "criada"
        if st != 200:
            print(f"{email}: falhou (HTTP {st}) {json.dumps(resp.get('data', {}))}", file=sys.stderr)
            return 1
        resultado.append((email, papel, senha, acao))

    if cofre:
        print()
        falhou = False
        for email, papel, senha, acao in resultado:
            nome = Cofre.nome_da_conta(email)
            try:
                cofre.gravar(nome, {"email": email, "password": senha, "role": papel})
                print(f"  {email}  {papel:<12} ({acao}) → secret {nome}")
            except subprocess.CalledProcessError as err:
                # A senha já vale no PocketBase: mostrar é o único jeito de não perdê-la.
                falhou = True
                print(f"  {email}  {papel:<12} ({acao}) — NÃO gravada no cofre ({err.stderr.strip()[-120:]}); "
                      f"senha: {senha}", file=sys.stderr)
        if falhou:
            return 1
        print(f"\nConsultar: gcloud secrets versions access latest --secret=<nome> --project={args.gcp_project}")
        return 0

    largura = max(len(e) for e, *_ in resultado)
    print("\nGuarde agora — estas senhas não aparecem de novo:\n")
    for email, papel, senha, acao in resultado:
        print(f"  {email.ljust(largura)}  {papel:<12} {senha}   ({acao})")
    print()
    return 0


if __name__ == "__main__":
    sys.exit(main())
