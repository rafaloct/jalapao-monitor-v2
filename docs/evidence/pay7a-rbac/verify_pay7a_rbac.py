#!/usr/bin/env python3
"""PAY-7a — verificacao da migration de RBAC no PocketBase via API HTTP.

Nao le data.db/sqlite (WAL pode esconder ou atrasar o estado real): todas as
checagens batem na API HTTP da instancia viva.

Uso:
    PB_URL=https://pb-jalapao-staging.ipexdesenvolvimento.cloud \
    PB_ADMIN_EMAIL=<superuser> PB_ADMIN_PASSWORD=<senha> \
    SEED_EMAIL=agente-e2e@example.invalid SEED_PASSWORD=<senha> \
    EXPECT_PLACE=hg806minn0x4irp \
    python verify_pay7a_rbac.py

Sem PB_ADMIN_* a checagem de schema (nivel superuser) sai como SKIP.
Sem SEED_* o script verifica o caminho "seed ausente" (esperado em prod).

Saida: linhas PASS/FAIL/SKIP por checagem; exit code 0 so se nao houver FAIL.
"""

import json
import os
import sys
import urllib.error
import urllib.request

PB_URL = os.environ.get("PB_URL", "").rstrip("/")
ADMIN_EMAIL = os.environ.get("PB_ADMIN_EMAIL", "")
ADMIN_PASSWORD = os.environ.get("PB_ADMIN_PASSWORD", "")
SEED_EMAIL = os.environ.get("SEED_EMAIL", "")
SEED_PASSWORD = os.environ.get("SEED_PASSWORD", "")
EXPECT_PLACE = os.environ.get("EXPECT_PLACE", "hg806minn0x4irp")

results = []


def report(status, name, detail=""):
    results.append((status, name))
    suffix = f" — {detail}" if detail else ""
    print(f"{status:5} {name}{suffix}")


def req(method, path, token=None, body=None):
    url = PB_URL + path
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(url, data=data, method=method)
    r.add_header("Content-Type", "application/json")
    # CF bloqueia o UA default `Python-urllib/*` (error 1010); UA neutro.
    r.add_header("User-Agent", "jalapao-verify/1.0")
    if token:
        r.add_header("Authorization", token)
    try:
        with urllib.request.urlopen(r, timeout=30) as resp:
            return resp.status, json.loads(resp.read() or b"{}")
    except urllib.error.HTTPError as e:
        try:
            payload = json.loads(e.read() or b"{}")
        except Exception:
            payload = {}
        return e.code, payload


def main():
    if not PB_URL:
        print("PB_URL obrigatorio", file=sys.stderr)
        sys.exit(2)

    # 1. health
    code, body = req("GET", "/api/health")
    report("PASS" if code == 200 else "FAIL", "health", f"HTTP {code}")

    # 2. schema (superuser)
    admin_token = None
    if ADMIN_EMAIL and ADMIN_PASSWORD:
        code, body = req(
            "POST",
            "/api/collections/_superusers/auth-with-password",
            body={"identity": ADMIN_EMAIL, "password": ADMIN_PASSWORD},
        )
        if code == 200:
            admin_token = body.get("token")
            report("PASS", "superuser auth", ADMIN_EMAIL)
        else:
            report("FAIL", "superuser auth", f"HTTP {code}")

        if admin_token:
            code, col = req("GET", "/api/collections/users", token=admin_token)
            if code != 200:
                report("FAIL", "users collection schema", f"HTTP {code}")
            else:
                fields = {f["name"]: f for f in col.get("fields", [])}
                pid = fields.get("place_id")
                report(
                    "PASS" if pid and pid.get("type") == "text" and not pid.get("required") else "FAIL",
                    "users.place_id text opcional",
                    json.dumps(pid) if pid else "ausente",
                )
                role = fields.get("role") or {}
                values = role.get("values") or []
                report(
                    "PASS" if "agente_arrecadador" in values else "FAIL",
                    "role enum contem agente_arrecadador",
                    ",".join(values),
                )
                cr = col.get("createRule") or ""
                ur = col.get("updateRule") or ""
                report(
                    "PASS" if "place_id:isset = false" in cr else "FAIL",
                    "createRule guarda place_id",
                    cr,
                )
                report(
                    "PASS" if "place_id:isset = false" in ur and "@request.auth.id" in ur else "FAIL",
                    "updateRule self + guarda place_id",
                    ur,
                )
    else:
        report("SKIP", "schema users (superuser)", "sem PB_ADMIN_*")

    # 3. seed agente
    seed_token = None
    if SEED_EMAIL and SEED_PASSWORD:
        code, body = req(
            "POST",
            "/api/collections/users/auth-with-password",
            body={"identity": SEED_EMAIL, "password": SEED_PASSWORD},
        )
        if code == 200:
            seed_token = body.get("token")
            rec = body.get("record", {})
            report("PASS", "seed auth", rec.get("email", ""))
            report(
                "PASS" if rec.get("role") == "agente_arrecadador" else "FAIL",
                "seed role=agente_arrecadador",
                repr(rec.get("role")),
            )
            report(
                "PASS" if rec.get("place_id") == EXPECT_PLACE else "FAIL",
                "seed place_id",
                repr(rec.get("place_id")),
            )
        else:
            report("FAIL", "seed auth", f"HTTP {code}")

        # 4. guardas via HTTP (self-service nao pode trocar role/place_id)
        if seed_token:
            uid = body["record"]["id"]
            code, _ = req(
                "PATCH", f"/api/collections/users/records/{uid}",
                token=seed_token, body={"place_id": "outro_place"},
            )
            report(
                "PASS" if code >= 400 else "FAIL",
                "updateRule rejeita place_id self",
                f"HTTP {code}",
            )
            code, _ = req(
                "PATCH", f"/api/collections/users/records/{uid}",
                token=seed_token, body={"role": "admin"},
            )
            report(
                "PASS" if code >= 400 else "FAIL",
                "updateRule rejeita role self",
                f"HTTP {code}",
            )
            # sanity: update legitimo continua permitido
            code, rec = req(
                "PATCH", f"/api/collections/users/records/{uid}",
                token=seed_token, body={"name": "Agente E2E"},
            )
            report(
                "PASS" if code == 200 else "FAIL",
                "updateRule permite update comum",
                f"HTTP {code}",
            )

        # createRule guarda (anonimo)
        code, _ = req(
            "POST", "/api/collections/users/records",
            body={
                "email": "anon-probe@example.invalid",
                "password": "probe-123456",
                "passwordConfirm": "probe-123456",
                "role": "admin",
            },
        )
        report(
            "PASS" if code >= 400 else "FAIL",
            "createRule rejeita role no body",
            f"HTTP {code}",
        )
        code, _ = req(
            "POST", "/api/collections/users/records",
            body={
                "email": "anon-probe@example.invalid",
                "password": "probe-123456",
                "passwordConfirm": "probe-123456",
                "place_id": EXPECT_PLACE,
            },
        )
        report(
            "PASS" if code >= 400 else "FAIL",
            "createRule rejeita place_id no body",
            f"HTTP {code}",
        )
    else:
        # seed ausente e o esperado fora de staging
        code, _ = req(
            "POST",
            "/api/collections/users/auth-with-password",
            body={"identity": "agente-e2e@example.invalid", "password": "x"},
        )
        report(
            "PASS" if code >= 400 else "FAIL",
            "seed ausente (esperado)",
            f"HTTP {code}",
        )

    fails = sum(1 for s, _ in results if s == "FAIL")
    skips = sum(1 for s, _ in results if s == "SKIP")
    print(f"\n{len(results) - fails - skips} PASS, {fails} FAIL, {skips} SKIP")
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
