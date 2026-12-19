import datetime as dt

from app import crypto, tickets


def test_issue_and_verify_roundtrip():
    priv, pub = crypto.generate_place_keypair()
    t = tickets.issue("place_abc", "entrada_adulto", priv, valid_hours=12)
    assert t["payload"].startswith("JLPAY1:place_abc:")
    ok, reason = tickets.verify(t["payload"], t["signature"], pub)
    assert ok and reason == "ok"


def test_rejects_foreign_namespace():
    # Anti-conflito: voucher oficial/TTS/outro QR nunca valida como nosso
    for payload in ["VOUCHER:123:abc", "TTS:mateiros:x", "", "JLPAY1:a:b"]:
        parsed = tickets.parse_payload(payload)
        assert parsed is None


def test_rejects_wrong_key_and_tamper():
    priv, pub = crypto.generate_place_keypair()
    priv2, _pub2 = crypto.generate_place_keypair()
    t = tickets.issue("place_abc", "entrada", priv)
    ok, reason = tickets.verify(t["payload"], t["signature"], _pub2)
    assert not ok and reason == "bad_signature"
    tampered = t["payload"].replace("entrada", "vip")
    ok, reason = tickets.verify(tampered, t["signature"], pub)
    assert not ok


def test_expired_rejected():
    priv, pub = crypto.generate_place_keypair()
    # valid_hours negativo emite ticket ja expirado (assinatura valida, exp no passado)
    t = tickets.issue("p", "e", priv, valid_hours=-1)
    parsed = tickets.parse_payload(t["payload"])
    assert parsed is not None
    assert parsed["exp"] < dt.datetime.now(dt.UTC)
    ok, reason = tickets.verify(t["payload"], t["signature"], pub)
    assert not ok and reason == "expired"


def test_fernet_roundtrip():
    key = crypto.generate_fernet_key()
    enc = crypto.encrypt(key, "segredo-oauth")
    assert enc != "segredo-oauth"
    assert crypto.decrypt(key, enc) == "segredo-oauth"
