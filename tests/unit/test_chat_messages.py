"""Exercise the configured, bearer-protected conversation replay proxy."""

import asyncio
from contextlib import asynccontextmanager
from types import SimpleNamespace

import httpx
import pytest
from fastapi.testclient import TestClient

from apollo.api import server


@asynccontextmanager
async def _noop_lifespan(_app):
    yield


def _page(**updates):
    return {
        "version": 1,
        "life_id": "life-1",
        "conversation_id": "conversation-1",
        "through_sequence": 37,
        "next_sequence": 37,
        "has_more": False,
        "messages": [
            {
                "event_id": "followup-output:action-1",
                "life_id": "life-1",
                "conversation_id": "conversation-1",
                "request_id": "request-1",
                "sequence": 35,
                "role": "assistant",
                "text": "An additional thought. Café 🐦",
                "occurred_at": "2026-12-23T12:00:00.123456Z",
                "kind": "followup",
                "action_id": "action-1",
                "decision_id": "decision-1",
                "decision_digest": "a" * 64,
            }
        ],
        **updates,
    }


def _client(monkeypatch, handler, *, host="sophia"):
    config = SimpleNamespace(
        sophia=SimpleNamespace(host=host, port=47000, timeout=9, api_key="test-token")
    )
    monkeypatch.setattr(server.ApolloConfig, "load", lambda: config)
    monkeypatch.setattr(server.app.router, "lifespan_context", _noop_lifespan)
    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    monkeypatch.setattr(server.app.state, "http_client", client, raising=False)
    return TestClient(server.app)


@pytest.mark.parametrize(
    "host, base_url",
    [
        ("sophia", "http://sophia:47000"),
        ("https://sophia.example/", "https://sophia.example"),
        ("http://gateway:9000/sophia/", "http://gateway:9000/sophia"),
    ],
)
def test_replays_exact_conversation_page(monkeypatch, host, base_url):
    """Only the configured Sophia owner supplies durable utterance text."""

    def upstream(request):
        assert request.method == "GET"
        assert request.url.copy_with(query=None) == f"{base_url}/conversations/messages"
        assert dict(request.url.params) == {
            "life_id": "life-1",
            "conversation_id": "conversation-1",
            "after_sequence": "20",
            "limit": "12",
        }
        assert request.headers["authorization"] == "Bearer test-token"
        return httpx.Response(200, json=_page())

    with _client(monkeypatch, upstream, host=host) as client:
        response = client.get(
            "/api/chat/messages",
            params={
                "conversation_id": "conversation-1",
                "life_id": "life-1",
                "after_sequence": 20,
                "limit": 12,
            },
        )
    assert response.status_code == 200
    assert response.json() == _page()


@pytest.mark.parametrize(
    "status, detail, expected",
    [
        (404, "Not Found", 503),
        (404, "Unknown life", 404),
        (409, "Conversation owner changed", 409),
        (422, "Invalid cursor", 422),
        (401, "Invalid token", 503),
        (500, "Unavailable", 503),
    ],
)
def test_upstream_failure_does_not_claim_chat_history(
    monkeypatch, status, detail, expected
):
    with _client(
        monkeypatch, lambda _: httpx.Response(status, json={"detail": detail})
    ) as client:
        response = client.get("/api/chat/messages?conversation_id=conversation-1")
    assert response.status_code == expected


def test_unreachable_owner_and_invalid_scope(monkeypatch):
    def unavailable(request):
        raise httpx.ConnectError("owner unavailable", request=request)

    with _client(monkeypatch, unavailable) as client:
        assert (
            client.get("/api/chat/messages?conversation_id=conversation-1").status_code
            == 503
        )

    with _client(monkeypatch, lambda _: httpx.Response(200, json=_page())) as client:
        assert (
            client.get("/api/chat/messages?conversation_id=different").status_code
            == 502
        )
        assert (
            client.get(
                "/api/chat/messages?conversation_id=conversation-1&after_sequence=35"
            ).status_code
            == 502
        )
        assert (
            client.get(
                "/api/chat/messages?conversation_id=conversation-1&limit=101"
            ).status_code
            == 422
        )


@pytest.mark.parametrize(
    "status, phase, expected",
    [
        (200, "warming_up", "warming_up"),
        (503, "unavailable", "unavailable"),
        (200, "ready", "ready"),
        (200, "internal-details", None),
        (200, None, None),
    ],
)
def test_independent_graph_and_history_status(monkeypatch, status, phase, expected):
    def upstream(request):
        assert request.extensions["timeout"]["read"] == server.HISTORY_READ_TIMEOUT
        headers = {"X-Sophia-Graph-Startup": phase} if phase else {}
        return httpx.Response(status, headers=headers, json=_page())

    with _client(monkeypatch, upstream) as client:
        response = client.get("/api/chat/messages?conversation_id=conversation-1")
    assert response.status_code == status
    assert response.headers.get("X-Sophia-Graph-Startup") == expected
    if status == 200:
        assert response.json() == _page()


@pytest.mark.parametrize(
    "status,hint,expected",
    [(503, "1", "1"), (503, "99999", None), (500, "1", None), (200, "1", None)],
)
def test_propagates_only_the_bounded_pending_read_hint(
    monkeypatch, status, hint, expected
):
    def upstream(request):
        return httpx.Response(
            status,
            headers={
                "Retry-After": hint,
                "X-Sophia-Graph-Startup": "warming_up",
                "X-Internal": "private",
            },
            json=_page(),
        )

    with _client(monkeypatch, upstream) as client:
        result = client.get(
            "/api/chat/messages?conversation_id=conversation-1",
            headers={"Origin": "http://localhost"},
        )
    assert result.status_code == (200 if status == 200 else 503)
    assert result.headers.get("Retry-After") == expected
    assert "Retry-After" in result.headers["Access-Control-Expose-Headers"]
    assert result.headers["X-Sophia-Graph-Startup"] == "warming_up"
    assert "X-Internal" not in result.headers


def test_stalled_poll_is_cancelled_and_recovers_at_identical_cursor(monkeypatch):
    cursors = []
    cancelled = []

    async def upstream(request):
        cursors.append(request.url.params["after_sequence"])
        if len(cursors) == 1:
            try:
                await asyncio.Event().wait()
            finally:
                cancelled.append(True)
        return httpx.Response(200, json=_page())

    monkeypatch.setattr(server, "HISTORY_READ_TIMEOUT", 0.1)
    url = "/api/chat/messages?conversation_id=conversation-1&after_sequence=20"
    with _client(monkeypatch, upstream) as client:
        assert client.get(url).status_code == 503
        assert cancelled == [True]
        assert client.get(url).json() == _page()
    assert cursors == ["20", "20"]
