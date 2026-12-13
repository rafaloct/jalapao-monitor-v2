"""OAuth mp-connect (PAY-2) — contratante autoriza a plataforma na conta MP.

Nao-exclusividade (spec §1.1): conectar MP e opt-in; desconectar remove tokens
MP mas preserva chaves Ed25519 de tickets comerciais e historico.
"""
import datetime as dt
import secrets

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import RedirectResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import crypto, models, mp
from ..config import get_settings
from ..db import get_session

from ..auth import require_device_key

router = APIRouter(prefix="/oauth", tags=["oauth"])
STATE_TTL_MIN = 15
EXPIRING_WARN_DAYS = 30


def _as_utc(value: dt.datetime | None) -> dt.datetime | None:
    if value is None:
        return None
    return value if value.tzinfo is not None else value.replace(tzinfo=dt.UTC)


@router.get("/connect")
async def connect(
    place_id: str = Query(min_length=1, max_length=64),
    consent_terms_version: str = Query(default="v1", max_length=32),
    session: AsyncSession = Depends(get_session),
):
    s = get_settings()
    if not s.mp_client_id:
        raise HTTPException(503, "PAYAPI_MP_CLIENT_ID nao configurado (#manual)")
    state = secrets.token_urlsafe(32)
    session.add(
        models.OauthState(
            state=state,
            place_id=place_id,
            consent_terms_version=consent_terms_version,
            expires_at=dt.datetime.now(dt.UTC) + dt.timedelta(minutes=STATE_TTL_MIN),
        )
    )
    await session.commit()
    return RedirectResponse(
        mp.build_oauth_url(s.mp_client_id, s.mp_oauth_redirect_uri, state)
    )


@router.get("/callback")
async def callback(
    code: str | None = None,
    state: str | None = None,
    session: AsyncSession = Depends(get_session),
):
    if not code or not state:
        raise HTTPException(400, "code/state ausentes")
    row = (
        await session.execute(
            select(models.OauthState).where(models.OauthState.state == state)
        )
    ).scalar_one_or_none()
    now = dt.datetime.now(dt.UTC)
    if not row or row.consumed or _as_utc(row.expires_at) < now:
        raise HTTPException(400, "state invalido ou expirado")
    row.consumed = True

    try:
        token = await mp.exchange_oauth_code(code)
    except mp.MpError as e:
        await session.commit()  # state consumido mesmo em erro MP (anti-replay)
        raise HTTPException(502, f"Mercado Pago OAuth: {e}") from e

    s = get_settings()
    acct = (
        await session.execute(
            select(models.PaymentAccount).where(
                models.PaymentAccount.place_id == row.place_id
            )
        )
    ).scalar_one_or_none() or models.PaymentAccount(place_id=row.place_id)

    # Preserva par Ed25519 existente para nao invalidar tickets offline ja emitidos
    if not acct.ticket_priv_enc or not acct.ticket_pub:
        priv, pub = crypto.generate_place_keypair()
        acct.ticket_priv_enc = crypto.encrypt(s.fernet_key, priv)
        acct.ticket_pub = pub

    acct.mp_user_id = token.get("user_id")
    acct.access_token_enc = crypto.encrypt(s.fernet_key, token["access_token"])
    acct.refresh_token_enc = (
        crypto.encrypt(s.fernet_key, token["refresh_token"])
        if token.get("refresh_token")
        else None
    )
    acct.token_expires_at = now + dt.timedelta(
        seconds=int(token.get("expires_in", 15552000))
    )
    acct.consent_terms_version = row.consent_terms_version
    acct.status = "active"
    session.add(acct)
    await session.commit()
    return {
        "status": "connected",
        "place_id": row.place_id,
        "mp_user_id": acct.mp_user_id,
        "consent_terms_version": acct.consent_terms_version,
        "token_expires_at": acct.token_expires_at.isoformat(),
        "ticket_pub": acct.ticket_pub,
    }


@router.get("/status/{place_id}", dependencies=[Depends(require_device_key)])
async def status(place_id: str, session: AsyncSession = Depends(get_session)):
    acct = (
        await session.execute(
            select(models.PaymentAccount).where(
                models.PaymentAccount.place_id == place_id
            )
        )
    ).scalar_one_or_none()
    if not acct:
        return {
            "place_id": place_id,
            "connected": False,
            "status": "unconfigured",
            "mp_user_id": None,
            "consent_terms_version": None,
            "token_expires_at": None,
            "expiring_soon": False,
            "has_ticket_keys": False,
            "ticket_pub": None,
        }
    exp = _as_utc(acct.token_expires_at)
    now = dt.datetime.now(dt.UTC)
    connected = acct.status == "active" and bool(acct.access_token_enc)
    expiring_soon = bool(
        connected and exp and exp <= now + dt.timedelta(days=EXPIRING_WARN_DAYS)
    )
    return {
        "place_id": place_id,
        "connected": connected,
        "status": acct.status,
        "mp_user_id": acct.mp_user_id,
        "consent_terms_version": acct.consent_terms_version,
        "token_expires_at": exp.isoformat() if exp else None,
        "expiring_soon": expiring_soon,
        "has_ticket_keys": bool(acct.ticket_pub),
        "ticket_pub": acct.ticket_pub,
    }


@router.post("/refresh/{place_id}", dependencies=[Depends(require_device_key)])
async def refresh_place(place_id: str, session: AsyncSession = Depends(get_session)):
    acct = (
        await session.execute(
            select(models.PaymentAccount).where(
                models.PaymentAccount.place_id == place_id,
                models.PaymentAccount.status == "active",
            )
        )
    ).scalar_one_or_none()
    if not acct or not acct.refresh_token_enc:
        raise HTTPException(404, "place sem refresh_token ativo")

    s = get_settings()
    rt = crypto.decrypt(s.fernet_key, acct.refresh_token_enc)
    try:
        token = await mp.refresh_oauth_token(rt)
    except mp.MpError as e:
        raise HTTPException(502, f"Mercado Pago refresh: {e}") from e

    now = dt.datetime.now(dt.UTC)
    acct.access_token_enc = crypto.encrypt(s.fernet_key, token["access_token"])
    if token.get("refresh_token"):
        acct.refresh_token_enc = crypto.encrypt(s.fernet_key, token["refresh_token"])
    acct.token_expires_at = now + dt.timedelta(
        seconds=int(token.get("expires_in", 15552000))
    )
    await session.commit()
    return {
        "status": "refreshed",
        "place_id": place_id,
        "token_expires_at": acct.token_expires_at.isoformat(),
    }


@router.post("/refresh-expiring", dependencies=[Depends(require_device_key)])
async def refresh_expiring(
    days_ahead: int = Query(default=EXPIRING_WARN_DAYS, ge=1, le=180),
    session: AsyncSession = Depends(get_session),
):
    """Renovacao em lote de tokens OAuth perto de expirar (validade ~6 meses)."""
    cutoff = dt.datetime.now(dt.UTC) + dt.timedelta(days=days_ahead)
    accts = (
        await session.execute(
            select(models.PaymentAccount).where(
                models.PaymentAccount.status == "active",
                models.PaymentAccount.refresh_token_enc.is_not(None),
            )
        )
    ).scalars().all()

    s = get_settings()
    checked = 0
    refreshed: list[str] = []
    failed: list[str] = []
    for acct in accts:
        exp = _as_utc(acct.token_expires_at)
        if exp and exp > cutoff:
            continue
        checked += 1
        try:
            rt = crypto.decrypt(s.fernet_key, acct.refresh_token_enc)
            token = await mp.refresh_oauth_token(rt)
            acct.access_token_enc = crypto.encrypt(s.fernet_key, token["access_token"])
            if token.get("refresh_token"):
                acct.refresh_token_enc = crypto.encrypt(
                    s.fernet_key, token["refresh_token"]
                )
            acct.token_expires_at = dt.datetime.now(dt.UTC) + dt.timedelta(
                seconds=int(token.get("expires_in", 15552000))
            )
            refreshed.append(acct.place_id)
        except Exception:
            failed.append(acct.place_id)
    await session.commit()
    return {"checked": checked, "refreshed": refreshed, "failed": failed}


@router.delete("/disconnect/{place_id}", dependencies=[Depends(require_device_key)])
async def disconnect(place_id: str, session: AsyncSession = Depends(get_session)):
    """Opt-out MP (nao-exclusividade): limpa tokens, preserva chaves de ticket."""
    acct = (
        await session.execute(
            select(models.PaymentAccount).where(
                models.PaymentAccount.place_id == place_id
            )
        )
    ).scalar_one_or_none()
    if not acct:
        raise HTTPException(404, "place nao encontrado")
    acct.access_token_enc = None
    acct.refresh_token_enc = None
    acct.token_expires_at = None
    acct.status = "disconnected"
    await session.commit()
    return {
        "status": "disconnected",
        "place_id": place_id,
        "ticket_keys_preserved": bool(acct.ticket_pub),
    }
