"""Chave de dispositivo do pay-api.

Rotas operacionais (pedidos, emissão/verificação de ingresso, chaves e
estado da conta Mercado Pago) exigem o header `X-Device-Key` igual a
PAYAPI_DEVICE_KEY. Quem chama: tablets (APK compilado com PAY_DEVICE_KEY) e
o proxy server-side do Hub (env PAY_API_DEVICE_KEY). Ficam abertas:
/health, GET da chave pública de ingresso (verificação offline), webhook do
Mercado Pago (assinado) e o fluxo OAuth no navegador (connect/callback).

Transição: com PAYAPI_DEVICE_KEY vazia a checagem fica desligada (registra
aviso), para publicar o código antes de distribuir a chave.
"""
import hmac
import logging

from fastapi import Header, HTTPException

from .config import get_settings

logger = logging.getLogger("jalapao_pay_api.auth")


def require_device_key(x_device_key: str | None = Header(default=None, alias="X-Device-Key")) -> None:
    expected = get_settings().device_key
    if not expected:
        logger.warning("PAYAPI_DEVICE_KEY vazia: rotas operacionais sem autenticação (modo de transição)")
        return
    if not x_device_key or not hmac.compare_digest(x_device_key.encode(), expected.encode()):
        raise HTTPException(status_code=401, detail="chave de dispositivo ausente ou inválida")
