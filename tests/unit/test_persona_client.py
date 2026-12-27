"""Tests for persona client."""

from unittest.mock import Mock

import pytest

from apollo.cli.main import _persona_api_base_url
from apollo.client.persona_client import PersonaClient
from apollo.config.settings import PersonaApiConfig


def test_persona_client_initialization() -> None:
    config = PersonaApiConfig(host="example.com", port=9001, timeout=5)
    client = PersonaClient(config)

    assert client.base_url == "http://example.com:9001"
    assert client.timeout == 5


def test_persona_client_create_entry_failure() -> None:
    """Should surface connection failure when API is unavailable."""
    config = PersonaApiConfig(host="localhost", port=59999, timeout=1)
    client = PersonaClient(config)

    response = client.create_entry(
        content="test entry",
        entry_type="observation",
        summary=None,
        sentiment=None,
        confidence=None,
        process=[],
        goal=[],
        emotion=[],
    )

    assert response.success is False
    assert response.error


@pytest.mark.parametrize(
    "host", ["localhost", "http://localhost:9001", "http://localhost:9001/api/"]
)
def test_persona_and_diagnostics_use_apollo_api_prefix(monkeypatch, host) -> None:
    config = PersonaApiConfig(host=host, port=9001, timeout=5)
    request = Mock(return_value=Mock(content=b"[]", json=Mock(return_value=[])))
    monkeypatch.setattr("apollo.client.persona_client.requests.request", request)
    client = PersonaClient(config, apollo_api=True)
    response = client.list_entries(None, None, None, None, limit=5, offset=0)
    assert response.success
    assert request.call_args.args[:2] == (
        "GET",
        "http://localhost:9001/api/persona/entries",
    )
    assert _persona_api_base_url(config) == "http://localhost:9001"


@pytest.mark.parametrize(
    "host,expected",
    [
        ("sophia.example", "http://sophia.example:9001/persona/entries"),
        ("http://sophia.example:9100", "http://sophia.example:9100/persona/entries"),
        (
            "http://apollo.example:9001/api/",
            "http://apollo.example:9001/api/persona/entries",
        ),
    ],
)
def test_persona_client_preserves_explicit_direct_endpoint(
    monkeypatch, host, expected
) -> None:
    request = Mock(return_value=Mock(content=b"[]", json=Mock(return_value=[])))
    monkeypatch.setattr("apollo.client.persona_client.requests.request", request)
    client = PersonaClient(PersonaApiConfig(host=host, port=9001))
    assert client.list_entries(None, None, None, None, limit=5, offset=0).success
    assert request.call_args.args[:2] == ("GET", expected)
