"""Unit tests for monitor_delta normative surveillance Lambda."""

from __future__ import annotations

import json
import unittest
from datetime import datetime, timezone
from typing import Any

from botocore.exceptions import ClientError

import monitor_delta


class FakeBody:
    def __init__(self, data: bytes) -> None:
        self._data = data

    def read(self) -> bytes:
        return self._data


class FakeS3:
    def __init__(self, initial: dict[str, bytes] | None = None) -> None:
        self.objects: dict[str, bytes] = dict(initial or {})

    def get_object(self, Bucket: str, Key: str) -> dict[str, Any]:
        if Key not in self.objects:
            raise ClientError(
                {"Error": {"Code": "NoSuchKey", "Message": "Not Found"}},
                "GetObject",
            )
        return {"Body": FakeBody(self.objects[Key])}

    def put_object(self, Bucket: str, Key: str, Body: bytes, **kwargs: Any) -> dict[str, Any]:
        self.objects[Key] = Body
        return {"ETag": '"fake"'}


class FakeSNS:
    def __init__(self) -> None:
        self.published: list[dict[str, Any]] = []

    def publish(self, TopicArn: str, Subject: str, Message: str) -> dict[str, str]:
        self.published.append(
            {"TopicArn": TopicArn, "Subject": Subject, "Message": Message}
        )
        return {"MessageId": f"msg-{len(self.published)}"}


class MonitorDeltaTests(unittest.TestCase):
    def test_summarize_barco_json_strips_raw_text(self) -> None:
        raw = json.dumps(
            {
                "current_page": 1,
                "data": [
                    {
                        "id": 1176,
                        "edicao": "0971",
                        "tipo_edicao_id": 1,
                        "data": "2026-11-12",
                        "conteudo": "DECRETO SOBRE TURISMO E CAPACIDADE CPF 000.000.000-00",
                    }
                ],
            }
        )
        summary = monitor_delta._summarize_barco_json(raw)
        serialized = json.dumps(summary)
        self.assertNotIn("000.000.000-00", serialized)
        self.assertEqual(summary["latest_editions"][0]["edicao"], "0971")
        self.assertIn("turismo", summary["latest_editions"][0]["keyword_hits"])
        self.assertIn("capacidade", summary["latest_editions"][0]["keyword_hits"])

    def test_first_run_writes_snapshot_and_notifies_sns(self) -> None:
        s3 = FakeS3()
        sns = FakeSNS()

        def fake_fetcher(src: dict[str, str], timeout_sec: int = 10) -> dict[str, Any]:
            return {
                "id": src["id"],
                "name": src["name"],
                "url": src["url"],
                "ok": True,
                "http_status": 200,
                "digest": f"digest-{src['id']}-v1",
            }

        res = monitor_delta.run_watch(
            bucket="jalapao-normative-watch-sa-east-1-634781127625",
            sns_topic_arn="arn:aws:sns:sa-east-1:634781127625:jalapao-normative-alerts",
            s3_client=s3,
            sns_client=sns,
            fetcher=fake_fetcher,
            now_utc=datetime(2026, 11, 25, 19, 0, 0, tzinfo=timezone.utc),
        )

        self.assertTrue(res["baseline_initialized"])
        self.assertEqual(res["changes_detected"], 0)
        self.assertEqual(res["sns_message_id"], "msg-1")
        self.assertIn("snapshots/latest.json", s3.objects)
        self.assertIn("snapshots/2026/11/25/snapshot-20261125T190000Z.json", s3.objects)
        self.assertEqual(len(sns.published), 1)

    def test_delta_detection_writes_diff_and_notifies(self) -> None:
        s3 = FakeS3(
            {
                "snapshots/latest.json": json.dumps(
                    {
                        "sources": [
                            {"id": src["id"], "digest": f"digest-{src['id']}-v1"}
                            for src in monitor_delta.SOURCES
                        ]
                    }
                ).encode("utf-8")
            }
        )
        sns = FakeSNS()

        def fake_fetcher(src: dict[str, str], timeout_sec: int = 10) -> dict[str, Any]:
            digest = (
                "digest-mateiros-v2"
                if src["id"] == "mateiros_barco_digital"
                else f"digest-{src['id']}-v1"
            )
            return {
                "id": src["id"],
                "name": src["name"],
                "url": src["url"],
                "ok": True,
                "http_status": 200,
                "digest": digest,
            }

        res = monitor_delta.run_watch(
            bucket="jalapao-normative-watch-sa-east-1-634781127625",
            sns_topic_arn="arn:aws:sns:sa-east-1:634781127625:jalapao-normative-alerts",
            s3_client=s3,
            sns_client=sns,
            fetcher=fake_fetcher,
            now_utc=datetime(2026, 11, 25, 20, 0, 0, tzinfo=timezone.utc),
        )

        self.assertFalse(res["baseline_initialized"])
        self.assertEqual(res["changes_detected"], 1)
        self.assertIsNotNone(res["diff_key"])
        self.assertIn(res["diff_key"], s3.objects)
        self.assertEqual(len(sns.published), 1)
        self.assertIn("1 alteracao", sns.published[0]["Subject"])


if __name__ == "__main__":
    unittest.main()
