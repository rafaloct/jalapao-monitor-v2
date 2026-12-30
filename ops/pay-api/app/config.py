from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Config do pay-api — tudo via env com prefixo PAYAPI_.

    Segredos chegam via env do compose Dokploy (origem: Secret Manager /
    vault). Nunca commitados.
    """

    model_config = SettingsConfigDict(
        env_prefix="PAYAPI_", env_file=".env", extra="ignore"
    )

    database_url: str = (
        "postgresql+asyncpg://payapi:payapi@localhost:5432/payapi"
    )
    fernet_key: str = ""  # cryptography Fernet.generate_key() — obrigatoria em prod

    # Mercado Pago — credenciais do application integrador (platform).
    # Preenchimento #manual via Dev Dashboard enquanto o connector nao e OAuth.
    mp_client_id: str = ""
    mp_client_secret: str = ""
    mp_webhook_secret: str = ""  # x-signature HMAC secret do webhook
    # Fail-closed: secret vazio/so-espacos => webhook 503, salvo transicao
    # explicita PAYAPI_ALLOW_EMPTY_WEBHOOK_SECRET=true (default false).
    allow_empty_webhook_secret: bool = False
    mp_api_base: str = "https://api.mercadopago.com"
    mp_oauth_redirect_uri: str = (
        "https://jalapao-pay.ipexdesenvolvimento.cloud/oauth/callback"
    )
    public_base_url: str = "https://jalapao-pay.ipexdesenvolvimento.cloud"

    # Taxa da plataforma para quem usa o checkout do app (mp_link), em
    # basis points: 100 = 1%. Cobrada ALEM da taxa do Mercado Pago (que o MP
    # desconta do vendedor por conta propria). Env: PAYAPI_PLATFORM_FEE_BPS.
    # Substitui o antigo PAYAPI_FEE_PERCENT (0.01), agora ignorado.
    platform_fee_bps: int = Field(default=100, ge=0, le=1000)
    # Descricao exibida na fatura/extrato do comprador (MP quality check 107;
    # truncada em 22 caracteres conforme limite pratico das bandeiras).
    mp_statement_descriptor: str = "JALAPAO MON"
    # Split na fonte via application_fee exige app com modelo Marketplace
    # (conta MP empresarial verificada). Enquanto a conta integradora for PF,
    # rodar com PAYAPI_MP_SPLIT_ENABLED=false: orders mp_link sao criados sem
    # application_fee e o fee e reconciliado a parte (modo degradado).
    # Mesmo com a flag ligada, rejeicao especifica do MP (application_fee)
    # dispara fallback automatico sem fee — o sistema se auto-cura.
    mp_split_enabled: bool = True
    ticket_valid_hours_default: int = 24
    # Chave compartilhada exigida em X-Device-Key nas rotas operacionais
    # (ver app/auth.py). Fail-closed: vazia/so-espacos => 503, salvo
    # transicao explicita PAYAPI_ALLOW_EMPTY_DEVICE_KEY=true (default false).
    # Checkout acumulado TrioVia (#160): token da conta coletora PJ TrioVia.
    # Fail-closed: vazio => method=triovia_checkout recusado 503.
    triovia_collector_token: str = ""
    device_key: str = ""
    allow_empty_device_key: bool = False


@lru_cache
def get_settings() -> Settings:
    return Settings()
