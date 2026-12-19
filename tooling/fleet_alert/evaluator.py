"""Avaliador puro de alcançabilidade e ``fleet_alert`` (epic #14).

Implementa, sem rede ou notificação (persistência local do estado
fica em persistence.py/runner.py), a fatia executável de
``docs/contracts/device-heartbeat.md``:

- §2  — expectativa de sinal só para ``state=active`` + ``pairing=paired``;
  ``tablet``/``tv_display`` reportam por si, ``thermal_printer``/``qr_reader``
  são mediados pelo host, ``camera`` está fora da spec, ``router`` é inferido
  e ``other`` é ``not_expected`` por padrão.
- §3.1.1 — periférico ``unreachable`` por >=3 batidas consecutivas do host
  vira ``offline``; host ``offline``/``unknown`` rebaixa periféricos a
  ``unknown``, nunca a ``offline``.
- §3.3 — batida duplicada/atrasada é idempotente: vale ``max(received_at)``
  e o relatório de periféricos de uma batida já processada não reconta.
- §4  — ``site_profile``: sem perfil declarado, ``intermittent`` + janela
  integral; silêncio só é avaliado dentro da ``operating_window`` (exceto
  ``max_silence``); ``coverage_class=none`` só mantém ``max_silence``.
- §5  — limiares normativos ``warn_after``/``offline_after``/``max_silence``
  por tipo x contexto (tabela ``THRESHOLDS`` abaixo).
- §6  — estados derivados ``not_expected``/``unknown``/``online``/
  ``degraded``/``offline``; evento só nas fronteiras ``offline``
  (``device.offline_detected``) e ``back_online`` (``device.back_online``).
- §7  — ``fleet_alert`` com dedup (no máximo um aberto por
  ``device_id + kind``), severidade fixa ``warn``, ciência que não resolve e
  resoluções ``recovered``/``state_change``/``context_change``.
- §8.3 — correlação de silêncio: todos os esperados de um site ``offline``
  na mesma avaliação abrem um único ``site_unreachable`` e suprimem os
  alertas individuais; frota inteira (todos os sites) muda, ou ``net_diag``
  com ``api_base`` ``http_5xx``/``tls_error`` em múltiplos sites, é suspeita
  de backend — nenhum ``fleet_alert``, só finding. ``site_unreachable``
  resolve quando >=1 dispositivo do site volta.

Interpretações onde a spec se sobrepõe (registradas no README, para revisão
da spec — não são especificação nova):

1. §8.3 padrões 1 e 2 se sobrepõem num site com um único dispositivo
   esperado; aqui site com 1 esperado gera ``device_offline`` e a agregação
   ``site_unreachable`` exige >=2 esperados ``offline``.
2. §5 marca a 1ª batida ``degraded`` do host como ``warn_after`` do
   periférico, enquanto §3.1.1 diz que ``ok``/``degraded`` retorna o
   periférico a ``online``. Aqui: ``degraded`` a partir de ``online`` vira
   ``degraded`` (§5); ``degraded`` a partir de ``offline`` volta a
   ``online`` com ``back_online`` (§3.1.1).
3. Fora da ``operating_window`` (§4) a projeção é ``not_expected`` e nenhum
   alerta novo abre (exceto ``max_silence``), mas um alerta já aberto não
   resolve pelo fim da janela — §7 só admite ``recovered``/``state_change``/
   ``context_change``.

O tempo autoritativo é o instante de recebimento no servidor (§1.2): todos
os instantes de entrada são ``datetime`` com timezone, fornecidos pelo
chamador; este módulo nunca lê o relógio.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

# §4: janelas civis em BRT (docs/TIMEZONE_POLICY.md).
CIVIL_TZ = ZoneInfo("America/Sao_Paulo")

SELF_TYPES = frozenset({"tablet", "tv_display"})  # §2: canal self
MEDIATED_TYPES = frozenset({"thermal_printer", "qr_reader"})  # §2: mediado
# camera: fora da spec (§2, epic #10); router: inferido (§8.3);
# other: not_expected por padrão (§2). Nenhum tem expectativa de batida.

# §5 — tabela normativa: (type, coverage_class) ->
# (warn_after, offline_after, max_silence); None = limiar não aplicável.
THRESHOLDS: dict[tuple[str, str], tuple[timedelta | None, timedelta | None, timedelta]] = {
    ("tablet", "continuous"): (timedelta(minutes=5), timedelta(minutes=15), timedelta(hours=26)),
    ("tablet", "intermittent"): (timedelta(minutes=30), timedelta(hours=2), timedelta(hours=26)),
    ("tablet", "none"): (None, None, timedelta(hours=26)),
    ("tv_display", "continuous"): (timedelta(minutes=5), timedelta(minutes=10), timedelta(hours=12)),
    ("tv_display", "intermittent"): (timedelta(minutes=20), timedelta(hours=1), timedelta(hours=12)),
    ("tv_display", "none"): (None, None, timedelta(hours=12)),
}

# §3.1.1/§5: batidas consecutivas `unreachable` do host até o periférico
# transicionar para offline.
PERIPHERAL_UNREACHABLE_LIMIT = 3


@dataclass(frozen=True)
class SiteProfile:
    """§4 — contexto declarado do site. ``operating_window`` é um par de
    horários civis BRT ``(início, fim)``; ``None`` = janela integral
    00:00–24:00 (default conservador do §4 regra 1). Janela com
    ``início > fim`` cruza a meia-noite."""

    coverage_class: str = "intermittent"
    operating_window: tuple[time, time] | None = None

    def __post_init__(self) -> None:
        if self.coverage_class not in ("continuous", "intermittent", "none"):
            raise ValueError(f"coverage_class inválida: {self.coverage_class!r}")

    def in_window(self, now: datetime) -> bool:
        if self.operating_window is None:
            return True
        start, end = self.operating_window
        if start == end:
            return True
        local = now.astimezone(CIVIL_TZ).time()
        if start < end:
            return start <= local < end
        return local >= start or local < end


@dataclass(frozen=True)
class Device:
    """Fotografia de um dispositivo do inventário numa avaliação.

    ``last_seen_at`` é a última batida válida recebida pelo servidor
    (§1.2/§3.3); ``None`` = nunca bateu (§6 ``unknown``). ``host_device_id``
    é o tablet mediador de um periférico (§3.1.1).
    """

    device_id: str
    type: str
    place_id: str
    state: str = "active"
    pairing_status: str = "paired"
    last_seen_at: datetime | None = None
    site_profile: SiteProfile | None = None  # None = §4 regra 1 (default)
    host_device_id: str | None = None

    @property
    def expected(self) -> bool:
        """§2: expectativa de sinal só para active + paired com canal."""
        return (
            self.state == "active"
            and self.pairing_status == "paired"
            and self.type in SELF_TYPES | MEDIATED_TYPES
        )

    @property
    def profile(self) -> SiteProfile:
        return self.site_profile or SiteProfile()


@dataclass(frozen=True)
class PeripheralReport:
    """Item de ``peripherals[]`` do heartbeat do host (§3.1.1)."""

    peripheral_ref: str
    kind: str
    status: str  # ok | degraded | unreachable | unknown


@dataclass
class FleetAlert:
    """§7 — objeto operacional. ``status`` é ``open``/``resolved``/
    ``suppressed`` (suprimido por ``site_unreachable`` aberto, §8.3 —
    supressão não é resolução e não consome ``resolution``)."""

    alert_ref: str
    device_id: str | None  # None em site_unreachable (âncora é o site)
    kind: str  # device_offline | peripheral_offline | site_unreachable
    opened_at: datetime
    last_seen_at: datetime | None
    context: dict
    place_id: str
    via_device_id: str | None = None
    affected_devices: tuple[str, ...] = ()
    severity: str = "warn"  # §7: severidade fixa
    status: str = "open"
    acknowledged_by: str | None = None
    acknowledged_at: datetime | None = None
    resolved_at: datetime | None = None
    resolution: str | None = None  # recovered | state_change | context_change


@dataclass(frozen=True)
class Event:
    """Evento de fronteira (§6/§12). ``degraded`` nunca gera evento."""

    type: str  # device.offline_detected | device.back_online | site.unreachable
    at: datetime
    device_id: str | None = None
    place_id: str | None = None
    via_device_id: str | None = None
    last_seen_at: datetime | None = None
    silence_duration: timedelta | None = None
    context: dict = field(default_factory=dict)
    alert_ref: str | None = None
    affected_devices: tuple[str, ...] = ()


@dataclass(frozen=True)
class Transition:
    device_id: str
    from_state: str | None  # None na primeira observação
    to_state: str
    at: datetime


@dataclass(frozen=True)
class Finding:
    """Achado que não é alerta nem evento de fluxo (§8.3/§12)."""

    kind: str  # backend_suspected
    at: datetime
    detail: dict = field(default_factory=dict)


@dataclass
class Evaluation:
    reachability: dict[str, str]
    transitions: list[Transition]
    events: list[Event]
    opened_alerts: list[FleetAlert]
    resolved_alerts: list[FleetAlert]
    open_alerts: list[FleetAlert]  # todos os abertos após a avaliação
    findings: list[Finding]


@dataclass
class _PeripheralState:
    last_status: str | None = None
    unreachable_streak: int = 0
    last_report_at: datetime | None = None


class FleetAlertEvaluator:
    """Avaliador stateful; estado exportável/restaurável (ver README).

    Uso: ``record_heartbeat`` a cada batida válida recebida e
    ``evaluate(now, devices)`` a cada janela de avaliação. Reavaliar o
    mesmo instante/fotografia é idempotente: nenhuma transição, evento ou
    alerta novo (§7 dedup).
    """

    def __init__(self) -> None:
        self._reachability: dict[str, str] = {}
        self._alerts: list[FleetAlert] = []
        self._alert_seq = 0
        self._last_seen: dict[str, datetime] = {}
        self._last_heartbeat_at: dict[str, datetime] = {}
        self._peripherals: dict[str, _PeripheralState] = {}
        self._degraded_recovered: set[str] = set()

    # -- ingestão de batidas (§3) -------------------------------------------

    def record_heartbeat(
        self,
        device_id: str,
        received_at: datetime,
        peripherals: tuple[PeripheralReport, ...] = (),
    ) -> bool:
        """Registra uma batida válida (§3.3). Retorna ``False`` se a batida
        é duplicada/atrasada em relação à última processada do host — nesse
        caso nada muda, inclusive a contagem de periféricos."""
        _require_aware(received_at)
        previous = self._last_heartbeat_at.get(device_id)
        if previous is not None and received_at <= previous:
            return False
        self._last_heartbeat_at[device_id] = received_at
        if received_at > self._last_seen.get(device_id, received_at - timedelta(1)):
            self._last_seen[device_id] = received_at
        for report in peripherals:
            self._degraded_recovered.discard(report.peripheral_ref)
            state = self._peripherals.setdefault(report.peripheral_ref, _PeripheralState())
            state.last_status = report.status
            state.last_report_at = received_at
            if report.status == "unreachable":
                state.unreachable_streak += 1
            elif report.status in ("ok", "degraded"):
                state.unreachable_streak = 0
            # status unknown: host não sonda (§3.1.1) — streak preservado.
        return True

    def acknowledge(self, alert_ref: str, by: str, at: datetime) -> FleetAlert:
        """§7: ciência de coordenador/admin — não resolve o alerta."""
        for alert in self._alerts:
            if alert.alert_ref == alert_ref:
                if alert.status == "open":
                    alert.acknowledged_by = by
                    alert.acknowledged_at = at
                return alert
        raise KeyError(alert_ref)

    @property
    def open_alerts(self) -> list[FleetAlert]:
        return [a for a in self._alerts if a.status == "open"]

    # -- snapshot/restauração do estado (persistência local, #14) ------------
    # O avaliador continua puro: exporta/importa um dict JSON-serializável
    # (só ids opacos, estados e instantes — sem segredo/PII) e quem chama
    # decide onde gravar. Restaurar preserva dedup (§7), streaks de
    # periférico (§3.1.1) e a sequência de alert_ref entre reinícios.

    def export_state(self) -> dict:
        return {
            "reachability": dict(sorted(self._reachability.items())),
            "alert_seq": self._alert_seq,
            "last_seen": {k: _iso(v) for k, v in sorted(self._last_seen.items())},
            "last_heartbeat_at": {
                k: _iso(v) for k, v in sorted(self._last_heartbeat_at.items())
            },
            "peripherals": {
                k: {
                    "last_status": s.last_status,
                    "unreachable_streak": s.unreachable_streak,
                    "last_report_at": _iso(s.last_report_at),
                }
                for k, s in sorted(self._peripherals.items())
            },
            "degraded_recovered": sorted(self._degraded_recovered),
            "alerts": [_alert_to_dict(a) for a in self._alerts],
        }

    @classmethod
    def from_state(cls, state: dict) -> "FleetAlertEvaluator":
        """Restaura de ``export_state()``; estado inválido levanta
        ``ValueError`` (fail-closed: nunca avaliar com dedup perdido)."""
        if not isinstance(state, dict):
            raise ValueError("estado do avaliador deve ser um objeto JSON")
        ev = cls()
        ev._reachability = {
            str(k): _enum(v, _REACHABILITY_STATES, "reachability")
            for k, v in _dict(state, "reachability").items()
        }
        seq = state.get("alert_seq")
        if not isinstance(seq, int) or isinstance(seq, bool) or seq < 0:
            raise ValueError("alert_seq inválido no estado persistido")
        ev._alert_seq = seq
        ev._last_seen = {
            str(k): _parse_dt(v, "last_seen")
            for k, v in _dict(state, "last_seen").items()
        }
        ev._last_heartbeat_at = {
            str(k): _parse_dt(v, "last_heartbeat_at")
            for k, v in _dict(state, "last_heartbeat_at").items()
        }
        for ref, raw in _dict(state, "peripherals").items():
            if not isinstance(raw, dict):
                raise ValueError(f"peripherals[{ref!r}] inválido")
            streak = raw.get("unreachable_streak")
            if not isinstance(streak, int) or isinstance(streak, bool) or streak < 0:
                raise ValueError(f"unreachable_streak inválido para {ref!r}")
            status = raw.get("last_status")
            if status is not None:
                status = _enum(status, _PERIPHERAL_STATUSES, "last_status")
            ev._peripherals[str(ref)] = _PeripheralState(
                last_status=status,
                unreachable_streak=streak,
                last_report_at=(
                    _parse_dt(raw["last_report_at"], "last_report_at")
                    if raw.get("last_report_at") is not None else None
                ),
            )
        recovered = state.get("degraded_recovered", [])
        if not isinstance(recovered, list) or not all(
            isinstance(x, str) for x in recovered
        ):
            raise ValueError("degraded_recovered inválido no estado persistido")
        ev._degraded_recovered = set(recovered)
        raw_alerts = state.get("alerts", [])
        if not isinstance(raw_alerts, list):
            raise ValueError("alerts inválido no estado persistido")
        ev._alerts = [_alert_from_dict(a) for a in raw_alerts]
        refs = [a.alert_ref for a in ev._alerts]
        if len(set(refs)) != len(refs):
            raise ValueError("alert_ref duplicado no estado persistido")
        return ev

    # -- avaliação (§4–§8.3) -------------------------------------------------

    def evaluate(
        self,
        now: datetime,
        devices: tuple[Device, ...] | list[Device],
        net_diag_api_failures: tuple[str, ...] = (),
    ) -> Evaluation:
        """Avalia uma fotografia da frota em ``now``.

        ``net_diag_api_failures`` lista os ``place_id`` cujo ``net_diag``
        mais recente reportou ``api_base`` ``http_5xx``/``tls_error``
        (§8.2/§8.3); >=2 sites distintos = suspeita de backend.
        """
        _require_aware(now)
        by_id = {d.device_id: d for d in devices}
        reachability: dict[str, str] = {}
        reasons: dict[str, str] = {}
        contexts: dict[str, dict] = {}

        # Self-report primeiro: a alcançabilidade do host governa a do
        # periférico mediado (§3.1.1).
        for device in devices:
            if device.type in MEDIATED_TYPES:
                continue
            state, reason, context = self._self_reachability(device, now)
            reachability[device.device_id] = state
            reasons[device.device_id] = reason
            contexts[device.device_id] = context
        for device in devices:
            if device.type not in MEDIATED_TYPES:
                continue
            state, reason, context = self._peripheral_reachability(
                device, reachability, now
            )
            reachability[device.device_id] = state
            reasons[device.device_id] = reason
            contexts[device.device_id] = context

        transitions = [
            Transition(d.device_id, self._reachability.get(d.device_id),
                       reachability[d.device_id], now)
            for d in devices
            if self._reachability.get(d.device_id) != reachability[d.device_id]
        ]

        events: list[Event] = []
        opened: list[FleetAlert] = []
        resolved: list[FleetAlert] = []
        findings: list[Finding] = []

        backend_suspected = self._backend_suspected(devices, reachability,
                                                    net_diag_api_failures)
        if backend_suspected:
            findings.append(Finding("backend_suspected", now, {
                "sites": sorted({d.place_id for d in devices if d.expected}),
                "net_diag_api_failure_sites": sorted(set(net_diag_api_failures)),
            }))

        # §8.3: sites com todos os esperados self-report offline.
        site_offline = self._site_offline_groups(devices, reachability)

        # Resoluções e back_online antes de aberturas: quem voltou resolve
        # o próprio alerta e, se for o primeiro do site, o de site (§8.3).
        for device in devices:
            self._resolve_device_alerts(device, reachability, reasons, now,
                                        events, resolved)
        for alert in list(self.open_alerts):
            if alert.kind != "site_unreachable":
                continue
            still_all_offline = alert.place_id in site_offline
            returned = any(
                reachability.get(dev_id) == "online"
                for dev_id in alert.affected_devices
            )
            if returned or (not still_all_offline and not backend_suspected):
                # >=1 voltou (§8.3) ou a correlação deixou de valer
                # (ex.: device saiu de active/paired). Sem retorno, é
                # mudança de expectativa/contexto, não recuperação.
                self._resolve(alert, now,
                              "recovered" if returned else "context_change",
                              resolved)

        if not backend_suspected:
            # Aberturas de site primeiro: suprimem as individuais (§8.3).
            for place_id, affected in sorted(site_offline.items()):
                alert = self._open_site_alert(place_id, affected, by_id,
                                              contexts, now, events, opened)
                for dev_id in affected:
                    individual = self._open_alert_for(dev_id, "device_offline")
                    if individual is not None:
                        individual.status = "suppressed"
                        individual.context = {**individual.context,
                                              "suppressed_by": alert.alert_ref}
            for device in devices:
                if reachability[device.device_id] != "offline":
                    continue
                if device.place_id in site_offline and device.type in SELF_TYPES:
                    continue  # suprimido pelo alerta de site (§8.3)
                self._open_device_alert(device, contexts[device.device_id],
                                        now, events, opened)

        self._reachability = dict(reachability)
        return Evaluation(
            reachability=reachability,
            transitions=transitions,
            events=events,
            opened_alerts=opened,
            resolved_alerts=resolved,
            open_alerts=self.open_alerts,
            findings=findings,
        )

    # -- alcançabilidade -----------------------------------------------------

    def _self_reachability(self, device: Device, now: datetime):
        if not device.expected:
            return "not_expected", "no_expectation", {}
        last_seen = self._effective_last_seen(device)
        if last_seen is None:
            return "unknown", "never_seen", {}  # §6: nunca bateu
        profile = device.profile
        warn, offline_after, max_silence = THRESHOLDS[
            (device.type, profile.coverage_class)
        ]
        silence = now - last_seen
        context = {
            "coverage_class": profile.coverage_class,
            "silence_seconds": silence.total_seconds(),
        }
        # §5: max_silence é teto absoluto, em qualquer contexto/janela.
        if silence > max_silence:
            return "offline", "max_silence", {**context, "threshold": "max_silence"}
        # §4 regra 2: fora da janela, silêncio é not_expected.
        if not profile.in_window(now):
            return "not_expected", "outside_operating_window", context
        if offline_after is not None and silence > offline_after:
            return "offline", "offline_after", {**context, "threshold": "offline_after"}
        if warn is not None and silence > warn:
            return "degraded", "warn_after", {**context, "threshold": "warn_after"}
        return "online", "within_warn_after", context

    def _peripheral_reachability(self, device: Device, reachability, now):
        if not device.expected:
            return "not_expected", "no_expectation", {}
        host_state = reachability.get(device.host_device_id or "")
        # §3.1.1: host offline/unknown (ou ausente/sem expectativa) não
        # fala pelo periférico — unknown, nunca offline.
        if host_state not in ("online", "degraded"):
            return "unknown", "host_silent", {"via_device_id": device.host_device_id}
        state = self._peripherals.get(device.device_id)
        if state is None or state.last_status is None:
            return "unknown", "never_reported", {"via_device_id": device.host_device_id}
        context = {
            "via_device_id": device.host_device_id,
            "peripheral_status": state.last_status,
            "unreachable_streak": state.unreachable_streak,
        }
        if state.unreachable_streak >= PERIPHERAL_UNREACHABLE_LIMIT:
            return "offline", "peripheral_unreachable", {
                **context, "threshold": "peripheral_unreachable"}
        if state.last_status == "ok":
            return "online", "host_reported_ok", context
        if state.last_status == "degraded":
            # §3.1.1: degraded retorna de offline a online; §5: a 1ª batida
            # degraded a partir de online é warn_after -> degraded.
            if (self._reachability.get(device.device_id) == "offline"
                    or device.device_id in self._degraded_recovered):
                # Trava até a próxima batida: reavaliar o mesmo relatório
                # não pode oscilar online -> degraded (idempotência).
                self._degraded_recovered.add(device.device_id)
                return "online", "host_reported_degraded", context
            return "degraded", "warn_after", {**context, "threshold": "warn_after"}
        if state.last_status == "unreachable":
            return "degraded", "warn_after", {**context, "threshold": "warn_after"}
        return "unknown", "host_not_probing", context

    def _alert_last_seen(self, device: Device) -> datetime | None:
        if device.type in MEDIATED_TYPES:
            state = self._peripherals.get(device.device_id)
            return state.last_report_at if state else None
        return self._effective_last_seen(device)

    def _effective_last_seen(self, device: Device) -> datetime | None:
        candidates = [t for t in (device.last_seen_at,
                                  self._last_seen.get(device.device_id)) if t]
        return max(candidates) if candidates else None

    # -- correlação §8.3 ------------------------------------------------------

    @staticmethod
    def _expected_self_by_site(devices) -> dict[str, list[Device]]:
        sites: dict[str, list[Device]] = {}
        for device in devices:
            if device.expected and device.type in SELF_TYPES:
                sites.setdefault(device.place_id, []).append(device)
        return sites

    def _site_offline_groups(self, devices, reachability) -> dict[str, tuple[str, ...]]:
        groups = {}
        for place_id, members in self._expected_self_by_site(devices).items():
            # Interpretação 1 (README): agregação exige >=2 esperados;
            # site de um só dispositivo é falha do dispositivo (§8.3 padrão 1).
            if len(members) >= 2 and all(
                reachability[m.device_id] == "offline" for m in members
            ):
                groups[place_id] = tuple(sorted(m.device_id for m in members))
        return groups

    def _backend_suspected(self, devices, reachability, net_diag_failures) -> bool:
        if len(set(net_diag_failures)) >= 2:
            return True  # §8.3: api_base falhando em múltiplos sites
        sites = self._expected_self_by_site(devices)
        if len(sites) < 2:
            return False  # um site só mudo é site_unreachable, não backend
        return all(
            reachability[m.device_id] == "offline"
            for members in sites.values() for m in members
        )

    # -- alertas §7 ------------------------------------------------------------

    def _open_alert_for(self, device_id: str, kind: str) -> FleetAlert | None:
        for alert in self._alerts:
            if (alert.device_id == device_id and alert.kind == kind
                    and alert.status in ("open", "suppressed")):
                return alert
        return None

    def _next_ref(self) -> str:
        self._alert_seq += 1
        return f"fal_{self._alert_seq:06d}"

    def _open_device_alert(self, device, context, now, events, opened):
        kind = ("peripheral_offline" if device.type in MEDIATED_TYPES
                else "device_offline")
        existing = self._open_alert_for(device.device_id, kind)
        if existing is not None:
            # §7 dedup: nova transição com alerta aberto só atualiza context;
            # alerta suprimido que volta a ser individual reabre como o mesmo.
            existing.context = {**context}
            if existing.status == "suppressed":
                existing.status = "open"
            return existing
        alert = FleetAlert(
            alert_ref=self._next_ref(),
            device_id=device.device_id,
            kind=kind,
            opened_at=now,
            last_seen_at=self._alert_last_seen(device),
            context=dict(context),
            place_id=device.place_id,
            via_device_id=device.host_device_id if kind == "peripheral_offline" else None,
        )
        self._alerts.append(alert)
        opened.append(alert)
        events.append(Event(
            type="device.offline_detected", at=now, device_id=device.device_id,
            place_id=device.place_id, via_device_id=alert.via_device_id,
            last_seen_at=alert.last_seen_at, context=dict(context),
            alert_ref=alert.alert_ref,
        ))
        return alert

    def _open_site_alert(self, place_id, affected, by_id, contexts, now,
                         events, opened):
        for alert in self._alerts:
            if (alert.kind == "site_unreachable" and alert.place_id == place_id
                    and alert.status == "open"):
                alert.affected_devices = affected  # dedup: atualiza contexto
                return alert
        last_seen_values = [
            t for t in (self._effective_last_seen(by_id[d]) for d in affected) if t
        ]
        alert = FleetAlert(
            alert_ref=self._next_ref(),
            device_id=None,
            kind="site_unreachable",
            opened_at=now,
            last_seen_at=max(last_seen_values) if last_seen_values else None,
            context={"affected_devices": list(affected)},
            place_id=place_id,
            affected_devices=affected,
        )
        self._alerts.append(alert)
        opened.append(alert)
        events.append(Event(
            type="site.unreachable", at=now, place_id=place_id,
            last_seen_at=alert.last_seen_at, alert_ref=alert.alert_ref,
            affected_devices=affected,
            context={"affected_devices": list(affected)},
        ))
        return alert

    def _has_new_signal(self, device, alert) -> bool:
        current = self._alert_last_seen(device)
        if current is None:
            return False
        return alert.last_seen_at is None or current > alert.last_seen_at

    def _resolve(self, alert, now, resolution, resolved):
        alert.status = "resolved"
        alert.resolved_at = now
        alert.resolution = resolution
        resolved.append(alert)

    def _resolve_device_alerts(self, device, reachability, reasons, now,
                               events, resolved):
        kind = ("peripheral_offline" if device.type in MEDIATED_TYPES
                else "device_offline")
        alert = self._open_alert_for(device.device_id, kind)
        if alert is None:
            # Sem alerta individual porque o de site suprimiu a abertura
            # (§8.3): a volta continua sendo device.back_online (§6).
            if (reachability[device.device_id] == "online"
                    and self._reachability.get(device.device_id) == "offline"):
                site_alert = next(
                    (a for a in self.open_alerts
                     if a.kind == "site_unreachable"
                     and device.device_id in a.affected_devices), None)
                if site_alert is not None:
                    events.append(Event(
                        type="device.back_online", at=now,
                        device_id=device.device_id, place_id=device.place_id,
                        last_seen_at=self._effective_last_seen(device),
                        alert_ref=site_alert.alert_ref,
                    ))
            return
        state = reachability[device.device_id]
        if state == "offline":
            return
        if reasons[device.device_id] == "outside_operating_window":
            return  # interpretação 3: fim de janela não resolve (§7)
        if state == "unknown" and device.type in MEDIATED_TYPES:
            return  # host mudo rebaixa a unknown (§3.1.1); alerta aguarda
        if not device.expected:
            resolution = "state_change"  # §7: saiu de active/paired
        elif state == "online" and self._has_new_signal(device, alert):
            resolution = "recovered"  # §7: batida voltou
        else:
            # Ainda esperado, não mais offline, sem batida nova que o traga
            # a online: o contexto mudou (ex.: coverage reclassificada).
            resolution = "context_change"
        self._resolve(alert, now, resolution, resolved)
        if resolution == "recovered":
            last_seen = self._alert_last_seen(device)
            events.append(Event(
                type="device.back_online", at=now, device_id=device.device_id,
                place_id=device.place_id,
                via_device_id=alert.via_device_id,
                last_seen_at=last_seen,
                silence_duration=(now - alert.last_seen_at
                                  if alert.last_seen_at else None),
                alert_ref=alert.alert_ref,
            ))


def _require_aware(moment: datetime) -> None:
    if moment.tzinfo is None:
        raise ValueError("instantes devem ter timezone (§1.2: tempo do servidor)")


# -- (de)serialização do estado exportado ------------------------------------

_REACHABILITY_STATES = frozenset(
    {"not_expected", "unknown", "online", "degraded", "offline"})
_PERIPHERAL_STATUSES = frozenset({"ok", "degraded", "unreachable", "unknown"})
_ALERT_KINDS = frozenset(
    {"device_offline", "peripheral_offline", "site_unreachable"})
_ALERT_STATUSES = frozenset({"open", "resolved", "suppressed"})
_RESOLUTIONS = frozenset({"recovered", "state_change", "context_change"})


def _iso(moment: datetime | None) -> str | None:
    return moment.isoformat() if moment is not None else None


def _parse_dt(value, field_name: str) -> datetime:
    if not isinstance(value, str):
        raise ValueError(f"{field_name} deve ser instante ISO 8601 com timezone")
    try:
        moment = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError as exc:
        raise ValueError(f"{field_name} inválido: {value!r}") from exc
    _require_aware(moment)
    return moment


def _dict(state: dict, key: str) -> dict:
    value = state.get(key, {})
    if not isinstance(value, dict):
        raise ValueError(f"{key} inválido no estado persistido")
    return value


def _enum(value, allowed: frozenset, field_name: str) -> str:
    if value not in allowed:
        raise ValueError(f"{field_name} inválido: {value!r}")
    return value


def _opt_str(value, field_name: str) -> str | None:
    if value is not None and not isinstance(value, str):
        raise ValueError(f"{field_name} deve ser string ou null")
    return value


def _alert_to_dict(alert: FleetAlert) -> dict:
    return {
        "alert_ref": alert.alert_ref,
        "device_id": alert.device_id,
        "kind": alert.kind,
        "opened_at": _iso(alert.opened_at),
        "last_seen_at": _iso(alert.last_seen_at),
        "context": dict(alert.context),
        "place_id": alert.place_id,
        "via_device_id": alert.via_device_id,
        "affected_devices": list(alert.affected_devices),
        "severity": alert.severity,
        "status": alert.status,
        "acknowledged_by": alert.acknowledged_by,
        "acknowledged_at": _iso(alert.acknowledged_at),
        "resolved_at": _iso(alert.resolved_at),
        "resolution": alert.resolution,
    }


def _alert_from_dict(raw) -> FleetAlert:
    if not isinstance(raw, dict):
        raise ValueError("alerta persistido deve ser um objeto JSON")
    for required in ("alert_ref", "kind", "opened_at", "place_id"):
        if not isinstance(raw.get(required), str) or not raw[required]:
            raise ValueError(f"alerta persistido sem {required} válido")
    context = raw.get("context", {})
    if not isinstance(context, dict):
        raise ValueError("context de alerta persistido inválido")
    affected = raw.get("affected_devices", [])
    if not isinstance(affected, list) or not all(
        isinstance(x, str) for x in affected
    ):
        raise ValueError("affected_devices de alerta persistido inválido")
    resolution = raw.get("resolution")
    if resolution is not None:
        resolution = _enum(resolution, _RESOLUTIONS, "resolution")
    return FleetAlert(
        alert_ref=raw["alert_ref"],
        device_id=_opt_str(raw.get("device_id"), "device_id"),
        kind=_enum(raw["kind"], _ALERT_KINDS, "kind"),
        opened_at=_parse_dt(raw["opened_at"], "opened_at"),
        last_seen_at=(
            _parse_dt(raw["last_seen_at"], "last_seen_at")
            if raw.get("last_seen_at") is not None else None),
        context=dict(context),
        place_id=raw["place_id"],
        via_device_id=_opt_str(raw.get("via_device_id"), "via_device_id"),
        affected_devices=tuple(affected),
        severity=_enum(raw.get("severity", "warn"), frozenset({"warn"}),
                       "severity"),
        status=_enum(raw.get("status", "open"), _ALERT_STATUSES, "status"),
        acknowledged_by=_opt_str(raw.get("acknowledged_by"),
                                 "acknowledged_by"),
        acknowledged_at=(
            _parse_dt(raw["acknowledged_at"], "acknowledged_at")
            if raw.get("acknowledged_at") is not None else None),
        resolved_at=(
            _parse_dt(raw["resolved_at"], "resolved_at")
            if raw.get("resolved_at") is not None else None),
        resolution=resolution,
    )
