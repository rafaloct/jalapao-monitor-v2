"""Testes do IdempotencyLedger (AWS-IDEM-01) com DynamoDB/SQS via moto.

Aceite da spec:
- replay tardio (>5 min da janela nativa do FIFO) → `duplicate` sem
  duplicar contagem no agregado diario;
- payload adulterado com a mesma chave → 422 (PayloadFingerprintMismatch);
- validacao explicita de `expiration`: item vencido (TTL ainda nao varreu,
  o sweep pode levar ate 48h) e tratado como chave nova;
- MessageGroupId = tenant#place#device_id no producer FIFO.
"""

import json
import time
import uuid
from types import SimpleNamespace

import boto3
import pytest
from moto import mock_aws

import ingest_idempotente as mod
from ingest_idempotente import (
    IdempotencyLedger,
    PayloadFingerprintMismatch,
    payload_fingerprint,
)
from producer import message_group_id, send_to_fifo

REGION = "sa-east-1"
LEDGER = "jalapao-idempotency-ledger"
EVENTS = "jalapao-shadow-events"
AGGS = "jalapao-shadow-aggregates"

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


def _create_tables(ddb):
    ddb.create_table(
        TableName=LEDGER,
        KeySchema=[{"AttributeName": "pk", "KeyType": "HASH"}],
        AttributeDefinitions=[{"AttributeName": "pk", "AttributeType": "S"}],
        BillingMode="PAY_PER_REQUEST",
    )
    ddb.create_table(
        TableName=EVENTS,
        KeySchema=[
            {"AttributeName": "pk", "KeyType": "HASH"},
            {"AttributeName": "sk", "KeyType": "RANGE"},
        ],
        AttributeDefinitions=[
            {"AttributeName": "pk", "AttributeType": "S"},
            {"AttributeName": "sk", "AttributeType": "S"},
        ],
        BillingMode="PAY_PER_REQUEST",
    )
    ddb.create_table(
        TableName=AGGS,
        KeySchema=[{"AttributeName": "pk", "KeyType": "HASH"}],
        AttributeDefinitions=[{"AttributeName": "pk", "AttributeType": "S"}],
        BillingMode="PAY_PER_REQUEST",
    )


@pytest.fixture
def aws():
    with mock_aws():
        ddb = boto3.client("dynamodb", region_name=REGION)
        _create_tables(ddb)
        sqs = boto3.client("sqs", region_name=REGION)
        yield SimpleNamespace(ddb=ddb, sqs=sqs)


def _ledger(aws, **kw):
    kw.setdefault("ttl_seconds", 30 * 24 * 3600)
    return IdempotencyLedger(
        client=aws.ddb,
        ledger_table=LEDGER,
        events_table=EVENTS,
        aggregates_table=AGGS,
        **kw,
    )


def _scan_count(ddb, table):
    return ddb.scan(TableName=table, Select="COUNT")["Count"]


def _daily_total(ddb, tenant, place, day, shards=8):
    """Soma os shards do agregado diario (write sharding → leitura soma)."""
    total = 0
    for shard in range(shards):
        item = ddb.get_item(
            TableName=AGGS,
            Key={"pk": {"S": f"DAGG#{tenant}#{place}#{day}#S{shard:02d}"}},
        ).get("Item")
        if item:
            total += int(item["event_count"]["N"])
    return total


def test_apply_grava_evento_chave_e_agregado(aws):
    ledger = _ledger(aws)
    result = ledger.ingest(ENVELOPE, tenant_id=TENANT)

    assert result["status"] == "applied"
    assert result["version"] == 1
    uuid.UUID(result["event_id"])
    assert _scan_count(aws.ddb, LEDGER) == 1
    assert _scan_count(aws.ddb, EVENTS) == 1
    assert _daily_total(aws.ddb, TENANT, "plc_synth01", "2026-10-08") == 1

    pk = IdempotencyLedger.ledger_pk(
        TENANT, "act_synth01", "dev_synth01", ENVELOPE["idempotency_key"]
    )
    item = aws.ddb.get_item(TableName=LEDGER, Key={"pk": {"S": pk}})["Item"]
    assert item["payload_fingerprint"]["S"] == payload_fingerprint(
        ENVELOPE["payload"]
    )
    expiration = int(item["expiration"]["N"])
    assert expiration > int(time.time()) + 6 * 24 * 3600


def test_replay_tardio_retorna_duplicate_sem_duplicar_contagem(aws):
    """Replay >5min: fora da janela do FIFO, o ledger e o que deduplica."""
    clock = iter([1_700_000_000, 1_700_000_000 + 6 * 60])
    ledger = _ledger(aws, clock=lambda: next(clock, 1_700_000_900))

    first = ledger.ingest(ENVELOPE, tenant_id=TENANT)
    replay = ledger.ingest(ENVELOPE, tenant_id=TENANT)

    assert replay["status"] == "duplicate"
    assert replay["event_id"] == first["event_id"]
    assert replay["version"] == first["version"]
    # Contagem nao duplica: transacao inteira cancelou antes do aggregate.
    assert _scan_count(aws.ddb, EVENTS) == 1
    assert _daily_total(aws.ddb, TENANT, "plc_synth01", "2026-10-08") == 1


def test_payload_adulterado_mesma_chave_retorna_422(aws):
    ledger = _ledger(aws)
    ledger.ingest(ENVELOPE, tenant_id=TENANT)

    tampered = dict(ENVELOPE, payload={"place_id": "plc_synth01", "shift": "night"})
    with pytest.raises(PayloadFingerprintMismatch):
        ledger.ingest(tampered, tenant_id=TENANT)

    # A adulteracao nao grava nada: nem evento, nem contagem extra.
    assert _scan_count(aws.ddb, EVENTS) == 1
    assert _daily_total(aws.ddb, TENANT, "plc_synth01", "2026-10-08") == 1


def test_item_expirado_no_ledger_permite_novo_apply(aws):
    """TTL sweep pode levar 48h: item vencido presente = chave nova."""
    ledger = _ledger(aws)
    past = int(time.time()) - 60
    aws.ddb.put_item(
        TableName=LEDGER,
        Item={
            "pk": {
                "S": IdempotencyLedger.ledger_pk(
                    TENANT, "act_synth01", "dev_synth01",
                    ENVELOPE["idempotency_key"],
                )
            },
            "payload_fingerprint": {"S": "stale"},
            "response": {"S": "{}"},
            "event_id": {"S": str(uuid.uuid4())},
            "created_at": {"N": str(past - 1000)},
            "expiration": {"N": str(past)},
        },
    )
    result = ledger.ingest(ENVELOPE, tenant_id=TENANT)
    assert result["status"] == "applied"
    assert _scan_count(aws.ddb, EVENTS) == 1


def test_versao_sequencial_por_entidade(aws):
    ledger = _ledger(aws)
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


def test_outro_device_mesma_chave_nao_e_duplicata(aws):
    ledger = _ledger(aws)
    ledger.ingest(ENVELOPE, tenant_id=TENANT)
    other = dict(ENVELOPE, device_id="dev_synth02")
    result = ledger.ingest(other, tenant_id=TENANT)
    assert result["status"] == "applied"


def test_shard_deterministico_por_chave(aws):
    ledger = _ledger(aws)
    pk1 = ledger.aggregate_pk(TENANT, "plc", "2026-10-08", ENVELOPE["idempotency_key"])
    pk2 = ledger.aggregate_pk(TENANT, "plc", "2026-10-08", ENVELOPE["idempotency_key"])
    assert pk1 == pk2
    assert pk1.startswith("DAGG#mateiros#plc#2026-10-08#S")


def test_ledger_expirado_com_evento_presente_reconcilia_como_duplicate(aws):
    """TTL ainda nao varreu o ledger, mas a trilha append-only e permanente.

    O Put condicional do ledger passa porque o item esta expirado; o Put do
    evento falha porque ele ja existe. A resolucao precisa consultar a trilha
    em vez de tratar como corrida de versao e esgotar retry.
    """
    ledger = _ledger(aws)
    first = ledger.ingest(ENVELOPE, tenant_id=TENANT)
    pk = IdempotencyLedger.ledger_pk(
        TENANT, "act_synth01", "dev_synth01", ENVELOPE["idempotency_key"]
    )
    aws.ddb.update_item(
        TableName=LEDGER,
        Key={"pk": {"S": pk}},
        UpdateExpression="SET expiration = :past",
        ExpressionAttributeValues={":past": {"N": str(int(time.time()) - 1)}},
    )

    replay = ledger.ingest(ENVELOPE, tenant_id=TENANT)

    assert replay["status"] == "duplicate"
    assert replay["event_id"] == first["event_id"]
    assert _scan_count(aws.ddb, EVENTS) == 1
    assert _daily_total(aws.ddb, TENANT, "plc_synth01", "2026-10-08") == 1


def test_handler_fifo_para_no_primeiro_erro_transitorio_e_marca_restante(aws, monkeypatch):
    ledger = _ledger(aws)
    monkeypatch.setattr(mod, "_ledger_from_env", lambda: ledger)

    first_env = dict(
        ENVELOPE,
        idempotency_key="3f8b2c1a-1111-4bbb-8ccc-111111111111",
    )
    second_env = dict(
        ENVELOPE,
        command="session.close",
        idempotency_key="3f8b2c1a-2222-4bbb-8ccc-111111111111",
        payload={"place_id": "plc_synth01", "session_id": "ses_synth01"},
    )
    original_ingest = ledger.ingest

    def flaky_ingest(envelope, *, tenant_id):
        if envelope["idempotency_key"] == first_env["idempotency_key"]:
            raise RuntimeError("throttle simulado")
        return original_ingest(envelope, tenant_id=tenant_id)

    monkeypatch.setattr(ledger, "ingest", flaky_ingest)
    records = []
    for message_id, envelope in [("m1", first_env), ("m2", second_env)]:
        records.append(
            {
                "messageId": message_id,
                "body": json.dumps(envelope),
                "messageAttributes": {
                    "tenant_id": {"stringValue": TENANT},
                    "place_id": {"stringValue": "plc_synth01"},
                },
            }
        )

    result = mod.handler({"Records": records}, None)

    assert result == {
        "batchItemFailures": [
            {"itemIdentifier": "m1"},
            {"itemIdentifier": "m2"},
        ]
    }
    # O segundo record nao commitou antes do retry causalmente anterior.
    assert _scan_count(aws.ddb, EVENTS) == 0


def test_producer_message_group_id_tenant_place_device(aws):
    assert (
        message_group_id("mateiros", "plc_synth01", "dev_synth01")
        == "mateiros#plc_synth01#dev_synth01"
    )
    queue = aws.sqs.create_queue(
        QueueName="jalapao-ingest.fifo",
        Attributes={"FifoQueue": "true", "ContentBasedDeduplication": "false"},
    )
    resp = send_to_fifo(
        aws.sqs, queue["QueueUrl"], ENVELOPE, tenant_id=TENANT
    )
    msgs = aws.sqs.receive_message(
        QueueUrl=queue["QueueUrl"], AttributeNames=["All"], MaxNumberOfMessages=1
    )["Messages"]
    assert msgs[0]["Attributes"]["MessageGroupId"] == "mateiros#plc_synth01#dev_synth01"
    assert msgs[0]["Attributes"]["MessageDeduplicationId"] == ENVELOPE["idempotency_key"]
    assert json.loads(msgs[0]["Body"])["command"] == "session.open"
    assert resp["ResponseMetadata"]["HTTPStatusCode"] == 200


def test_handler_processa_batch_e_isola_veneno(aws, monkeypatch):
    ledger = _ledger(aws)
    monkeypatch.setattr(mod, "_ledger_from_env", lambda: ledger)

    good = {
        "messageId": "m1",
        "body": json.dumps(ENVELOPE),
        "messageAttributes": {
            "tenant_id": {"stringValue": TENANT},
            "place_id": {"stringValue": "plc_synth01"},
        },
    }
    poison = {"messageId": "m2", "body": "{nao-e-json"}
    result = mod.handler({"Records": [good, poison]}, None)

    assert result == {"batchItemFailures": []}
    assert _scan_count(aws.ddb, EVENTS) == 1


def test_handler_nao_reenfileira_fingerprint_divergente(aws, monkeypatch):
    ledger = _ledger(aws)
    monkeypatch.setattr(mod, "_ledger_from_env", lambda: ledger)
    ledger.ingest(ENVELOPE, tenant_id=TENANT)

    tampered = dict(
        ENVELOPE, payload={"place_id": "plc_synth01", "shift": "night"}
    )
    record = {
        "messageId": "m9",
        "body": json.dumps(tampered),
        "messageAttributes": {"tenant_id": {"stringValue": TENANT}},
    }
    result = mod.handler({"Records": [record]}, None)
    # Veneno terminal (equivale ao 422 da entrada): nao retrya na fila.
    assert result == {"batchItemFailures": []}
    assert _daily_total(aws.ddb, TENANT, "plc_synth01", "2026-10-08") == 1
