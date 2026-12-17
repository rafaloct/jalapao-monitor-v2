"""Cliente Mercado Pago — Payments API (/v1/payments) + OAuth mp-connect.

Contrato escolhido (D1, verificado 2026-12-08): Payments API com
`application_fee` = split 1%. Orders API ainda NAO documenta split;
Checkout Pro exige app novo (fallback futuro p/ cartao sem tokenizacao).
"""
import httpx

from .config import get_settings


class MpError(RuntimeError):
    def __init__(self, status: int, body: str):
        super().__init__(f"MercadoPago {status}: {body[:300]}")
        self.status = status
        self.body = body


async def create_pix_payment(
    *,
    seller_access_token: str,
    amount_cents: int,
    description: str,
    external_reference: str,
    fee_cents: int,
    payer_email: str = "turista@ipexdesenvolvimento.cloud",
    idempotency_key: str | None = None,
) -> dict:
    """Cria pagamento PIX com application_fee (split 1%).

    Chamado com o access_token DO SELLER (conta do contratante, via OAuth
    mp-connect). `application_fee` credita a conta do integrador.
    Retorna o JSON da API (status, point_of_interaction com qr_code).
    """
    s = get_settings()
    payload = {
        "transaction_amount": round(amount_cents / 100, 2),
        "description": description[:230],
        "payment_method_id": "pix",
        "payer": {"email": payer_email},
        "external_reference": external_reference,
        "notification_url": f"{s.public_base_url}/webhooks/mp",
    }
    descriptor = s.mp_statement_descriptor.strip()[:22]
    if descriptor:
        payload["statement_descriptor"] = descriptor
    if fee_cents > 0:
        payload["application_fee"] = round(fee_cents / 100, 2)
    async with httpx.AsyncClient(timeout=20) as client:
        r = await client.post(
            f"{s.mp_api_base}/v1/payments",
            json=payload,
            headers={
                "Authorization": f"Bearer {seller_access_token}",
                "X-Idempotency-Key": idempotency_key or external_reference,
            },
        )
    if r.status_code >= 400:
        raise MpError(r.status_code, r.text)
    return r.json()


async def get_payment(seller_access_token: str, payment_id: str) -> dict:
    """Busca o pagamento pelo id — a fonte da verdade p/ o webhook."""
    async with httpx.AsyncClient(timeout=15) as client:
        r = await client.get(
            f"{get_settings().mp_api_base}/v1/payments/{payment_id}",
            headers={"Authorization": f"Bearer {seller_access_token}"},
        )
    if r.status_code >= 400:
        raise MpError(r.status_code, r.text)
    return r.json()


def build_oauth_url(client_id: str, redirect_uri: str, state: str) -> str:
    return (
        "https://auth.mercadopago.com.br/authorization"
        f"?client_id={client_id}&response_type=code&platform_id=mp"
        f"&redirect_uri={redirect_uri}&state={state}"
    )


async def exchange_oauth_code(code: str) -> dict:
    """Troca o code do callback por access/refresh token do seller."""
    s = get_settings()
    async with httpx.AsyncClient(timeout=20) as client:
        r = await client.post(
            f"{s.mp_api_base}/oauth/token",
            data={
                "client_id": s.mp_client_id,
                "client_secret": s.mp_client_secret,
                "grant_type": "authorization_code",
                "code": code,
                "redirect_uri": s.mp_oauth_redirect_uri,
            },
            headers={"Content-Type": "application/x-www-form-urlencoded"},
        )
    if r.status_code >= 400:
        raise MpError(r.status_code, r.text)
    return r.json()


async def refresh_oauth_token(refresh_token: str) -> dict:
    s = get_settings()
    async with httpx.AsyncClient(timeout=20) as client:
        r = await client.post(
            f"{s.mp_api_base}/oauth/token",
            data={
                "client_id": s.mp_client_id,
                "client_secret": s.mp_client_secret,
                "grant_type": "refresh_token",
                "refresh_token": refresh_token,
            },
            headers={"Content-Type": "application/x-www-form-urlencoded"},
        )
    if r.status_code >= 400:
        raise MpError(r.status_code, r.text)
    return r.json()
