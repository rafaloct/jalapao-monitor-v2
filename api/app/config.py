from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Config do scaffold — tudo via env com prefixo JALAPAO_API_."""

    model_config = SettingsConfigDict(
        env_prefix="JALAPAO_API_", env_file=".env", extra="ignore"
    )

    database_url: str = (
        "postgresql+asyncpg://postgres:postgres@localhost:5432/jalapao_api"
    )

    # Registro de tokens de comando (issue #170): JSON
    # {"<sha256-hex-do-token>": {"actor_id": ..., "role": ...,
    #  "place_ids": [...]}}. Vazio (default) = nenhum token valido e todo
    # comando de governanca e recusado (fail-closed). Ver app/auth.py.
    command_tokens_json: str = ""

@lru_cache
def get_settings() -> Settings:
    return Settings()
