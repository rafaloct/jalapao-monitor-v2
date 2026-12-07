"""Autenticacao — modos `none` e `identity_platform` (GCP-3B).

`auth_mode="none"` (default): `resolve_claims` retorna None — caminho
postgres e desenvolvimento local inalterados.

`auth_mode="identity_platform"`: exige `Authorization: Bearer <ID-token>`
do Identity Platform — RS256, JWKS do endpoint securetoken do Google,
`iss = https://securetoken.google.com/<gcp_project>` e `aud = gcp_project`.
A verificacao usa `google.oauth2.id_token.verify_firebase_token`
(google-auth — dependencia leve ja trazida pelos SDKs GCP; o import e
lazy dentro do closure para nao exigir o SDK fora do extra `shadow`).

Custom claims `tenant_id`/`role` (spec GCP §1, mesma matriz de papeis)
chegam como campos top-level do payload decodificado. `tenant_id` ausente
no token cai no `default_tenant` no router — claim vazio nao rejeita a
request (RBAC por papel fica na camada de autorizacao posterior, #13).

Injetavel para testes: `get_token_verifier` e uma dependency FastAPI —
`app.dependency_overrides[get_token_verifier]` troca o callable
`(token) -> claims` sem tocar no SDK.
"""

from collections.abc import Callable
from typing import Any

from fastapi import Depends, Header, HTTPException
from pydantic import BaseModel

from .config import Settings, get_settings

TokenVerifier = Callable[[str], dict[str, Any]]

_BEARER_PREFIX = "Bearer "


class IdentityClaims(BaseModel):
    """Recorte dos claims do ID token do Identity Platform."""

    subject: str = ""
    tenant_id: str | None = None
    role: str | None = None
    raw: dict[str, Any] = {}


def get_token_verifier(
    settings: Settings = Depends(get_settings),
) -> TokenVerifier:
    """Dependency — callable (token) -> claims decodificados.

    O import do google-auth fica dentro do closure: construir o verifier e
    gratis e nao exige o SDK; so uma verificacao real de token importa.
    """
    audience = settings.gcp_project

    def _verify(token: str) -> dict[str, Any]:
        # Lazy: google-auth so e exigido quando auth_mode=identity_platform.
        from google.auth.transport import requests as google_requests
        from google.oauth2 import id_token

        # verify_firebase_token confere RS256 via JWKS securetoken,
        # exp, iss=securetoken.google.com/<audience> e aud=audience.
        return id_token.verify_firebase_token(
            token, google_requests.Request(), audience=audience
        )

    return _verify


def _unauthorized(code: str, message: str) -> HTTPException:
    return HTTPException(
        status_code=401,
        detail={"code": code, "message": message},
        headers={"WWW-Authenticate": "Bearer"},
    )


async def resolve_claims(
    authorization: str | None = Header(default=None),
    settings: Settings = Depends(get_settings),
    verifier: TokenVerifier = Depends(get_token_verifier),
) -> IdentityClaims | None:
    """Dependency comum aos endpoints de comando.

    Retorna None com auth_mode="none"; com "identity_platform" exige um
    Bearer valido e devolve os claims (401 em token ausente/malformado/
    invalido — divergencia de posse/escopo e 403, fora do escopo aqui).
    """
    if settings.auth_mode == "none":
        return None

    if not authorization or not authorization.startswith(_BEARER_PREFIX):
        raise _unauthorized(
            "AUTH_TOKEN_MISSING",
            "Authorization: Bearer <Identity-Platform-ID-token> obrigatorio",
        )
    token = authorization[len(_BEARER_PREFIX) :].strip()
    if not token:
        raise _unauthorized("AUTH_TOKEN_MISSING", "Bearer token vazio")

    try:
        claims = verifier(token)
    except Exception:
        raise _unauthorized(
            "AUTH_TOKEN_INVALID", "ID token do Identity Platform invalido"
        )
    return IdentityClaims(
        subject=str(claims.get("sub") or ""),
        tenant_id=claims.get("tenant_id"),
        role=claims.get("role"),
        raw=dict(claims),
    )
