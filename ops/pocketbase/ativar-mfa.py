#!/usr/bin/env python3
"""LGPD-8: status/ativação/desativação do MFA no PocketBase (gate humano).

O MFA (admin, coordenador, contas com acesso a pagamento e superusers)
NÃO é ligado por migration/deploy — a migration
`1798800000_lgpd8_mfa_preset` só grava regra/durações com `enabled`
preservado. Ligar exige SMTP funcionando (segundo fator é OTP por
e-mail) e e-mail entregável em toda conta privilegiada; este script é o
guard dessa ativação: sem os pré-requisitos ele recusa, sem tocar nada.

Uso (quem tem a senha de superuser; nada é gravado em disco):

    python3 ops/pocketbase/ativar-mfa.py --pb https://<pb>            # status
    python3 ops/pocketbase/ativar-mfa.py --pb https://<pb> --ativar
    python3 ops/pocketbase/ativar-mfa.py --pb https://<pb> --desativar

Runbook completo (pré-requisitos, prova, rollback):
docs/security/MFA_RUNBOOK.md
"""
from __future__ import annotations

import argparse
import getpass
import json
import sys
import urllib.error
import urllib.parse
import urllib.request

MFA_ROLES = ("admin", "coordenador", "gestor", "agente_arrecadador")
MFA_RULE_USERS = " || ".join(f'role = "{r}"' for r in MFA_ROLES)
MFA_DURATION_S = 1800
OTP_DURATION_S = 300
OTP_LENGTH = 8


def req(base, method, path, body=None, token=None):
    r = urllib.request.Request(
        base + path,
        method=method,
        data=json.dumps(body).encode() if body is not None else None,
        headers={
            "Content-Type": "application/json",
            **({"Authorization": token} if token else {}),
        },
    )
    try:
        with urllib.request.urlopen(r) as resp:
            return resp.status, json.loads(resp.read() or b"{}")
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"{}")


def entregavel(email: str) -> bool:
    return bool(email) and "@" in email and not email.endswith(".invalid")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--pb", required=True, help="URL base do PocketBase")
    grupo = ap.add_mutually_exclusive_group()
    grupo.add_argument("--ativar", action="store_true")
    grupo.add_argument("--desativar", action="store_true")
    args = ap.parse_args()
    base = args.pb.rstrip("/")

    email = input("E-mail do superuser: ").strip()
    senha = getpass.getpass("Senha do superuser: ")
    s, auth = req(base, "POST", "/api/collections/_superusers/auth-with-password",
                  {"identity": email, "password": senha})
    if s != 200:
        # Com MFA já ativo o login de superuser também desafia: o status
        # continua legível depois de concluir o OTP no Admin UI; aqui só
        # reportamos o bloqueio exato, sem tentar contornar.
        if isinstance(auth, dict) and auth.get("mfaId"):
            print("Superuser já está sob MFA (desafio mfaId). Conclua o OTP "
                  "no Admin UI; este script não contorna o segundo fator.")
        else:
            print(f"Login de superuser recusado (HTTP {s}).")
        return 1
    token = auth["token"]

    s, settings = req(base, "GET", "/api/settings", token=token)
    smtp = settings.get("smtp", {}) if s == 200 else {}
    cols = {}
    for nome in ("users", "_superusers"):
        s, col = req(base, "GET", f"/api/collections/{nome}", token=token)
        if s != 200:
            print(f"Collection {nome} ilegível (HTTP {s}).")
            return 1
        cols[nome] = col

    # Contas privilegiadas e entregabilidade do e-mail (enrollment).
    filtro = " || ".join(f'role = "{r}"' for r in MFA_ROLES)
    q = urllib.parse.urlencode({"perPage": 200, "filter": filtro,
                                "fields": "email,role"})
    s, lista = req(base, "GET", f"/api/collections/users/records?{q}", token=token)
    privilegiadas = lista.get("items", []) if s == 200 else []
    sem_email = [u for u in privilegiadas if not entregavel(u.get("email", ""))]

    print(f"SMTP: enabled={bool(smtp.get('enabled'))} host={smtp.get('host') or '-'}")
    for nome, col in cols.items():
        mfa, otp = col.get("mfa", {}), col.get("otp", {})
        print(f"{nome}: mfa.enabled={bool(mfa.get('enabled'))} "
              f"mfa.rule={mfa.get('rule')!r} otp.enabled={bool(otp.get('enabled'))}")
    print(f"Contas privilegiadas ({', '.join(MFA_ROLES)}): {len(privilegiadas)}; "
          f"sem e-mail entregável: {len(sem_email)}")
    for u in sem_email:
        print(f"  - {u.get('email')} ({u.get('role')})")

    if not args.ativar and not args.desativar:
        print("Status apenas — nada alterado. Ativar: --ativar (ver runbook).")
        return 0

    if args.ativar:
        bloqueios = []
        if not smtp.get("enabled"):
            bloqueios.append("SMTP desativado nas settings do PB "
                             "(OTP por e-mail não seria entregue)")
        if sem_email:
            bloqueios.append("conta(s) privilegiada(s) sem e-mail entregável "
                             "ficariam trancadas fora")
        if not entregavel(email):
            bloqueios.append("e-mail do superuser não é entregável")
        if bloqueios:
            print("ATIVAÇÃO RECUSADA — gate LGPD-8:")
            for b in bloqueios:
                print(f"  - {b}")
            return 2

    for nome, col in cols.items():
        regra = MFA_RULE_USERS if nome == "users" else ""
        col["mfa"] = {"enabled": bool(args.ativar), "rule": regra,
                      "duration": MFA_DURATION_S}
        otp = col.get("otp", {})
        col["otp"] = {"enabled": bool(args.ativar), "duration": OTP_DURATION_S,
                      "length": OTP_LENGTH,
                      "emailTemplate": otp.get("emailTemplate")}
        s, r = req(base, "PATCH", f"/api/collections/{col['id']}", col, token)
        if s != 200:
            print(f"PATCH {nome} falhou (HTTP {s}): {r.get('message')}")
            return 1
        print(f"{nome}: mfa.enabled={bool(args.ativar)} aplicado.")
    print("Prove o login privilegiado (senha → código por e-mail) e o de "
          "operador (sem código) antes de considerar o gate cumprido.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
