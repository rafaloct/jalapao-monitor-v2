"""Chave de dispositivo do pay-api.

Rotas operacionais (pedidos, emissão/verificação de ingresso, chaves e
estado da conta Mercado Pago) exigem o header `X-Device-Key` igual a
PAYAPI_DEVICE_KEY. Quem chama: tablets (APK compilado com PAY_DEVICE_KEY) e
o proxy server-side do Hub (env PAY_API_DEVICE_KEY). Ficam abertas:
/health, GET da chave pública de ingresso (verificação offline), webhook do
Mercado Pago (assinado) e o fluxo OAuth no navegador (connect/callback).

Fail-closed: PAYAPI_DEVICE_KEY vazia ou só-espaços responde 503 nas rotas
operacionais (nunca libera sem autenticação). A transição antiga só volta
com PAYAPI_ALLOW_EMPTY_DEVICE_KEY=true explícito (default false), para
ambientes ainda sem a chave distribuída. /health segue aberto (200).
"""
import hmac
import logging

from fastapi import Header, HTTPException

from .config import get_settings

logger = logging.getLogger("jalapao_pay_api.auth")


def require_device_key(x_device_key: str | None = Header(default=None, alias="X-Device-Key")) -> None:
    settings = get_settings()
    expected = settings.device_key.strip()
    if not expected:
        if settings.allow_empty_device_key:
            logger.warning(
                "PAYAPI_DEVICE_KEY vazia e PAYAPI_ALLOW_EMPTY_DEVICE_KEY=true: "
                "rotas operacionais sem autenticação (transição explícita)"
            )
            return
        logger.error("PAYAPI_DEVICE_KEY vazia: rotas operacionais recusadas (fail-closed 503)")
        raise HTTPException(status_code=503, detail="PAYAPI_DEVICE_KEY não configurada")
    if not x_device_key or not hmac.compare_digest(x_device_key.encode(), expected.encode()):
        raise HTTPException(status_code=401, detail="chave de dispositivo ausente ou inválida")
