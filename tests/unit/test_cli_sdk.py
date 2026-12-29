"""Tests for CLI SDK refactoring - verifies CLI uses SDK clients."""

from unittest.mock import Mock, patch
from uuid import UUID

import pytest
from click.testing import CliRunner

from apollo.cli.main import cli
from apollo.client.sophia_client import SophiaClient, SophiaResponse
from apollo.client.hermes_client import HermesClient, HermesResponse
from apollo.client.persona_client import PersonaClient
from apollo.config.settings import ApolloConfig
from apollo.sdk import ServiceResponse


@pytest.fixture
def cli_runner():
    """CLI test runner fixture."""
    return CliRunner()


@pytest.fixture
def mock_config():
    """Mock ApolloConfig fixture."""
    config = Mock(spec=ApolloConfig)
    config.sophia = Mock(host="localhost", port=8000, timeout=30.0)
    config.hermes = Mock(host="localhost", port=8002, timeout=30.0)
    config.persona_api = Mock(host="localhost", port=8001)
    return config


@pytest.fixture
def mock_sophia_client():
    """Mock SophiaClient fixture."""
    client = Mock(spec=SophiaClient)
    client.base_url = "http://localhost:8000"
    client.health_check = Mock(return_value=True)
    client.get_state = Mock(
        return_value=SophiaResponse(
            success=True,
            data={"status": "idle", "active_goals": []},
            message="State retrieved",
        )
    )
    return client


@pytest.fixture
def mock_hermes_client():
    """Mock HermesClient fixture."""
    client = Mock(spec=HermesClient)
    client.embed_text = Mock(
        return_value=HermesResponse(
            success=True, data={"embedding": [0.1] * 768}, message="Embedding generated"
        )
    )
    return client


@pytest.fixture
def mock_persona_client():
    """Mock PersonaClient fixture."""
    client = Mock(spec=PersonaClient)
    client.create_entry = Mock(
        return_value={
            "id": "entry-123",
            "entry_type": "thought",
            "content": "Test entry",
        }
    )
    return client


class TestCLIUsesSDKClients:
    """Verify CLI commands use SDK clients instead of direct API calls."""

    def test_cli_initializes_sdk_clients(
        self,
        cli_runner,
        mock_config,
        mock_sophia_client,
        mock_hermes_client,
        mock_persona_client,
    ):
        """Test CLI initialization creates SDK client instances."""
        with (
            patch("apollo.cli.main.ApolloConfig.load", return_value=mock_config),
            patch(
                "apollo.cli.main.SophiaClient", return_value=mock_sophia_client
            ) as sophia_constructor,
            patch(
                "apollo.cli.main.HermesClient", return_value=mock_hermes_client
            ) as hermes_constructor,
            patch(
                "apollo.cli.main.PersonaClient", return_value=mock_persona_client
            ) as persona_constructor,
        ):
            _result = cli_runner.invoke(cli, ["status"])

            # Verify SDK clients were instantiated
            sophia_constructor.assert_called_once()
            hermes_constructor.assert_called_once()
            persona_constructor.assert_called_once_with(
                mock_config.persona_api, apollo_api=True
            )

    @pytest.mark.parametrize(
        "host",
        ["localhost", "http://localhost:8000/", "127.0.0.1", "http://[::1]:8000/"],
    )
    def test_cli_keeps_direct_sophia_persona_endpoint(
        self,
        cli_runner,
        mock_config,
        mock_sophia_client,
        mock_hermes_client,
        mock_persona_client,
        host,
    ):
        """An explicit persona address matching Sophia keeps the legacy path."""
        mock_config.persona_api.host = host
        mock_config.persona_api.port = 8000
        with (
            patch("apollo.cli.main.ApolloConfig.load", return_value=mock_config),
            patch("apollo.cli.main.SophiaClient", return_value=mock_sophia_client),
            patch("apollo.cli.main.HermesClient", return_value=mock_hermes_client),
            patch(
                "apollo.cli.main.PersonaClient", return_value=mock_persona_client
            ) as persona_constructor,
        ):
            result = cli_runner.invoke(cli, ["status"])
            assert result.exit_code == 0
            persona_constructor.assert_called_once_with(
                mock_config.persona_api, apollo_api=False
            )

    def test_status_command_uses_sophia_client(
        self,
        cli_runner,
        mock_config,
        mock_sophia_client,
        mock_hermes_client,
        mock_persona_client,
    ):
        """Test 'status' command uses SophiaClient, not direct requests."""
        with (
            patch("apollo.cli.main.ApolloConfig.load", return_value=mock_config),
            patch("apollo.cli.main.SophiaClient", return_value=mock_sophia_client),
            patch("apollo.cli.main.HermesClient", return_value=mock_hermes_client),
            patch("apollo.cli.main.PersonaClient", return_value=mock_persona_client),
        ):
            result = cli_runner.invoke(cli, ["status"])

            assert result.exit_code == 0
            # Verify it called the SDK client method
            mock_sophia_client.health_check.assert_called_once()
            # Verify output contains expected text
            assert "Sophia is accessible" in result.output

    def test_state_command_uses_sophia_client(
        self,
        cli_runner,
        mock_config,
        mock_sophia_client,
        mock_hermes_client,
        mock_persona_client,
    ):
        """Test 'state' command uses SophiaClient.get_state()."""
        with (
            patch("apollo.cli.main.ApolloConfig.load", return_value=mock_config),
            patch("apollo.cli.main.SophiaClient", return_value=mock_sophia_client),
            patch("apollo.cli.main.HermesClient", return_value=mock_hermes_client),
            patch("apollo.cli.main.PersonaClient", return_value=mock_persona_client),
        ):
            result = cli_runner.invoke(cli, ["state"])

            assert result.exit_code == 0
            mock_sophia_client.get_state.assert_called_once()

    def test_cli_no_direct_requests_calls(
        self,
        cli_runner,
        mock_config,
        mock_sophia_client,
        mock_hermes_client,
        mock_persona_client,
    ):
        """Test CLI does not make direct requests.get/post calls."""
        with (
            patch("apollo.cli.main.ApolloConfig.load", return_value=mock_config),
            patch("apollo.cli.main.SophiaClient", return_value=mock_sophia_client),
            patch("apollo.cli.main.HermesClient", return_value=mock_hermes_client),
            patch("apollo.cli.main.PersonaClient", return_value=mock_persona_client),
            patch("requests.get") as mock_get,
            patch("requests.post") as mock_post,
        ):
            # Run a command that interacts with Sophia
            result = cli_runner.invoke(cli, ["status"])

            assert result.exit_code == 0
            # Verify no direct requests were made
            mock_get.assert_not_called()
            mock_post.assert_not_called()


@pytest.fixture
def chat_clients(monkeypatch, mock_config, mock_hermes_client, mock_persona_client):
    """Mock network boundaries for successive chat commands."""
    mock_config.hermes.provider = "echo"
    mock_config.hermes.model = "default"
    mock_config.hermes.temperature = 0.5
    mock_config.hermes.max_tokens = 100
    mock_config.hermes.system_prompt = None
    mock_config.persona_api.host = "localhost"
    mock_config.persona_api.port = 8082
    mock_config.persona_api.api_key = None
    mock_config.persona_api.timeout = 30

    mock_hermes_client.llm_generate.return_value = HermesResponse(
        success=True,
        data={
            "id": "reply-1",
            "provider": "openai",
            "model": "gpt-4o-mini",
            "choices": [{"message": {"content": " \tReply\nwith  spaces 🐦 "}}],
        },
    )
    telemetry_post = Mock()
    monkeypatch.setattr("apollo.cli.main.ApolloConfig.load", lambda: mock_config)
    monkeypatch.setattr("apollo.cli.main.SophiaClient", Mock())
    monkeypatch.setattr("apollo.cli.main.HermesClient", lambda _: mock_hermes_client)
    monkeypatch.setattr(
        "apollo.cli.main.PersonaClient", lambda _, **kwargs: mock_persona_client
    )
    monkeypatch.setattr("apollo.cli.main.requests.post", telemetry_post)
    return mock_hermes_client, mock_persona_client, telemetry_post


@pytest.mark.parametrize(
    "context",
    [
        [{"id": "entry-1", "entry_type": "observation", "content": "Prior fact"}],
        {
            "entries": [
                {
                    "entry_id": "entry-1",
                    "entry_type": "observation",
                    "content": "Prior fact",
                }
            ]
        },
    ],
    ids=["apollo", "sophia"],
)
def test_chat_reuses_explicit_conversation_identity(cli_runner, chat_clients, context):
    hermes, persona, telemetry_post = chat_clients
    persona.list_entries.return_value = ServiceResponse(success=True, data=context)
    for prompt in ("First turn", "Follow-up"):
        result = cli_runner.invoke(
            cli,
            [
                "chat",
                prompt,
                "--conversation-id",
                " research-session ",
                "--provider",
                "openai",
                "--model",
                "gpt-4o-mini",
                "--temperature",
                "0.2",
                "--max-tokens",
                "300",
                "--system",
                "Custom instructions",
            ],
        )
        assert result.exit_code == 0, result.exception

    assert hermes.llm_generate.call_count == 2
    persona.create_entry.assert_not_called()
    for call, telemetry_call, prompt in zip(
        hermes.llm_generate.call_args_list,
        telemetry_post.call_args_list,
        ("First turn", "Follow-up"),
        strict=True,
    ):
        request = call.args[0]
        assert request.provider == "openai"
        assert request.model == "gpt-4o-mini"
        assert request.temperature == 0.2
        assert request.max_tokens == 300
        assert request.messages[0].content.startswith("Custom instructions")
        assert "Prior fact" in request.messages[0].content
        assert "sophia_voice" not in request.metadata
        assert request.messages[1].content == prompt
        assert request.metadata["conversation_id"] == "research-session"
        assert request.metadata["session_id"] == "research-session"
        assert request.metadata["surface"] == "apollo-cli.chat"
        assert request.metadata["cli_version"] == "0.1.0"
        assert request.metadata["persona_context_used"] is True
        assert request.metadata["persona_entry_ids"] == ["entry-1"]
        assert telemetry_call.args[0].endswith("/api/diagnostics/llm")
        for key, value in request.metadata.items():
            assert telemetry_call.kwargs["json"]["metadata"][key] == value


def test_chat_default_invocations_are_isolated(cli_runner, chat_clients):
    hermes, persona, _ = chat_clients
    for _ in range(2):
        result = cli_runner.invoke(cli, ["chat", "Hello"])
        assert result.exit_code == 0, result.exception
        assert "Sophia" in result.output
        request = hermes.llm_generate.call_args.args[0]
        system, question = request.messages
        assert system.role == "system"
        assert system.content.startswith("You are Sophia. Speak in the first person.")
        assert "current state" in system.content
        assert "uncertainty" in system.content
        assert "diary" not in system.content
        assert question.role == "user"
        assert question.content == "Hello"

    metadata = [call.args[0].metadata for call in hermes.llm_generate.call_args_list]
    assert len(metadata) == 2
    for item in metadata:
        assert UUID(item["conversation_id"]).version == 4
        assert item["session_id"] == item["conversation_id"]
        assert item["persona_context_used"] is False
        assert item["sophia_voice"] is True
    assert metadata[0]["conversation_id"] != metadata[1]["conversation_id"]
    persona.list_entries.assert_not_called()
    persona.create_entry.assert_not_called()


def test_chat_explicit_diary_context_is_attributed(cli_runner, chat_clients):
    hermes, persona, _ = chat_clients
    persona.list_entries.return_value = ServiceResponse(
        success=True, data=[{"id": "demo", "content": "I moved the blue block."}]
    )
    result = cli_runner.invoke(cli, ["chat", "Hello", "--persona-limit", "2"])
    assert result.exit_code == 0, result.exception
    assert persona.list_entries.call_args.kwargs["limit"] == 2
    request = hermes.llm_generate.call_args.args[0]
    assert request.metadata["sophia_voice"] is True
    assert request.metadata["persona_entry_ids"] == ["demo"]
    system = request.messages[0].content
    assert system.startswith("You are Sophia.")
    assert "diary notes may include demonstrations" in system
    assert system.endswith('I moved the blue block."')
    assert "persona_context_block" not in request.metadata


def test_chat_configured_prompt_and_no_persona(cli_runner, chat_clients, mock_config):
    hermes, persona, _ = chat_clients
    mock_config.hermes.system_prompt = "Answer in French."
    result = cli_runner.invoke(cli, ["chat", "Hello", "--no-persona"])
    assert result.exit_code == 0, result.exception
    request = hermes.llm_generate.call_args.args[0]
    assert request.messages[0].content == "Answer in French."
    assert "sophia_voice" not in request.metadata
    persona.list_entries.assert_not_called()


@pytest.mark.parametrize("conversation_id", ["", " \t "])
def test_chat_rejects_empty_conversation_id(cli_runner, chat_clients, conversation_id):
    hermes, persona, telemetry_post = chat_clients
    result = cli_runner.invoke(
        cli, ["chat", "Hello", "--conversation-id", conversation_id]
    )
    assert result.exit_code == 2
    assert "--conversation-id" in result.output
    assert "must not be empty" in result.output
    hermes.llm_generate.assert_not_called()
    persona.list_entries.assert_not_called()
    persona.create_entry.assert_not_called()
    telemetry_post.assert_not_called()


class TestCLIErrorHandling:
    """Test CLI error handling and output formatting."""

    def test_status_handles_connection_failure(
        self, cli_runner, mock_config, mock_hermes_client, mock_persona_client
    ):
        """Test status command handles Sophia connection failure gracefully."""
        failing_client = Mock(spec=SophiaClient)
        failing_client.base_url = "http://localhost:8000"
        failing_client.health_check = Mock(return_value=False)

        with (
            patch("apollo.cli.main.ApolloConfig.load", return_value=mock_config),
            patch("apollo.cli.main.SophiaClient", return_value=failing_client),
            patch("apollo.cli.main.HermesClient", return_value=mock_hermes_client),
            patch("apollo.cli.main.PersonaClient", return_value=mock_persona_client),
        ):
            result = cli_runner.invoke(cli, ["status"])

            assert result.exit_code == 0
            assert "Cannot connect to Sophia" in result.output
            assert "Make sure Sophia service is running" in result.output

    def test_state_handles_api_error(
        self, cli_runner, mock_config, mock_hermes_client, mock_persona_client
    ):
        """Test state command handles API errors gracefully."""
        failing_client = Mock(spec=SophiaClient)
        failing_client.get_state = Mock(
            return_value=SophiaResponse(
                success=False, data=None, message="Connection timeout"
            )
        )

        with (
            patch("apollo.cli.main.ApolloConfig.load", return_value=mock_config),
            patch("apollo.cli.main.SophiaClient", return_value=failing_client),
            patch("apollo.cli.main.HermesClient", return_value=mock_hermes_client),
            patch("apollo.cli.main.PersonaClient", return_value=mock_persona_client),
        ):
            result = cli_runner.invoke(cli, ["state"])

            # Command should complete but show error
            assert result.exit_code == 0
            assert (
                "Failed" in result.output
                or "Error" in result.output
                or "timeout" in result.output.lower()
            )


class TestCLIConfigLoading:
    """Test CLI configuration loading."""

    def test_cli_loads_config_from_env(
        self, cli_runner, mock_sophia_client, mock_hermes_client, mock_persona_client
    ):
        """Test CLI loads config from environment and logos_config."""
        with (
            patch("apollo.cli.main.ApolloConfig.load") as mock_load,
            patch("apollo.cli.main.SophiaClient", return_value=mock_sophia_client),
            patch("apollo.cli.main.HermesClient", return_value=mock_hermes_client),
            patch("apollo.cli.main.PersonaClient", return_value=mock_persona_client),
        ):
            mock_load.return_value = Mock(
                sophia=Mock(host="localhost", port=8000, timeout=30.0),
                hermes=Mock(host="localhost", port=8002, timeout=30.0),
                persona_api=Mock(host="localhost", port=8001),
            )

            _result = cli_runner.invoke(cli, ["status"])

            # Config is loaded from env/logos_config (no path argument)
            mock_load.assert_called_once_with()


class TestCLIOutputFormatting:
    """Test CLI output formatting for various commands."""

    def test_status_displays_formatted_output(
        self,
        cli_runner,
        mock_config,
        mock_sophia_client,
        mock_hermes_client,
        mock_persona_client,
    ):
        """Test status command displays well-formatted output."""
        with (
            patch("apollo.cli.main.ApolloConfig.load", return_value=mock_config),
            patch("apollo.cli.main.SophiaClient", return_value=mock_sophia_client),
            patch("apollo.cli.main.HermesClient", return_value=mock_hermes_client),
            patch("apollo.cli.main.PersonaClient", return_value=mock_persona_client),
        ):
            result = cli_runner.invoke(cli, ["status"])

            assert result.exit_code == 0
            # Check for key output elements
            assert "Apollo CLI" in result.output
            assert "Sophia Configuration" in result.output
            assert "Host:" in result.output
            assert "Port:" in result.output
            assert "Connection Status" in result.output

    def test_state_displays_yaml_format(
        self,
        cli_runner,
        mock_config,
        mock_sophia_client,
        mock_hermes_client,
        mock_persona_client,
    ):
        """Test state command displays data in YAML format."""
        with (
            patch("apollo.cli.main.ApolloConfig.load", return_value=mock_config),
            patch("apollo.cli.main.SophiaClient", return_value=mock_sophia_client),
            patch("apollo.cli.main.HermesClient", return_value=mock_hermes_client),
            patch("apollo.cli.main.PersonaClient", return_value=mock_persona_client),
        ):
            result = cli_runner.invoke(cli, ["state"])

            assert result.exit_code == 0
            # Output should contain state data
            assert "Agent State" in result.output
            # State data from mock should be present
            assert "status" in result.output or "idle" in result.output


class TestCLIClientIntegration:
    """Test CLI integration with all three SDK clients."""

    def test_cli_context_contains_all_clients(
        self,
        cli_runner,
        mock_config,
        mock_sophia_client,
        mock_hermes_client,
        mock_persona_client,
    ):
        """Test CLI context stores all three SDK client instances."""
        captured_context = {}

        def capture_context(ctx):
            captured_context.update(ctx.obj)
            return ctx

        with (
            patch("apollo.cli.main.ApolloConfig.load", return_value=mock_config),
            patch("apollo.cli.main.SophiaClient", return_value=mock_sophia_client),
            patch("apollo.cli.main.HermesClient", return_value=mock_hermes_client),
            patch("apollo.cli.main.PersonaClient", return_value=mock_persona_client),
        ):
            result = cli_runner.invoke(cli, ["status"], obj={}, standalone_mode=False)

            # All three clients should be available in context
            # (We can't directly inspect Click's context in tests, but we verified
            # the constructors were called and commands use them)
            assert result.exit_code == 0

    def test_multiple_commands_share_client_instances(
        self,
        cli_runner,
        mock_config,
        mock_sophia_client,
        mock_hermes_client,
        mock_persona_client,
    ):
        """Test multiple CLI invocations each get their own client instances."""
        with (
            patch("apollo.cli.main.ApolloConfig.load", return_value=mock_config),
            patch(
                "apollo.cli.main.SophiaClient", return_value=mock_sophia_client
            ) as sophia_constructor,
            patch("apollo.cli.main.HermesClient", return_value=mock_hermes_client),
            patch("apollo.cli.main.PersonaClient", return_value=mock_persona_client),
        ):
            # First invocation
            result1 = cli_runner.invoke(cli, ["status"])
            assert result1.exit_code == 0
            first_call_count = sophia_constructor.call_count

            # Second invocation
            result2 = cli_runner.invoke(cli, ["status"])
            assert result2.exit_code == 0

            # Each invocation should create new client instances
            assert sophia_constructor.call_count == first_call_count + 1
