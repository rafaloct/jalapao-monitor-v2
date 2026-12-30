#!/usr/bin/env python3
"""ACT-1 — geração de chave de ativação trial/demo (stdlib pura).

Espelha `hub/src/lib/activation-key.ts`: formato
`JM-XXXX-XXXX-XXXX-XXXX` (15 símbolos Crockford base32 = 75 bits +
checksum), servidor guarda só o hash. Este CLI é o caminho de gestão
enquanto não há painel: gera a chave, imprime UMA vez para entregar ao
atrativo e emite o JSON do registro `activation_keys` (só hash) para
inserir no PocketBase como admin/coordenador/superuser.

Uso:
    python3 tooling/activation_keys/activation_keys.py generate \
        --place-id <place> --label "Demo day — Fervedouro X" \
        --plan demo --trial-days 14 --max-devices 3 \
        --expires-at 2027-01-31T00:00:00Z

    # Com pepper (mesmo valor do ambiente do Hub, nunca no repo):
    ACTIVATION_KEY_PEPPER=... python3 ... generate ...

    python3 tooling/activation_keys/activation_keys.py verify JM-XXXX-...

Nenhuma chave real deve ser commitada, logada ou colada em issue/chat.
"""

from __future__ import annotations

import argparse
import hashlib
import hmac
import json
import os
import secrets
import sys

ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
PREFIX = "JM"
BODY_LEN = 15
TOTAL_LEN = BODY_LEN + 1


def _checksum(body: str) -> str:
    acc = sum(ALPHABET.index(ch) * (i + 1) for i, ch in enumerate(body)) % 32
    return ALPHABET[acc]


def format_key(compact: str) -> str:
    groups = [compact[i : i + 4] for i in range(0, len(compact), 4)]
    return PREFIX + "-" + "-".join(groups)


def generate_key() -> str:
    body = "".join(secrets.choice(ALPHABET) for _ in range(BODY_LEN))
    return format_key(body + _checksum(body))


def normalize_key(raw: str) -> str | None:
    s = "".join(raw.upper().split()).replace("-", "")
    if s.startswith(PREFIX):
        s = s[len(PREFIX) :]
    s = s.replace("O", "0").replace("I", "1").replace("L", "1")
    if len(s) != TOTAL_LEN or any(ch not in ALPHABET for ch in s):
        return None
    if _checksum(s[:BODY_LEN]) != s[BODY_LEN]:
        return None
    return s


def hash_key(compact: str, pepper: str | None) -> tuple[str, str]:
    if pepper:
        digest = hmac.new(
            pepper.encode(), compact.encode(), hashlib.sha256
        ).hexdigest()
        return digest, "hmac-sha256"
    return hashlib.sha256(compact.encode()).hexdigest(), "sha256"


def build_record(args: argparse.Namespace, key: str, pepper: str | None) -> dict:
    compact = normalize_key(key)
    assert compact is not None
    digest, alg = hash_key(compact, pepper)
    return {
        "key_hash": digest,
        "hash_alg": alg,
        "key_prefix": compact[:4],
        "label": args.label,
        "place_id": args.place_id,
        "plan": args.plan,
        "status": "active",
        "max_devices": args.max_devices,
        "trial_days": args.trial_days,
        "expires_at": args.expires_at,
        "created_by": args.created_by,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="cmd", required=True)

    gen = sub.add_parser("generate", help="gera chave + registro (só hash)")
    gen.add_argument("--place-id", required=True)
    gen.add_argument("--label", required=True)
    gen.add_argument("--plan", choices=["trial", "demo"], default="trial")
    gen.add_argument("--trial-days", type=int, default=14)
    gen.add_argument("--max-devices", type=int, default=3)
    gen.add_argument("--expires-at", required=True, help="ISO UTC, teto da chave")
    gen.add_argument("--created-by", default="")

    ver = sub.add_parser("verify", help="confere formato/checksum de uma chave")
    ver.add_argument("key")

    args = parser.parse_args(argv)
    if args.cmd == "verify":
        compact = normalize_key(args.key)
        print("válida" if compact else "inválida")
        return 0 if compact else 1

    if not (1 <= args.trial_days <= 365 and 1 <= args.max_devices <= 50):
        parser.error("trial-days 1..365 e max-devices 1..50")
    key = generate_key()
    record = build_record(args, key, os.environ.get("ACTIVATION_KEY_PEPPER") or None)
    # A chave em claro aparece só aqui, uma vez, para entrega ao atrativo.
    print(f"CHAVE (entregar ao atrativo, não guardar): {key}")
    print(json.dumps(record, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
