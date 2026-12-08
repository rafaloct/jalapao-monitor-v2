"""Ticket comercial TLP1 — `JLPAY1:<place>:<tid>:<exp_epoch>:<prod>` + Ed25519.

Anti-conflito normativo (spec §1.2/§7): namespace proprio, assinatura do
place, nunca chamado de voucher/TTS, nunca bloqueia acesso — so registra.
"""
import datetime as dt
import secrets

from . import crypto
from .config import get_settings

COMMERCIAL_DISCLAIMER = "COMPROVANTE COMERCIAL — não é voucher oficial nem comprovante TTS"


def build_payload(place_id: str, ticket_id: str, exp: dt.datetime, product: str) -> str:
    return f"JLPAY1:{place_id}:{ticket_id}:{int(exp.timestamp())}:{product}"


def format_qr_text(payload: str, signature: str) -> str:
    return f"{payload}|{signature}"


def parse_qr_text(qr_text: str) -> tuple[str, str] | None:
    if "|" not in qr_text:
        return None
    payload, sig = qr_text.rsplit("|", 1)
    if not payload or not sig:
        return None
    return payload, sig


def parse_payload(payload: str) -> dict | None:
    parts = payload.split(":")
    if len(parts) != 5 or parts[0] != "JLPAY1":
        return None
    try:
        exp_ts = int(parts[3])
    except ValueError:
        return None
    return {
        "place_id": parts[1],
        "ticket_id": parts[2],
        "exp": dt.datetime.fromtimestamp(exp_ts, dt.UTC),
        "product": parts[4],
    }


def issue(
    place_id: str, product: str, priv_b64: str, valid_hours: int | None = None
) -> dict:
    hours = valid_hours or get_settings().ticket_valid_hours_default
    exp = dt.datetime.now(dt.UTC) + dt.timedelta(hours=hours)
    tid = secrets.token_hex(8)  # 16 hex chars, PB-safe
    payload = build_payload(place_id, tid, exp, product)
    sig = crypto.sign_payload(priv_b64, payload)
    return {
        "ticket_id": tid,
        "payload": payload,
        "signature": sig,
        "qr_text": format_qr_text(payload, sig),
        "valid_until": exp,
        "disclaimer": COMMERCIAL_DISCLAIMER,
    }


def verify(payload: str, signature: str, pub_b64: str) -> tuple[bool, str]:
    parsed = parse_payload(payload)
    if not parsed:
        return False, "not_jlpay1"
    if parsed["exp"] < dt.datetime.now(dt.UTC):
        return False, "expired"
    if not crypto.verify_payload(pub_b64, payload, signature):
        return False, "bad_signature"
    return True, "ok"
