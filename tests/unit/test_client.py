"""Tests for Sophia and Hermes clients."""

import json
from datetime import datetime
from unittest.mock import MagicMock, Mock

import pytest
from urllib3 import HTTPResponse

from apollo.client.sophia_client import SophiaClient, SophiaResponse
from apollo.client.hermes_client import HermesClient, HermesResponse
from apollo.config.settings import HermesConfig, SophiaConfig
from apollo.sdk import build_sophia_sdk
from logos_hermes_sdk.models.llm_message import LLMMessage
from logos_hermes_sdk.models.llm_request import LLMRequest
from logos_sophia_sdk.rest import RESTResponse


@pytest.fixture
def sophia_wire(monkeypatch: pytest.MonkeyPatch) -> tuple[SophiaClient, Mock]:
    """Stub HTTP transport while exercising generated request and response models."""
    config = SophiaConfig(host="test-host", port=9090, api_key="test-key")
    sdk = build_sophia_sdk(config)
    transport = Mock()
    monkeypatch.setattr(sdk.api_client.rest_client, "request", transport)
    return SophiaClient(config, sdk), transport


def sophia_wire_response(payload: dict, status: int = 200) -> RESTResponse:
    return RESTResponse(
        HTTPResponse(
            body=json.dumps(payload).encode(),
            status=status,
            headers={"Content-Type": "application/json"},
        )
    )


def test_sophia_client_initialization() -> None:
    """Test SophiaClient initialization."""
    config = SophiaConfig(host="test-host", port=9090)
    client = SophiaClient(config)

    assert client.config == config
    assert client.base_url == "http://test-host:9090"
    assert client.timeout == 30


def test_sophia_client_send_command() -> None:
    """Test sending command returns connection error when service unavailable."""
    # Use explicit unreachable config to avoid picking up test env vars
    config = SophiaConfig(host="localhost", port=59999)
    client = SophiaClient(config)

    response = client.send_command("test command")

    assert isinstance(response, SophiaResponse)
    assert response.success is False
    assert response.error


def test_sophia_client_get_state() -> None:
    """Test getting state returns connection error when service unavailable."""
    # Use explicit unreachable config to avoid picking up test env vars
    config = SophiaConfig(host="localhost", port=59999)
    client = SophiaClient(config)

    response = client.get_state()

    assert isinstance(response, SophiaResponse)
    assert response.success is False
    assert response.error


def test_sophia_client_get_plans() -> None:
    """Test getting plans returns connection error when service unavailable."""
    # Use explicit unreachable config to avoid picking up test env vars
    config = SophiaConfig(host="localhost", port=59999)
    client = SophiaClient(config)

    response = client.get_plans(limit=5)

    assert isinstance(response, SophiaResponse)
    assert response.success is False
    assert response.error


def test_sophia_client_reads_current_state_wire(
    sophia_wire: tuple[SophiaClient, Mock],
) -> None:
    client, transport = sophia_wire
    snapshot = {
        "state_id": "current_state",
        "state": {"red_block": {"grasped": False, "location": "bin"}},
        "timestamp": "2026-12-24T00:00:00+00:00",
    }
    transport.return_value = sophia_wire_response(snapshot)

    result = client.get_state()

    assert result.success, result.error
    assert result.data == {
        **snapshot,
        "timestamp": datetime.fromisoformat(snapshot["timestamp"]),
    }
    assert transport.call_args.args == ("GET", "http://test-host:9090/state")
    assert transport.call_args.kwargs["headers"]["Authorization"] == "Bearer test-key"


@pytest.mark.parametrize(
    ("args", "kwargs", "query"),
    [
        ((), {"limit": 5}, "limit=5"),
        ((7, None, "CWM_G"), {}, "types=cwm_g&limit=7"),
        ((), {"model_type": "CWM_E"}, "types=cwm_e&limit=10"),
        ((), {"cursor": ""}, "limit=10"),
    ],
)
def test_legacy_state_filters_use_persisted_history(
    sophia_wire: tuple[SophiaClient, Mock], args: tuple, kwargs: dict, query: str
) -> None:
    client, transport = sophia_wire
    transport.return_value = sophia_wire_response({"states": [], "total": 0})
    result = client.get_state(*args, **kwargs)
    assert result.success, result.error
    assert result.data["states"] == []
    assert transport.call_args.args == ("GET", f"http://test-host:9090/cwm?{query}")


def test_legacy_cursor_returns_structured_error_without_replaying_first_page(
    sophia_wire: tuple[SophiaClient, Mock],
) -> None:
    client, transport = sophia_wire
    rejected = client.get_state(limit=5, cursor="an-opaque-token")
    assert not rejected.success
    assert rejected.error and "after_timestamp" in rejected.error
    transport.assert_not_called()
    transport.return_value = sophia_wire_response({"states": [], "total": 0})
    result = client.get_state_history(after_timestamp="2026-12-24T00:00:00Z")
    assert result.success, result.error
    assert transport.call_args.args == (
        "GET",
        "http://test-host:9090/cwm?after_timestamp=2026-12-24T00%3A00%3A00Z&limit=10",
    )


def test_sophia_client_reads_persisted_cwm_history_wire(
    sophia_wire: tuple[SophiaClient, Mock],
) -> None:
    client, transport = sophia_wire
    history = {
        "states": [
            {
                "state_id": "cwm-imagined",
                "model_type": "CWM_G",
                "source": "simulator",
                "timestamp": "2026-12-24T00:00:00+00:00",
                "confidence": 0.6,
                "status": "imagined",
                "links": {"plan_id": "plan-1"},
                "tags": [],
                "data": {"reason": "candidate"},
            }
        ],
        "total": 1,
        "model_type": None,
    }
    transport.return_value = sophia_wire_response(history)

    result = client.get_plans(limit=7)

    assert result.success, result.error
    assert result.data["states"] == history["states"]
    assert result.data["total"] == history["total"]
    assert result.data.get("model_type") is None
    assert transport.call_args.args == ("GET", "http://test-host:9090/cwm?limit=7")


@pytest.mark.parametrize(
    ("operation", "args", "expected_body"),
    [
        (
            "send_command",
            ("move a block",),
            {
                "goal": {"description": "move a block", "target_state": ""},
                "metadata": {"source": "apollo-cli"},
            },
        ),
        (
            "create_goal",
            ("move a block", {"priority": "high", "origin": "operator"}),
            {
                "goal": {"description": "move a block", "target_state": ""},
                "priority": "high",
                "metadata": {"origin": "operator"},
            },
        ),
        (
            "invoke_planner",
            ("red_block_in_bin",),
            {
                "goal": {
                    "description": "red_block_in_bin",
                    "target_state": "red_block_in_bin",
                },
            },
        ),
    ],
)
def test_sophia_client_plan_wire(
    sophia_wire: tuple[SophiaClient, Mock],
    operation: str,
    args: tuple,
    expected_body: dict,
) -> None:
    client, transport = sophia_wire
    plan = {
        "plan": [
            {
                "id": "move",
                "name": "Move the block",
                "type": "process",
                "action_type": "move",
                "target": "red_block",
            }
        ],
        "goal": expected_body["goal"],
        "plan_id": "a560d187-8490-46cf-8fa0-82b867f0ecc4",
        "created_at": "2026-12-24T00:00:00+00:00",
    }
    transport.return_value = sophia_wire_response(plan, status=201)

    result = getattr(client, operation)(*args)

    assert result.success, result.error
    assert result.data == {
        **plan,
        "created_at": datetime.fromisoformat(plan["created_at"]),
    }
    assert transport.call_args.args == ("POST", "http://test-host:9090/plan")
    assert transport.call_args.kwargs["body"] == expected_body


def test_sophia_client_health_check() -> None:
    """Test health check returns False when service unavailable."""
    # Use explicit unreachable config to avoid picking up test env vars
    config = SophiaConfig(host="localhost", port=59999)
    client = SophiaClient(config)

    health = client.health_check()

    assert health is False


def test_sophia_client_create_goal() -> None:
    """Test creating goal returns connection error when service unavailable."""
    # Use explicit unreachable config to avoid picking up test env vars
    config = SophiaConfig(host="localhost", port=59999)
    client = SophiaClient(config)

    response = client.create_goal("Navigate to kitchen", {"priority": "high"})

    assert isinstance(response, SophiaResponse)
    assert response.success is False
    assert response.error


def test_sophia_client_invoke_planner() -> None:
    """Test invoking planner returns connection error when service unavailable."""
    # Use explicit unreachable config to avoid picking up test env vars
    config = SophiaConfig(host="localhost", port=59999)
    client = SophiaClient(config)

    response = client.invoke_planner("goal_12345")

    assert isinstance(response, SophiaResponse)
    assert response.success is False
    assert response.error


def test_sophia_client_execute_step() -> None:
    """Test executing step returns connection error when service unavailable."""
    # Use explicit unreachable config to avoid picking up test env vars
    config = SophiaConfig(host="localhost", port=59999)
    client = SophiaClient(config)

    response = client.execute_step("plan_12345", step_index=0)

    assert isinstance(response, SophiaResponse)
    assert response.success is False
    assert "talos" in response.error.lower()


def test_hermes_client_llm_generate_failure() -> None:
    """Hermes LL.M call should fail gracefully when the service is unavailable."""
    from apollo.sdk import HermesSDK

    config = HermesConfig()

    # Mock the SDK to force a failure
    mock_sdk = MagicMock(spec=HermesSDK)
    mock_sdk.default = MagicMock()
    mock_sdk.default.llm_generate.side_effect = Exception("Connection refused")
    mock_sdk.base_url = "http://mock-host"
    mock_sdk.timeout = 30

    client = HermesClient(config, sdk=mock_sdk)

    request = LLMRequest(
        messages=[LLMMessage(role="user", content="Hello Hermes")],
        metadata={"surface": "test"},
    )
    response = client.llm_generate(request)

    assert isinstance(response, HermesResponse)
    assert response.success is False
    assert response.error is not None
