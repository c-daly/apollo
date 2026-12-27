"""Unit regressions for observation of the actual E2E context store."""

import json
from unittest.mock import Mock, call

import pytest
import redis

from tests.e2e.conversation_context import read_context, wait_for_context


@pytest.mark.parametrize("raw,generation", [(None, "generation"), ("[]", None)])
def test_read_context_rejects_unpaired_generation(raw, generation):
    store = Mock(spec=redis.Redis)
    store.mget.return_value = [raw, generation, None]
    with pytest.raises(AssertionError, match="published together"):
        read_context(store, "session")


@pytest.mark.parametrize("require_items", [True, False])
def test_wait_for_context_waits_for_late_user_stage(monkeypatch, require_items):
    """An assistant-first publication can receive more context at the same generation."""
    turn = f"{1:020d}:{'a' * 64}:"
    generation = f"{turn}01"
    assistant = {"payload": "[]", "graph": "", "associations": ""}
    items = [{"kind": "association", "name": "Notebook"}] if require_items else []
    user = {
        "payload": json.dumps(items),
        "graph": "",
        "associations": json.dumps(items)[1:-1],
    }
    store = Mock(spec=redis.Redis)
    store.mget.side_effect = [
        ["[]", generation, json.dumps({"turn": turn, "01": assistant})],
        [
            "[]",
            generation,
            json.dumps({"turn": f"{0:020d}:{'a' * 64}:", "00": user, "01": assistant}),
        ],
        [
            json.dumps(items),
            generation,
            json.dumps({"turn": turn, "00": user, "01": assistant}),
        ],
    ]
    monkeypatch.setattr("tests.e2e.conversation_context.time.sleep", lambda _: None)

    assert wait_for_context(store, "session", require_items=require_items) == {
        "generation": generation,
        "items": items,
        "complete": True,
    }
    keys = [
        "sophia:context:session",
        "sophia:context-generation:session",
        "sophia:context-stages:session",
    ]
    assert store.mget.call_args_list == [call(keys)] * 3
