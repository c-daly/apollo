"""Apollo keeps its UI interfaces available independently of its peers."""

from unittest.mock import Mock

import requests
from fastapi.testclient import TestClient
from neo4j import GraphDatabase

from apollo.api import server


def test_health_probe_success_rate_expires_old_results(monkeypatch):
    manager = server.DiagnosticsManager()
    times = iter([0.0, 1.0, 61.0, 62.0])
    monkeypatch.setattr(server, "time", Mock(monotonic=lambda: next(times)))
    assert manager.record_hcg_probe(True) == 100.0
    assert manager.record_hcg_probe(True) == 100.0
    assert manager.record_hcg_probe(False) == 0.0
    assert manager.record_hcg_probe(True) == 50.0


def test_startup_and_recovery_without_database_access(monkeypatch):
    monkeypatch.setattr(server, "_OTEL_AVAILABLE", False)
    monkeypatch.setenv("SOPHIA_HOST", "sophia.invalid")
    monkeypatch.setenv("SOPHIA_API_TOKEN", "test-token")
    monkeypatch.delenv("NEO4J_URI", raising=False)
    monkeypatch.delenv("NEO4J_USER", raising=False)
    monkeypatch.delenv("NEO4J_PASSWORD", raising=False)

    def reject_database(*args, **kwargs):
        raise AssertionError("Apollo attempted to instantiate a Neo4j driver")

    blocked_driver = Mock(side_effect=reject_database)
    monkeypatch.setattr(GraphDatabase, "driver", blocked_driver)
    available = False

    def sophia_response(url, **kwargs):
        if not available:
            raise requests.ConnectionError("Sophia is offline")
        assert kwargs["headers"]["Authorization"] == "Bearer test-token"
        reply = Mock()
        reply.raise_for_status.return_value = None
        if url.endswith("/hcg/health"):
            reply.json.return_value = {"status": "healthy", "neo4j_connected": True}
        elif url.endswith("/hcg/entities"):
            reply.json.return_value = [
                {
                    "id": "concept-1",
                    "type": "concept",
                    "name": "example",
                    "properties": {},
                }
            ]
        elif url.endswith("/hcg/processes"):
            reply.json.return_value = []
        else:
            raise AssertionError(f"Unexpected request: {url}")
        return reply

    monkeypatch.setattr(requests, "get", sophia_response)

    with TestClient(server.app) as client:
        assert client.get("/api/hcg/health").json()["status"] == "degraded"
        assert client.get("/api/hcg/entities").status_code == 503
        assert client.get("/api/diagnostics/logs").status_code == 200

        available = True
        assert client.get("/api/hcg/health").json()["status"] == "healthy"
        response = client.get("/api/hcg/entities")
        assert response.status_code == 200
        assert response.json()[0]["id"] == "concept-1"

    blocked_driver.assert_not_called()
