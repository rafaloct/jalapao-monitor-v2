"""Crypto helpers — Fernet para segredos em repouso, Ed25519 para tickets TLP1."""
import base64

from cryptography.fernet import Fernet
from nacl.signing import SigningKey


def fernet_from_key(key: str) -> Fernet:
    if not key:
        raise RuntimeError("PAYAPI_FERNET_KEY nao configurada")
    return Fernet(key.encode() if isinstance(key, str) else key)


def encrypt(key: str, value: str) -> str:
    return fernet_from_key(key).encrypt(value.encode()).decode()


def decrypt(key: str, token: str) -> str:
    return fernet_from_key(key).decrypt(token.encode()).decode()


def generate_fernet_key() -> str:
    return Fernet.generate_key().decode()


# --- Tickets TLP1 (Ed25519) ---

def generate_place_keypair() -> tuple[str, str]:
    """Retorna (privada_b64, publica_b64) — a privada fica no pay-api."""
    sk = SigningKey.generate()
    return (
        base64.b64encode(bytes(sk)).decode(),
        base64.b64encode(bytes(sk.verify_key)).decode(),
    )


def sign_payload(priv_b64: str, payload: str) -> str:
    sk = SigningKey(base64.b64decode(priv_b64))
    return base64.urlsafe_b64encode(sk.sign(payload.encode()).signature).decode()


def verify_payload(pub_b64: str, payload: str, signature_b64: str) -> bool:
    from nacl.signing import VerifyKey
    from nacl.exceptions import BadSignatureError

    try:
        vk = VerifyKey(base64.b64decode(pub_b64))
        vk.verify(payload.encode(), base64.urlsafe_b64decode(signature_b64))
        return True
    except (BadSignatureError, Exception):
        return False
