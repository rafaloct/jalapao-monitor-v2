"""Unit tests for monitor_delta normative surveillance Cloud Function (GCP port).

Port of ops/aws/lambda/test_monitor_delta.py: FakeS3 -> FakeGcsClient
(bucket().blob().download_as_bytes()/upload_from_string()), FakeSNS ->
FakePublisher (publish().result()).
"""

from __future__ import annotations

import json
import unittest
from datetime import datetime, timezone
from typing import Any

import monitor_delta


class FakeBlob:
    def __init__(self, bucket: "FakeBucket", name: str) -> None:
        self._bucket = bucket
        self.name = name

    def download_as_bytes(self) -> bytes:
        if self.name not in self._bucket.objects:
            raise FileNotFoundError(self.name)
        return self._bucket.objects[self.name]

    def upload_from_string(self, data: bytes, content_type: str | None = None) -> None:
        self._bucket.objects[self.name] = (
            data.encode("utf-8") if isinstance(data, str) else data
        )


class FakeBucket:
    def __init__(self, objects: dict[str, bytes] | None = None) -> None:
        self.objects: dict[str, bytes] = dict(objects or {})

    def blob(self, name: str) -> FakeBlob:
        return FakeBlob(self, name)


class FakeGcsClient:
    def __init__(self, objects: dict[str, bytes] | None = None) -> None:
        self._bucket = FakeBucket(objects)

    def bucket(self, name: str) -> FakeBucket:
        return self._bucket


class FakeFuture:
    def __init__(self, message_id: str) -> None:
        self._id = message_id

    def result(self, timeout: float | None = None) -> str:
        return self._id


class FakePublisher:
    def __init__(self) -> None:
        self.published: list[dict[str, Any]] = []

    def publish(self, topic_path: str, data: bytes, **attrs: Any) -> FakeFuture:
        self.published.append(
            {"topic": topic_path, "data": data, "attrs": attrs}
        )
        return FakeFuture(f"pubsub-msg-{len(self.published)}")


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

    def test_first_run_writes_snapshot_and_notifies_pubsub(self) -> None:
        gcs = FakeGcsClient()
        pub = FakePublisher()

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
            bucket="jalapao-normative-watch",
            alerts_topic="projects/jalapao-monitor/topics/jalapao-normative-alerts",
            storage_client=gcs,
            publisher=pub,
            fetcher=fake_fetcher,
            now_utc=datetime(2026, 11, 25, 19, 0, 0, tzinfo=timezone.utc),
        )

        self.assertTrue(res["baseline_initialized"])
        self.assertEqual(res["changes_detected"], 0)
        self.assertEqual(res["pubsub_message_id"], "pubsub-msg-1")
        self.assertIn("snapshots/latest.json", gcs._bucket.objects)
        self.assertIn(
            "snapshots/2026/11/25/snapshot-20261125T190000Z.json",
            gcs._bucket.objects,
        )
        self.assertEqual(len(pub.published), 1)
        self.assertEqual(
            pub.published[0]["topic"],
            "projects/jalapao-monitor/topics/jalapao-normative-alerts",
        )

    def test_delta_detection_writes_diff_and_notifies(self) -> None:
        gcs = FakeGcsClient(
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
        pub = FakePublisher()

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
            bucket="jalapao-normative-watch",
            alerts_topic="projects/jalapao-monitor/topics/jalapao-normative-alerts",
            storage_client=gcs,
            publisher=pub,
            fetcher=fake_fetcher,
            now_utc=datetime(2026, 11, 25, 20, 0, 0, tzinfo=timezone.utc),
        )

        self.assertFalse(res["baseline_initialized"])
        self.assertEqual(res["changes_detected"], 1)
        self.assertIsNotNone(res["diff_key"])
        self.assertIn(res["diff_key"], gcs._bucket.objects)
        self.assertEqual(len(pub.published), 1)
        self.assertIn("1 alteracao", pub.published[0]["attrs"]["subject"])

    def test_no_delta_no_notify(self) -> None:
        gcs = FakeGcsClient(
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
        pub = FakePublisher()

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
            bucket="jalapao-normative-watch",
            alerts_topic="projects/jalapao-monitor/topics/jalapao-normative-alerts",
            storage_client=gcs,
            publisher=pub,
            fetcher=fake_fetcher,
            now_utc=datetime(2026, 11, 26, 9, 0, 0, tzinfo=timezone.utc),
        )

        self.assertFalse(res["baseline_initialized"])
        self.assertEqual(res["changes_detected"], 0)
        self.assertIsNone(res["pubsub_message_id"])
        self.assertEqual(len(pub.published), 0)


if __name__ == "__main__":
    unittest.main()
