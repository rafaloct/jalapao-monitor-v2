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
- Comandos fora das familias de governanca (ex.: ``session.open``) mantem o
  comportamento do scaffold quando nenhum ``Authorization`` e enviado: a
  imposicao T1/T2/T5 dessas familias e tarefa propria. Se um
  ``Authorization`` e enviado, ele e sempre validado.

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
    {"admin", "system", "user", "backup", "secret", "rule"}
)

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
    prefix = command.split(".", 1)[0]
    return prefix in GOVERNANCE_COMMANDS or prefix in ADMIN_ONLY_PREFIXES


def authenticate(
    authorization: str | None, registry: dict[str, Principal]
) -> Principal:
    if not authorization or not authorization.startswith("Bearer "):
        raise AuthError(
            401, "UNAUTHENTICATED", "comando de governanca exige token Bearer"
        )
    presented = hash_token(authorization[len("Bearer ") :].strip())
    for token_hash, principal in registry.items():
        if hmac.compare_digest(presented, token_hash):
            return principal
    raise AuthError(401, "UNAUTHENTICATED", "token invalido")


def _forbidden(message: str) -> AuthError:
    return AuthError(403, "FORBIDDEN_ROLE", message)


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
    effective: dict[str, Any] = {**(context or {}), **payload}

    if prefix in ADMIN_ONLY_PREFIXES:
        if principal.role != "admin":
            raise _forbidden(
                "administracao backend e exclusiva do papel admin (N8/N11)"
            )
        return

    if verb not in GOVERNANCE_COMMANDS.get(prefix, frozenset()):
        raise _forbidden(f"comando de governanca desconhecido: {command}")

    role = principal.role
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

    place_id = effective.get("place_id")
    if not isinstance(place_id, str) or place_id not in principal.place_ids:
        raise AuthError(
            403,
            "FORBIDDEN_PLACE",
            "place_id fora do escopo do principal ou nao resolvivel",
        )
