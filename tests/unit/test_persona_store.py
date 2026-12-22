"""Exercise the UI's persona operations through Sophia's interface."""

from datetime import datetime, timezone
from unittest.mock import Mock, patch

import pytest
import requests

from apollo.config.settings import SophiaConfig
from apollo.data.models import PersonaEntry
from apollo.data.persona_store import PersonaApiError, PersonaDiaryStore

STAMP = "2026-06-01T12:00:00+00:00"


@pytest.fixture
def store():
    return PersonaDiaryStore(
        SophiaConfig(host="sophia.example", port=47000, api_key="token")
    )


def response(data):
    reply = Mock()
    reply.content = b"json"
    reply.json.return_value = data
    reply.raise_for_status.return_value = None
    return reply


def entry_payload(entry_id="p1"):
    return {
        "entry_id": entry_id,
        "timestamp": STAMP,
        "entry_type": "belief",
        "content": "An annotation",
        "metadata": {"source": "operator"},
    }


@patch("apollo.client.persona_client.requests.request")
def test_create_uses_sophia_assigned_identity(request, store):
    request.return_value = response(
        {"entry_id": "p1", "cwm_state_id": "cwm1", "timestamp": STAMP}
    )
    result = store.create_entry(
        PersonaEntry(
            id="local-proposal",
            timestamp=datetime.now(timezone.utc),
            entry_type="belief",
            content="An annotation",
            metadata={"source": "operator"},
        )
    )
    assert result.id == "p1"
    assert result.timestamp == datetime.fromisoformat(STAMP)
    assert request.call_args.args[:2] == (
        "POST",
        "http://sophia.example:47000/persona/entries",
    )
    assert request.call_args.kwargs["headers"]["Authorization"] == "Bearer token"
    assert request.call_args.kwargs["json"]["metadata"] == {"source": "operator"}


@patch("apollo.client.persona_client.requests.request")
def test_list_unwraps_sophia_page(request, store):
    request.return_value = response({"entries": [entry_payload()], "total": 1})
    entries = store.list_entries(entry_type="belief", offset=5, limit=20)
    assert entries[0].id == "p1"
    assert request.call_args.kwargs["params"] == {
        "entry_type": "belief",
        "offset": 5,
        "limit": 20,
    }


@patch("apollo.client.persona_client.requests.request")
def test_get_maps_sophia_entry_identifier(request, store):
    request.return_value = response(entry_payload("p2"))
    assert store.get_entry("p2").id == "p2"


@patch("apollo.client.persona_client.requests.request")
def test_get_missing_entry(request, store):
    reply = response(None)
    reply.status_code = 404
    reply.raise_for_status.side_effect = requests.HTTPError(response=reply)
    request.return_value = reply
    assert store.get_entry("missing") is None


@patch("apollo.client.persona_client.requests.request")
def test_offline_sophia_is_reported(request, store):
    request.side_effect = requests.ConnectionError("offline")
    with pytest.raises(PersonaApiError) as caught:
        store.list_entries()
    assert caught.value.status_code == 503


@patch("apollo.client.persona_client.requests.request")
def test_validation_failure_preserves_upstream_status(request, store):
    reply = response(None)
    reply.status_code = 422
    reply.text = "invalid entry type"
    reply.raise_for_status.side_effect = requests.HTTPError(response=reply)
    request.return_value = reply
    with pytest.raises(PersonaApiError) as caught:
        store.create_entry(
            PersonaEntry(
                id="local-proposal",
                timestamp=datetime.now(timezone.utc),
                entry_type="invalid",
                content="Annotation",
            )
        )
    assert caught.value.status_code == 422
