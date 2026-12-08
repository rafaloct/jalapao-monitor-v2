"""OAuth mp-connect (PAY-2) — contratante autoriza a plataforma na conta MP."""
import datetime as dt
import secrets

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import RedirectResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import crypto, mp, models
from ..config import get_settings
from ..db import get_session

router = APIRouter(prefix="/oauth", tags=["oauth"])
STATE_TTL_MIN = 15


@router.get("/connect")
async def connect(place_id: str, session: AsyncSession = Depends(get_session)):
    s = get_settings()
    if not s.mp_client_id:
        raise HTTPException(503, "PAYAPI_MP_CLIENT_ID nao configurado (#manual)")
    state = secrets.token_urlsafe(32)
    session.add(
        models.OauthState(
            state=state,
            place_id=place_id,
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
    if (
        not row
        or row.consumed
        or row.expires_at < dt.datetime.now(dt.UTC)
    ):
        raise HTTPException(400, "state invalido ou expirado")
    row.consumed = True

    token = await mp.exchange_oauth_code(code)
    s = get_settings()
    priv, pub = crypto.generate_place_keypair()

    acct = (
        await session.execute(
            select(models.PaymentAccount).where(
                models.PaymentAccount.place_id == row.place_id
            )
        )
    ).scalar_one_or_none() or models.PaymentAccount(place_id=row.place_id)
    acct.mp_user_id = token.get("user_id")
    acct.access_token_enc = crypto.encrypt(s.fernet_key, token["access_token"])
    acct.refresh_token_enc = crypto.encrypt(
        s.fernet_key, token.get("refresh_token", "")
    )
    acct.token_expires_at = dt.datetime.now(dt.UTC) + dt.timedelta(
        seconds=int(token.get("expires_in", 15552000))
    )
    acct.ticket_priv_enc = crypto.encrypt(s.fernet_key, priv)
    acct.ticket_pub = pub
    acct.status = "active"
    session.add(acct)
    await session.commit()
    return {"status": "connected", "place_id": row.place_id}
