from functools import lru_cache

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
    mp_api_base: str = "https://api.mercadopago.com"
    mp_oauth_redirect_uri: str = (
        "https://jalapao-pay.ipexdesenvolvimento.cloud/oauth/callback"
    )
    public_base_url: str = "https://jalapao-pay.ipexdesenvolvimento.cloud"

    fee_percent: float = 0.01  # 1% taxa de gestao monetaria
    # Split na fonte via application_fee exige app com modelo Marketplace
    # (conta MP empresarial verificada). Enquanto a conta integradora for PF,
    # rodar com PAYAPI_MP_SPLIT_ENABLED=false: orders mp_link sao criados sem
    # application_fee e o fee e reconciliado a parte (modo degradado).
    # Mesmo com a flag ligada, rejeicao especifica do MP (application_fee)
    # dispara fallback automatico sem fee — o sistema se auto-cura.
    mp_split_enabled: bool = True
    ticket_valid_hours_default: int = 24
    # Chave compartilhada exigida em X-Device-Key nas rotas operacionais
    # (ver app/auth.py). Vazia = checagem desligada (transição).
    device_key: str = ""


@lru_cache
def get_settings() -> Settings:
    return Settings()
