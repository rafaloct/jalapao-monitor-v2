"""Autenticacao/autorizacao de ``POST /v1/commands`` (issue #170).

Implementa a imposicao dos comandos de governanca operacional da
``docs/security/ACCESS_MATRIX.md`` emendada no PR #340 (escrita territorial
de ``coordenador`` + ``admin`` em ``maintenance.*``, ``incident.*``,
``decision.*`` e ``workflow.*``, negativos N11/N12, testes T11/T12).

Modelo de credencial (scaffold, fail-closed):

- O cliente apresenta ``Authorization: Bearer <token>``. O servidor guarda
  apenas o SHA-256 do token, configurado via env
  ``JALAPAO_API_COMMAND_TOKENS_JSON``::

      {"<sha256-hex-do-token>": {"actor_id": "act_...",
                                  "role": "coordenador",
                                  "place_ids": ["plc_..."]}}

- Sem registro configurado (default), nenhum token e valido e todo comando
  de governanca e recusado com 401 — nunca existe papel declarado pelo
  cliente (header de papel nao e aceito) nem fallback aberto.
- O ``actor_id`` do envelope tem de ser o do principal autenticado; o papel
  e o escopo (``place_ids`` para ``operador``/``gerente``; territorial para
  ``coordenador``/``admin``) vem do registro, nao do payload.
- Todo comando exige ``Authorization`` valido (T1/T2/T5/T11/T12): nao
  existe mais caminho anonimo no scaffold. Operador/gerente executam as
  familias operacionais apenas no proprio escopo (``place_ids``);
  ``agencia_guia`` apenas ``reservation.*``/``agency_arrival.*`` dos
  proprios registros (``self``, N5); ``coordenador`` escreve governanca,
  ``place.*`` e ``device.*`` no territorio e nos demais recursos apenas
  le (matriz §3) — comando operacional dele e recusado. Familia
  desconhecida e recusada para qualquer papel (fail-closed).

Limites honestos: isto nao e o provisionamento final da matriz §5 (pareamento
de dispositivo, contas pessoais, MFA — D6 pendente) nem a maquina de estados
dos contratos. ``workflow.close``/``start_recovery``/``reopen`` exigem
``decision_ref`` presente (N11); a validade substantiva da decisao
(existencia, ``kind``, verificacao, CLPI/AUD-5) continua na semantica por
comando, fora deste scaffold.
"""

import hashlib
import hmac
import json
from dataclasses import dataclass
from typing import Any

ROLES = frozenset(
    {
        "operador",
        "gerente",
        "coordenador",
        "pesquisador",
        "agencia_guia",
        "display_tv",
        "turista",
        "admin",
    }
)

TERRITORIAL_ROLES = frozenset({"coordenador", "admin"})
SCOPED_ROLES = frozenset({"operador", "gerente"})

# Comandos conhecidos por familia de governanca (contratos maintenance-events
# §5, incident-decision-events §5, closure-workflow §6). Verbo desconhecido
# numa familia de governanca e recusado (fail-closed), nao aplicado pelo
# caminho generico do scaffold.
GOVERNANCE_COMMANDS: dict[str, frozenset[str]] = {
    "maintenance": frozenset(
        {"create", "schedule", "start", "complete", "verify", "cancel", "correct"}
    ),
    "maintenance_plan": frozenset(
        {"define", "pause", "resume", "retire", "correct"}
    ),
    "supplier": frozenset({"register", "update", "retire", "correct"}),
    "incident": frozenset({"report", "acknowledge", "close", "correct"}),
    "decision": frozenset({"record", "supersede", "correct"}),
    "workflow": frozenset(
        {
            "initialize",
            "pause",
            "resume",
            "close",
            "start_recovery",
            "reopen",
            "set_visibility",
            "declare_interest",
            "correct",
        }
    ),
}

# Administracao backend (regras, usuarios, backups, secrets): so ``admin``
# (matriz §3, N8/N11). Nao ha comando administrativo implementado no scaffold;
# o guarda existe para ``coordenador`` nunca alcancar essa familia.
ADMIN_ONLY_PREFIXES = frozenset(
    {"admin", "system", "user", "backup", "secret", "rule", "actor"}
)

# Familias operacionais de campo (contratos monitoring-session, queue-visit,
# payment-print-events, receipt, folio): operador (atr, T1) e gerente (emp,
# T2) executam no proprio escopo; admin no territorio.
OPERATIONAL_PREFIXES = frozenset(
    {
        "session",
        "queue",
        "visit",
        "reservation",
        "agency_arrival",
        "payment",
        "print",
        "receipt",
        "voucher",
        "folio",
        "charge",
        "order",
        "settlement",
        "observation",
        "snapshot",
    }
)

# Agencia/guia (T5): apenas reservas/chegadas proprias (self, N5).
AGENCY_PREFIXES = frozenset({"reservation", "agency_arrival"})

# Cadastro de local e dispositivos tem regra propria na matriz §3:
# place.* gerente(emp) exceto status/approved_at, coordenador/admin A(ter);
# device.* coordenador/admin C,U(ter) T9.
PLACE_PREFIX = "place"
DEVICE_PREFIX = "device"

_OPERADOR_MAINTENANCE = frozenset({"create", "schedule", "start", "complete"})
_OPERADOR_INCIDENT = frozenset({"report", "acknowledge"})
_GERENTE_WORKFLOW = frozenset(
    {"pause", "resume", "set_visibility", "declare_interest"}
)
_GERENTE_DECISION_KINDS = frozenset({"limit_change", "incident_resolution"})
_WORKFLOW_NEEDS_DECISION = frozenset({"close", "start_recovery", "reopen"})


class AuthError(Exception):
    def __init__(self, status_code: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message


@dataclass(frozen=True)
class Principal:
    actor_id: str
    role: str
    place_ids: tuple[str, ...] = ()


def hash_token(token: str) -> str:
    """SHA-256 hex do token — e isto que vai na configuracao, nao o token."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def parse_token_registry(raw: str) -> dict[str, Principal]:
    """Parseia ``JALAPAO_API_COMMAND_TOKENS_JSON``; vazio = nenhum token.

    Configuracao invalida levanta ``ValueError`` — o router responde 503 em
    vez de degradar para aberto.
    """
    if not raw.strip():
        return {}
    data = json.loads(raw)
    if not isinstance(data, dict):
        raise ValueError("registro de tokens deve ser um objeto JSON")
    registry: dict[str, Principal] = {}
    for token_hash, entry in data.items():
        if not isinstance(entry, dict):
            raise ValueError("entrada do registro de tokens deve ser objeto")
        actor_id = entry.get("actor_id")
        role = entry.get("role")
        place_ids = entry.get("place_ids", [])
        if not isinstance(actor_id, str) or not actor_id:
            raise ValueError("actor_id ausente no registro de tokens")
        if role not in ROLES:
            raise ValueError(f"papel desconhecido no registro de tokens: {role!r}")
        if not isinstance(place_ids, list) or not all(
            isinstance(p, str) and p for p in place_ids
        ):
            raise ValueError("place_ids deve ser lista de strings nao vazias")
        registry[str(token_hash).lower()] = Principal(
            actor_id=actor_id, role=role, place_ids=tuple(place_ids)
        )
    return registry


def requires_auth(command: str) -> bool:
    # Matriz §3, linha "API de comandos": nenhum papel executa anonimo.
    return True


def authenticate(
    authorization: str | None, registry: dict[str, Principal]
) -> Principal:
    if not authorization or not authorization.startswith("Bearer "):
        raise AuthError(
            401, "UNAUTHENTICATED", "comando exige token Bearer"
        )
    presented = hash_token(authorization[len("Bearer ") :].strip())
    for token_hash, principal in registry.items():
        if hmac.compare_digest(presented, token_hash):
            return principal
    raise AuthError(401, "UNAUTHENTICATED", "token invalido")


def _forbidden(message: str) -> AuthError:
    return AuthError(403, "FORBIDDEN_ROLE", message)


def _check_place_scope(principal: Principal, effective: dict[str, Any]) -> None:
    place_id = effective.get("place_id")
    if not isinstance(place_id, str) or place_id not in principal.place_ids:
        raise AuthError(
            403,
            "FORBIDDEN_PLACE",
            "place_id fora do escopo do principal ou nao resolvivel",
        )


def _authorize_non_governance(
    principal: Principal, prefix: str, effective: dict[str, Any]
) -> None:
    """T1/T2/T5 + place/device da matriz §3; familia desconhecida recusa."""
    role = principal.role
    known = (
        prefix in OPERATIONAL_PREFIXES
        or prefix in (PLACE_PREFIX, DEVICE_PREFIX)
    )
    if not known:
        raise _forbidden(f"familia de comando desconhecida: {prefix}.*")
    if role == "admin":
        return
    if prefix == DEVICE_PREFIX:
        if role != "coordenador":
            raise _forbidden("device.* e coordenador/admin (T9)")
        return
    if prefix == PLACE_PREFIX:
        if role == "coordenador":
            return
        if role != "gerente":
            raise _forbidden(f"papel {role} nao escreve place.*")
        if effective.get("status") is not None or (
            effective.get("approved_at") is not None
        ):
            raise _forbidden(
                "gerente nao altera status/approved_at do local (T2)"
            )
        _check_place_scope(principal, effective)
        return
    # Familias operacionais.
    if role == "coordenador":
        raise _forbidden(
            "coordenador le os recursos operacionais; escrita e do "
            "operador/gerente no escopo (matriz §3, T11)"
        )
    if role == "agencia_guia":
        if prefix not in AGENCY_PREFIXES:
            raise _forbidden(
                "agencia_guia so executa reservation.*/agency_arrival.* "
                "proprios (T5)"
            )
        owner = effective.get("_context_actor_id")
        if owner is not None and owner != principal.actor_id:
            raise AuthError(
                403,
                "FORBIDDEN_SELF",
                "registro pertence a outra agencia/guia (N5)",
            )
        return
    if role not in SCOPED_ROLES:
        raise _forbidden(f"papel {role} nao executa comandos operacionais")
    _check_place_scope(principal, effective)


def authorize(
    principal: Principal,
    actor_id: str,
    command: str,
    payload: dict[str, Any],
    context: dict[str, Any] | None = None,
) -> None:
    """Autoriza um comando de governanca ou levanta ``AuthError``.

    ``context`` e o payload do evento de criacao da entidade referenciada
    (ex.: ``decision.record`` alvo de um ``decision.supersede``), usado para
    resolver ``place_id``/``scope``/``kind`` quando o payload da transicao
    nao os carrega. Campos do payload corrente vencem os do contexto.
    """
    if principal.actor_id != actor_id:
        raise AuthError(
            403,
            "ACTOR_MISMATCH",
            "actor_id do envelope difere do principal autenticado",
        )

    prefix, _, verb = command.partition(".")
    # Campos internos do contexto (ex.: _context_actor_id) nunca vem do
    # payload do cliente.
    effective: dict[str, Any] = {
        **(context or {}),
        **{k: v for k, v in payload.items() if not k.startswith("_")},
    }
    role = principal.role

    if prefix not in GOVERNANCE_COMMANDS and prefix not in ADMIN_ONLY_PREFIXES:
        _authorize_non_governance(principal, prefix, effective)
        return

    if prefix in ADMIN_ONLY_PREFIXES:
        if principal.role != "admin":
            raise _forbidden(
                "administracao backend e exclusiva do papel admin (N8/N11)"
            )
        return

    if verb not in GOVERNANCE_COMMANDS.get(prefix, frozenset()):
        raise _forbidden(f"comando de governanca desconhecido: {command}")

    if role in TERRITORIAL_ROLES:
        # Escrita territorial coordenador+admin (emenda #170). Unico limite
        # imposto aqui alem do papel: fechar/recuperar/reabrir exige
        # decision_ref (N11); validade substantiva e semantica do workflow.
        if prefix == "workflow" and verb in _WORKFLOW_NEEDS_DECISION:
            if not effective.get("decision_ref"):
                raise AuthError(
                    409,
                    "WORKFLOW_MISSING_DECISION",
                    "workflow.close/start_recovery/reopen exige decision_ref",
                )
        return

    if role not in SCOPED_ROLES:
        raise _forbidden(f"papel {role} nao executa comandos de governanca")

    # operador (atr) / gerente (emp): primeiro o verbo, depois o escopo.
    if prefix == "maintenance":
        if role == "operador" and verb not in _OPERADOR_MAINTENANCE:
            raise _forbidden("operador nao verifica/cancela/corrige manutencao")
    elif prefix in ("maintenance_plan", "supplier"):
        if role == "operador":
            raise _forbidden(f"operador nao escreve {prefix}.*")
        if prefix == "supplier" and effective.get("scope") != "place":
            # gerente: supplier apenas scope="place" do proprio emp;
            # scope="territory" e coordenador/admin (matriz §3).
            raise _forbidden('gerente so escreve supplier com scope="place"')
    elif prefix == "incident":
        if role == "operador" and verb not in _OPERADOR_INCIDENT:
            raise _forbidden("operador nao fecha/corrige incidente")
    elif prefix == "decision":
        if role == "operador":
            raise _forbidden("operador nao emite decision.*")
        if verb in ("record", "supersede"):
            # gerente: apenas scope="place" e kind operacional do emp —
            # nunca temporary_closure/reopening/policy territorial (N12).
            if effective.get("scope") != "place" or (
                effective.get("kind") not in _GERENTE_DECISION_KINDS
            ):
                raise _forbidden(
                    "gerente so decide limit_change/incident_resolution "
                    'com scope="place" (N12)'
                )
    elif prefix == "workflow":
        if role == "operador" or verb not in _GERENTE_WORKFLOW:
            raise _forbidden(
                "workflow initialize/close/start_recovery/reopen/correct e "
                "coordenador/admin; operador nao emite workflow.* (N12)"
            )

    _check_place_scope(principal, effective)
