"""Testes do IdempotencyLedger GCP (GCP-IAC-01) com Firestore fake.

Port de ops/aws/shadow/lambda/test_ingest_idempotente.py (moto DynamoDB →
fake Firestore duck-typed, sem SDK nem emulador). O fake implementa o
subconjunto usado pelo modulo: collection().document(), transaction()
como context manager (writes em buffer aplicados no __exit__), tx.get /
tx.set(merge) / tx.create e a resolucao do sentinela Increment (.value).

Aceite da spec (inalterado do AWS-IDEM-01):
- replay tardio → `duplicate` sem duplicar contagem no agregado diario;
- payload adulterado com a mesma chave → 422 (PayloadFingerprintMismatch);
- validacao explicita de `expiration`: doc vencido (TTL ainda nao varreu)
  e tratado como chave nova;
- replay apos sweep do TTL do ledger com evento presente → `duplicate`
  reconstruido da trilha;
- ordering_key = tenant_id#place_id no producer Pub/Sub (spec GCP);
- push handler: veneno terminal (JSON invalido / fingerprint divergente)
  recebe ack 200 sem retry; falha transitoria → 500 (nack → DLQ).
"""

import base64
import json
import time
import uuid
from datetime import UTC, datetime

import pytest

import ingest_idempotente as mod
from ingest_idempotente import (
    IdempotencyLedger,
    PayloadFingerprintMismatch,
    payload_fingerprint,
)
from producer import ordering_key, publish_envelope

LEDGER = "idempotency_ledger"
EVENTS = "events"
AGGS = "aggregates"

ENVELOPE = {
    "schema_version": "1.0.0",
    "command": "session.open",
    "idempotency_key": "3f8b2c1a-aaaa-4bbb-8ccc-111111111111",
    "actor_id": "act_synth01",
    "device_id": "dev_synth01",
    "occurred_at": "2026-10-08T13:10:00Z",
    "payload": {"place_id": "plc_synth01", "shift": "morning"},
}
TENANT = "mateiros"


# ---------------------------------------------------------------------------
# Firestore fake — subconjunto duck-typed do google.cloud.firestore
# ---------------------------------------------------------------------------


class FakeConflict(Exception):
    """create() sobre doc existente / colisao simulada no commit."""


class FakeSnapshot:
    def __init__(self, data):
        self.exists = data is not None
        self._data = dict(data) if data else {}

    def to_dict(self):
        return dict(self._data)


class FakeDocRef:
    def __init__(self, client, collection, doc_id):
        self._client = client
        self.collection = collection
        self.doc_id = doc_id

    @property
    def path(self):
        return f"{self.collection}/{self.doc_id}"


class FakeCollection:
    def __init__(self, client, name):
        self._client = client
        self.name = name

    def document(self, doc_id):
        return FakeDocRef(self._client, self.name, doc_id)


def _resolve(value, current=None):
    """Resolve o sentinela Increment (SDK ou local) via atributo `.value`."""
    if hasattr(value, "value") and not isinstance(value, (dict, list, str)):
        return (current or 0) + value.value
    return value


class FakeTransaction:
    """Espelha a interface explicita do cliente real: _begin/_commit/_rollback
    + in_progress (o `with` do Firestore real nao inicia a transacao)."""

    def __init__(self, client):
        self._client = client
        self._ops = []
        self._in_progress = False

    @property
    def in_progress(self):
        return self._in_progress

    def _begin(self):
        self._in_progress = True

    def _rollback(self):
        self._ops = []
        self._in_progress = False

    def get(self, ref):
        data = self._client._store.get(ref.collection, {}).get(ref.doc_id)
        return FakeSnapshot(data)

    def set(self, ref, data, merge=False):
        self._ops.append(("set", ref, data, merge))

    def create(self, ref, data):
        self._ops.append(("create", ref, data))

    def _commit(self):
        store = self._client._store
        for op in self._ops:
            kind, ref = op[0], op[1]
            coll = store.setdefault(ref.collection, {})
            if kind == "create":
                if ref.doc_id in coll:
                    raise FakeConflict(ref.path)
                coll[ref.doc_id] = dict(op[2])
            else:
                _, _, data, merge = op
                doc = coll.setdefault(ref.doc_id, {}) if merge else {}
                for k, v in data.items():
                    doc[k] = _resolve(v, doc.get(k))
                coll[ref.doc_id] = doc
        self._in_progress = False


class FakeFirestoreClient:
    def __init__(self):
        self._store: dict[str, dict[str, dict]] = {}

    def collection(self, name):
        return FakeCollection(self, name)

    def transaction(self):
        return FakeTransaction(self)


class FakeFuture:
    def __init__(self, message_id):
        self._id = message_id

    def result(self, timeout=None):
        return self._id


class FakePublisher:
    def __init__(self):
        self.published: list[dict] = []

    def publish(self, topic_path, data, ordering_key="", **attrs):
        self.published.append(
            {
                "topic": topic_path,
                "data": data,
                "ordering_key": ordering_key,
                "attrs": attrs,
            }
        )
        return FakeFuture(f"pubsub-msg-{len(self.published)}")


# ---------------------------------------------------------------------------
# helpers
# ---------------------------------------------------------------------------


@pytest.fixture
def fs():
    return FakeFirestoreClient()


def _ledger(fs, **kw):
    kw.setdefault("ttl_seconds", 30 * 24 * 3600)
    return IdempotencyLedger(
        client=fs,
        ledger_collection=LEDGER,
        events_collection=EVENTS,
        aggregates_collection=AGGS,
        **kw,
    )


def _doc_count(fs, collection):
    return len(fs._store.get(collection, {}))


def _daily_total(fs, tenant, place, day, shards=8):
    """Soma os shards do agregado diario (write sharding → leitura soma)."""
    total = 0
    for shard in range(shards):
        doc = fs._store.get(AGGS, {}).get(
            f"DAGG#{tenant}#{place}#{day}#S{shard:02d}"
        )
        if doc:
            total += int(doc["event_count"])
    return total


def _push_body(envelope, tenant=TENANT):
    return {
        "message": {
            "data": base64.b64encode(
                json.dumps(envelope).encode("utf-8")
            ).decode("ascii"),
            "attributes": {"tenant_id": tenant, "place_id": "plc_synth01"},
            "messageId": "m1",
        },
        "subscription": "projects/p/subscriptions/jalapao-ingest-push",
    }


# ---------------------------------------------------------------------------
# testes
# ---------------------------------------------------------------------------


def test_apply_grava_evento_chave_e_agregado(fs):
    ledger = _ledger(fs)
    result = ledger.ingest(ENVELOPE, tenant_id=TENANT)

    assert result["status"] == "applied"
    assert result["version"] == 1
    uuid.UUID(result["event_id"])
    assert _doc_count(fs, LEDGER) == 1
    assert _doc_count(fs, EVENTS) == 1
    assert _daily_total(fs, TENANT, "plc_synth01", "2026-10-08") == 1

    pk = IdempotencyLedger.ledger_pk(
        TENANT, "act_synth01", "dev_synth01", ENVELOPE["idempotency_key"]
    )
    doc = fs._store[LEDGER][pk]
    assert doc["payload_fingerprint"] == payload_fingerprint(ENVELOPE["payload"])
    # expiration e Timestamp (habilita TTL policy do Firestore)
    assert doc["expiration"] > datetime.fromtimestamp(
        time.time() + 6 * 24 * 3600, UTC
    )


def test_replay_tardio_retorna_duplicate_sem_duplicar_contagem(fs):
    """Replay fora de qualquer janela: o ledger e a unica dedup do GCP."""
    clock = iter([1_700_000_000, 1_700_000_000 + 6 * 60])
    ledger = _ledger(fs, clock=lambda: next(clock, 1_700_000_900))

    first = ledger.ingest(ENVELOPE, tenant_id=TENANT)
    replay = ledger.ingest(ENVELOPE, tenant_id=TENANT)

    assert replay["status"] == "duplicate"
    assert replay["event_id"] == first["event_id"]
    assert replay["version"] == first["version"]
    # Nada regravado: nem evento, nem contagem extra no agregado.
    assert _doc_count(fs, EVENTS) == 1
    assert _daily_total(fs, TENANT, "plc_synth01", "2026-10-08") == 1


def test_payload_adulterado_mesma_chave_retorna_422(fs):
    ledger = _ledger(fs)
    ledger.ingest(ENVELOPE, tenant_id=TENANT)

    tampered = dict(ENVELOPE, payload={"place_id": "plc_synth01", "shift": "night"})
    with pytest.raises(PayloadFingerprintMismatch):
        ledger.ingest(tampered, tenant_id=TENANT)

    assert _doc_count(fs, EVENTS) == 1
    assert _daily_total(fs, TENANT, "plc_synth01", "2026-10-08") == 1


def test_item_expirado_no_ledger_permite_novo_apply(fs):
    """TTL sweep eventual: doc vencido presente = chave nova."""
    ledger = _ledger(fs)
    past = int(time.time()) - 60
    fs._store.setdefault(LEDGER, {})[
        IdempotencyLedger.ledger_pk(
            TENANT, "act_synth01", "dev_synth01", ENVELOPE["idempotency_key"]
        )
    ] = {
        "payload_fingerprint": "stale",
        "response": "{}",
        "event_id": str(uuid.uuid4()),
        "created_at": datetime.fromtimestamp(past - 1000, UTC),
        "expiration": datetime.fromtimestamp(past, UTC),  # vencido
    }
    result = ledger.ingest(ENVELOPE, tenant_id=TENANT)
    assert result["status"] == "applied"
    assert _doc_count(fs, EVENTS) == 1


def test_replay_apos_sweep_do_ledger_reconstrui_duplicate_da_trilha(fs):
    """Ledger varrido pelo TTL + evento presente → duplicate da trilha."""
    ledger = _ledger(fs)
    first = ledger.ingest(ENVELOPE, tenant_id=TENANT)

    # Simula o sweep: apaga o doc do ledger, mantem o evento.
    pk = IdempotencyLedger.ledger_pk(
        TENANT, "act_synth01", "dev_synth01", ENVELOPE["idempotency_key"]
    )
    del fs._store[LEDGER][pk]

    replay = ledger.ingest(ENVELOPE, tenant_id=TENANT)
    assert replay["status"] == "duplicate"
    assert replay["event_id"] == first["event_id"]
    assert _doc_count(fs, EVENTS) == 1
    assert _daily_total(fs, TENANT, "plc_synth01", "2026-10-08") == 1


def test_versao_sequencial_por_entidade(fs):
    ledger = _ledger(fs)
    first = ledger.ingest(ENVELOPE, tenant_id=TENANT)
    second_env = dict(
        ENVELOPE,
        command="session.close",
        idempotency_key="9aaa2c1a-bbbb-4ccc-8ddd-222222222222",
        payload={
            "place_id": "plc_synth01",
            "session_id": first["entity_id"],
        },
    )
    second = ledger.ingest(second_env, tenant_id=TENANT)
    assert second["status"] == "applied"
    assert second["version"] == first["version"] + 1


def test_outro_device_mesma_chave_nao_e_duplicata(fs):
    ledger = _ledger(fs)
    ledger.ingest(ENVELOPE, tenant_id=TENANT)
    other = dict(ENVELOPE, device_id="dev_synth02")
    result = ledger.ingest(other, tenant_id=TENANT)
    assert result["status"] == "applied"


def test_shard_deterministico_por_chave(fs):
    ledger = _ledger(fs)
    pk1 = ledger.aggregate_pk(TENANT, "plc", "2026-10-08", ENVELOPE["idempotency_key"])
    pk2 = ledger.aggregate_pk(TENANT, "plc", "2026-10-08", ENVELOPE["idempotency_key"])
    assert pk1 == pk2
    assert pk1.startswith("DAGG#mateiros#plc#2026-10-08#S")


def test_producer_ordering_key_tenant_place(fs):
    """ordering_key = tenant_id#place_id (spec GCP — sem sufixo device)."""
    assert ordering_key("mateiros", "plc_synth01") == "mateiros#plc_synth01"
    pub = FakePublisher()
    future = publish_envelope(
        pub,
        "projects/p/topics/jalapao-ingest",
        ENVELOPE,
        tenant_id=TENANT,
    )
    msg = pub.published[0]
    assert msg["ordering_key"] == "mateiros#plc_synth01"
    assert msg["attrs"] == {"tenant_id": "mateiros", "place_id": "plc_synth01"}
    assert json.loads(msg["data"].decode("utf-8"))["command"] == "session.open"
    assert future.result() == "pubsub-msg-1"


def test_handle_push_processa_e_isola_veneno(fs):
    ledger = _ledger(fs)

    good = _push_body(ENVELOPE)
    poison = {"message": {"data": base64.b64encode(b"{nao-e-json").decode()}}
    result, status = mod.handle_push(good, ledger=ledger)
    assert status == 200
    assert result["status"] == "applied"
    assert _doc_count(fs, EVENTS) == 1

    result, status = mod.handle_push(poison, ledger=ledger)
    assert status == 200  # ack — veneno terminal nao retrya
    assert result["status"] == "discarded"
    assert _doc_count(fs, EVENTS) == 1


def test_handle_push_replay_retorna_duplicate(fs):
    ledger = _ledger(fs)
    first, _ = mod.handle_push(_push_body(ENVELOPE), ledger=ledger)
    replay, status = mod.handle_push(_push_body(ENVELOPE), ledger=ledger)
    assert status == 200
    assert replay["status"] == "duplicate"
    assert replay["event_id"] == first["event_id"]
    assert _daily_total(fs, TENANT, "plc_synth01", "2026-10-08") == 1


def test_handle_push_nao_reenfileira_fingerprint_divergente(fs):
    ledger = _ledger(fs)
    ledger.ingest(ENVELOPE, tenant_id=TENANT)

    tampered = dict(
        ENVELOPE, payload={"place_id": "plc_synth01", "shift": "night"}
    )
    result, status = mod.handle_push(_push_body(tampered), ledger=ledger)
    # Veneno terminal (equivale ao 422 da entrada): ack, nao vai a DLQ.
    assert status == 200
    assert result["status"] == "rejected"
    assert _daily_total(fs, TENANT, "plc_synth01", "2026-10-08") == 1


def test_handle_push_falha_transitoria_retorna_500(fs, monkeypatch):
    ledger = _ledger(fs)
    monkeypatch.setattr(
        ledger, "ingest", lambda *a, **k: (_ for _ in ()).throw(RuntimeError("x"))
    )
    result, status = mod.handle_push(_push_body(ENVELOPE), ledger=ledger)
    assert status == 500  # nack → retry → DLQ apos max_delivery_attempts
    assert result["status"] == "error"
