"""Resolucao generica de entidade a partir do comando (nivel scaffold).

Mapeia o prefixo de `<entidade>.<verbo>` para o nome canonico do recurso e os
campos de payload que carregam a referencia natural da entidade, conforme os
contratos em docs/contracts/ (monitoring-session, queue-visit,
payment-print-events, receipt, folio) e a taxonomia de eventos.

LIMITACAO DE SCAFFOLD: comandos sem campo de referencia no payload recebem
`entity_id` gerado no servidor. Correcoes (`*.correct`, cujo payload traz
`supersedes_event_id` em vez da ref natural) sao resolvidas no servico de
comandos (R8, epic #11), que herda o `entity_id` do evento corrigido. A
semantica por comando — pre-condicoes, transicoes de estado, chaves naturais
com unicidade, codigos de conflito — e escopo das tarefas de implementacao
posteriores, nao deste scaffold.
"""

from typing import Any

# prefixo do comando -> (entidade canonica, refs candidatas no payload, em ordem)
COMMAND_TARGETS: dict[str, tuple[str, tuple[str, ...]]] = {
    "session": ("monitoring_session", ("session_id",)),
    "queue": ("queue_entry", ("group_ref",)),
    "visit": ("visit", ("visit_ref",)),
    "reservation": ("reservation", ("reservation_ref", "reservation_id")),
    "payment": ("payment", ("payment_ref",)),
    "print": ("print_job", ("print_ref", "job_ref")),
    "receipt": ("receipt", ("receipt_id", "receipt_ref")),
    "voucher": ("voucher", ("voucher_ref",)),
    # Folio (docs/contracts/folio.md §2-§5): entity_id = ref natural de
    # cada entidade. charge/order carregam tambem folio_ref no payload —
    # a ref propria vem primeiro para o evento cair na serie da entidade,
    # nao na do folio. Nao ha entidade folio_settlement (§5): o acerto e
    # o ciclo payment.* com linked_ref=fol_*, entao settlement.* (familia
    # operacional conhecida pela auth) resolve para payment/payment_ref,
    # sem inventar entidade nem comando novo.
    "folio": ("guest_folio", ("folio_ref",)),
    "charge": ("folio_charge", ("charge_ref",)),
    "order": ("meal_order", ("order_ref",)),
    "settlement": ("payment", ("payment_ref",)),
    "incident": ("incident", ("incident_ref",)),
    "maintenance": ("maintenance_task", ("task_ref",)),
    "maintenance_plan": ("maintenance_plan", ("plan_ref",)),
    "supplier": ("local_supplier", ("supplier_ref",)),
    "workflow": ("place_closure_workflow", ("workflow_id",)),
    "observation": ("environmental_observation", ("observation_ref",)),
    "snapshot": ("media_snapshot", ("snapshot_ref",)),
    "decision": ("decision_log", ("decision_ref",)),
    "agency_arrival": ("agency_arrival", ("arrival_ref", "agency_ref")),
    "place": ("place", ("place_id",)),
    "device": ("device", ("device_ref", "device_id")),
    "actor": ("actor", ("actor_ref", "actor_id")),
}


def resolve_target(command: str, payload: dict[str, Any]) -> tuple[str, str | None]:
    """Retorna (entidade, entity_id extraida do payload ou None)."""
    prefix = command.split(".", 1)[0]
    entity, ref_fields = COMMAND_TARGETS.get(prefix, (prefix, ()))
    for field in (*ref_fields, "entity_id"):
        value = payload.get(field)
        if value:
            return entity, str(value)
    return entity, None
