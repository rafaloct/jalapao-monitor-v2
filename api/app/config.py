from functools import lru_cache
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Config do scaffold — tudo via env com prefixo JALAPAO_API_."""

    model_config = SettingsConfigDict(
        env_prefix="JALAPAO_API_", env_file=".env", extra="ignore"
    )

    database_url: str = (
        "postgresql+asyncpg://postgres:postgres@localhost:5432/jalapao_api"
    )

    # -- backend de persistencia ----------------------------------------------
    # "postgres" (default): caminho autoritativo GH-116 — evento persistido na
    # serie imutavel `events`. "shadow": modo produtor do pipeline Fase 1
    # Sombra GCP (docs/architecture/GCP-SOUTHAMERICA-EAST1.md §1, GCP-3B) —
    # POST publica o envelope no Pub/Sub e GET le a confirmacao do ledger
    # Firestore gravado pela Cloud Function `ingest_idempotente`.
    backend: Literal["postgres", "shadow"] = "postgres"

    # -- GCP shadow (so valem com backend="shadow") ----------------------------
    gcp_project: str = ""
    pubsub_topic: str = "jalapao-ingest"
    firestore_ledger_collection: str = "idempotency_ledger"
    # Colecao auxiliar escrita pela propria API no publish: mapeia
    # idempotency_key -> actor_id/device_id para reconstruir o doc id do
    # ledger (`TENANT#t#IDEMP#actor#device#key`), que nao e derivavel so da
    # chave e nao tem campo `.where` consultavel no doc persistido.
    firestore_lookup_collection: str = "idempotency_lookup"
    # Tenant usado quando a autenticacao nao fornece claim tenant_id
    # (auth_mode="none" — deploy interno dev/sombra single-tenant).
    default_tenant: str = "jalapao"

    # -- autenticacao ---------------------------------------------------------
    # "none" (default): sem verificacao — desenvolvimento local e o deploy
    # sombra interno. "identity_platform": exige Bearer JWT do Identity
    # Platform (iss https://securetoken.google.com/<gcp_project>, aud =
    # gcp_project); claims `tenant_id`/`role` vem dos custom claims.
    auth_mode: Literal["none", "identity_platform"] = "none"


@lru_cache
def get_settings() -> Settings:
    return Settings()
