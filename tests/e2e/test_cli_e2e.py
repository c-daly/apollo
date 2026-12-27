"""
CLI End-to-End Tests for Apollo

Test Apollo CLI commands against real services.
Uses Click's CliRunner for CLI testing.

Based on logos/tests/e2e patterns.
"""

import os
from urllib.parse import urlsplit

import pytest
from click.testing import CliRunner

from apollo.cli.main import cli
from apollo.client.hermes_client import HermesClient
from apollo.config.settings import ApolloConfig
from apollo.sdk import _normalize_base_url
from tests.e2e.conversation_context import (
    read_context,
    verified_redis,
    verify_graph_marker,
    wait_for_context,
)


pytestmark = pytest.mark.e2e


@pytest.fixture
def cli_runner():
    """Click CLI test runner."""
    return CliRunner()


class TestCLIStatus:
    """Test the 'status' CLI command."""

    @pytest.mark.requires_sophia
    def test_status_command_succeeds(self, cli_runner):
        """Status command should complete successfully."""
        result = cli_runner.invoke(cli, ["status"])
        assert result.exit_code == 0, f"status failed: {result.output}"
        assert "Apollo CLI" in result.output

    @pytest.mark.requires_sophia
    def test_status_shows_sophia_connection(self, cli_runner):
        """Status should show Sophia connection status."""
        result = cli_runner.invoke(cli, ["status"])
        assert result.exit_code == 0
        # Should show connection status (either connected or not)
        assert "Sophia" in result.output or "sophia" in result.output.lower()


class TestCLIState:
    """Test the 'state' CLI command."""

    @pytest.mark.requires_sophia
    def test_state_command_succeeds(self, cli_runner):
        """State command should complete successfully."""
        result = cli_runner.invoke(cli, ["state"])
        assert result.exit_code == 0, f"state failed: {result.output}"

    @pytest.mark.requires_sophia
    def test_state_returns_data(self, cli_runner):
        """State should display agent state from Sophia."""
        result = cli_runner.invoke(cli, ["state"])
        assert result.exit_code == 0
        # Should show some state data (exact format depends on mock)
        assert "State" in result.output or "state" in result.output.lower()


class TestCLISend:
    """Test the 'send' CLI command."""

    @pytest.mark.requires_sophia
    def test_send_command_with_argument(self, cli_runner):
        """Send command should accept command argument."""
        result = cli_runner.invoke(cli, ["send", "pick up the red block"])
        assert result.exit_code == 0, f"send failed: {result.output}"

    @pytest.mark.requires_sophia
    def test_send_returns_response(self, cli_runner):
        """Send should display response from Sophia."""
        result = cli_runner.invoke(cli, ["send", "move to position"])
        assert result.exit_code == 0
        # Should show some response (plan, acknowledgment, etc.)
        assert len(result.output) > 0


class TestCLIGoal:
    """Test the 'goal' CLI command."""

    @pytest.mark.requires_sophia
    def test_goal_command_with_description(self, cli_runner):
        """Goal command should accept description."""
        result = cli_runner.invoke(cli, ["goal", "put red block in bin"])
        assert result.exit_code == 0, f"goal failed: {result.output}"

    @pytest.mark.requires_sophia
    def test_goal_with_priority(self, cli_runner):
        """Goal command should accept priority option."""
        result = cli_runner.invoke(cli, ["goal", "urgent task", "--priority", "high"])
        assert result.exit_code == 0, f"goal with priority failed: {result.output}"


class TestCLIPlan:
    """Test the 'plan' CLI command."""

    @pytest.mark.requires_sophia
    def test_plan_command_with_goal(self, cli_runner):
        """Plan command should accept goal argument."""
        result = cli_runner.invoke(cli, ["plan", "organize workspace"])
        assert result.exit_code == 0, f"plan failed: {result.output}"

    @pytest.mark.requires_sophia
    def test_plan_returns_steps(self, cli_runner):
        """Plan should return plan steps."""
        result = cli_runner.invoke(cli, ["plan", "pick and place"])
        assert result.exit_code == 0
        # Should show some plan output
        assert len(result.output) > 0


class TestCLIPlans:
    """Test the 'plans' CLI command."""

    @pytest.mark.requires_sophia
    def test_plans_command_succeeds(self, cli_runner):
        """Plans command should list recent plans."""
        result = cli_runner.invoke(cli, ["plans"])
        assert result.exit_code == 0, f"plans failed: {result.output}"

    @pytest.mark.requires_sophia
    def test_plans_with_recent_limit(self, cli_runner):
        """Plans command should accept --recent option."""
        result = cli_runner.invoke(cli, ["plans", "--recent", "5"])
        assert result.exit_code == 0, f"plans --recent failed: {result.output}"


class TestCLIDiary:
    """Test the 'diary' CLI command for persona entries."""

    @pytest.mark.requires_sophia
    def test_diary_create_entry(self, cli_runner, unique_id: str):
        """Diary command should create persona entry."""
        result = cli_runner.invoke(
            cli,
            [
                "diary",
                f"E2E test entry {unique_id}",
                "--type",
                "observation",
                "--sentiment",
                "neutral",
            ],
        )
        # May fail if persona API not available, but shouldn't crash
        assert result.exit_code in [0, 1], f"diary crashed: {result.output}"

    @pytest.mark.requires_sophia
    def test_diary_with_emotion_tags(self, cli_runner, unique_id: str):
        """Diary should accept emotion tags."""
        result = cli_runner.invoke(
            cli,
            [
                "diary",
                f"Feeling productive {unique_id}",
                "--type",
                "reflection",
                "--sentiment",
                "positive",
                "--emotion",
                "focused",
                "--emotion",
                "curious",
            ],
        )
        assert result.exit_code in [
            0,
            1,
        ], f"diary with emotions crashed: {result.output}"


class TestCLIEmbed:
    """Test the 'embed' CLI command for text embeddings."""

    @pytest.mark.requires_milvus
    def test_embed_command(self, cli_runner, http_client, record_property):
        """Embed command should generate embeddings."""
        prompt = "test text for embedding"
        result = cli_runner.invoke(cli, ["embed", prompt])
        assert result.exit_code == 0, f"embed failed: {result.output}"
        provider = os.getenv("EMBEDDING_PROVIDER") or (
            "openai"
            if os.getenv("HERMES_LLM_API_KEY") or os.getenv("OPENAI_API_KEY")
            else "sentence-transformers"
        )
        if (
            os.getenv("LOGOS_E2E_ML") != "1"
            and provider.strip().lower() == "sentence-transformers"
        ):
            hermes = ApolloConfig.load().hermes
            base_url = _normalize_base_url(hermes.host, hermes.port)
            health = http_client.get(f"{base_url}/health")
            health.raise_for_status()
            status = health.json()
            assert status["service"] == "hermes"
            if status["capabilities"]["embeddings"] == "unavailable":
                # The deliberately lightweight launcher excludes the local model.
                # Hermes reports a generic HTTP 500 for this unavailable model.
                # Check the error at its actual endpoint and through the CLI.
                headers = (
                    {"Authorization": f"Bearer {hermes.api_key}"}
                    if hermes.api_key
                    else {}
                )
                unavailable = http_client.post(
                    f"{base_url}/embed_text",
                    json={"text": prompt, "model": "default"},
                    headers=headers,
                )
                assert unavailable.status_code == 500, unavailable.text
                assert unavailable.json() == {"detail": "Internal server error"}
                expected = f"Error: Hermes API error while generating embeddings: {unavailable.text}"
                assert " ".join(expected.split()) in " ".join(
                    result.output.split()
                ), result.output
                assert "Embedding generated successfully" not in result.output
                record_property("embedding_capability", "unavailable in base profile")
                return
        assert "Embedding generated successfully" in result.output, result.output


@pytest.mark.skipif(
    os.getenv("LOGOS_E2E_CLISTE") != "1",
    reason="Requires the correlated conversation stack (LOGOS_E2E_CLISTE=1)",
)
@pytest.mark.requires_sophia
def test_chat_continuity_and_isolated_default_conversations(
    cli_runner, unique_id, http_client, record_property, monkeypatch
):
    """Observe actual echo-provider context through ordinary CLI invocations."""
    apollo_url = os.environ["APOLLO_API_URL"].rstrip("/")
    hermes_url = os.environ["HERMES_URL"].rstrip("/")
    warm_required = os.getenv("LOGOS_E2E_ML") == "1"

    def address(url):
        parsed = urlsplit(url)
        host = (
            "loopback"
            if parsed.hostname in {"localhost", "127.0.0.1", "::1"}
            else parsed.hostname
        )
        return parsed.scheme, host, parsed.port, parsed.path.rstrip("/")

    config = ApolloConfig.load()
    assert address(
        _normalize_base_url(config.hermes.host, config.hermes.port)
    ) == address(hermes_url)
    assert address(
        _normalize_base_url(
            config.persona_api.host, config.persona_api.port
        ).removesuffix("/api")
    ) == address(apollo_url)
    system = "Connected CLI chat verification."
    explicit_id = f"cli-{unique_id}"
    model = os.getenv("LOGOS_E2E_CHAT_MODEL")

    # Record both sides of the live SDK call. Sophia owns diary writes.
    generations = []
    generate = HermesClient.llm_generate

    def observe_generation(client, request, *args, **kwargs):
        response = generate(client, request, *args, **kwargs)
        generations.append((request, response))
        return response

    monkeypatch.setattr(HermesClient, "llm_generate", observe_generation)

    def invoke(prompt, conversation_id=None):
        args = [
            "chat",
            prompt,
            "--provider",
            "echo",
            "--no-persona",
            "--system",
            system,
        ]
        if model:
            args += ["--model", model]
        if conversation_id:
            args += ["--conversation-id", conversation_id]
        result = cli_runner.invoke(cli, args)
        assert result.exit_code == 0, result.output
        assert "Hermes Response" in result.output, result.output
        assert len(generations) == 1
        request, response = generations.pop()
        assert request.messages[-1].content == prompt
        assert response.success, response.error
        assert response.data["provider"] == "echo"
        if model:
            assert response.data["model"] == model
        metadata = request.metadata
        assert metadata["conversation_id"] == metadata["session_id"]
        assert metadata["surface"] == "apollo-cli.chat"
        assert metadata["persona_context_used"] is False
        return {
            "metadata": metadata,
            "content": response.data["choices"][0]["message"]["content"],
        }

    def cold_reply(prompt):
        return f"[echo] system: {system}\nuser: {prompt}"

    with verified_redis() as store:
        verify_graph_marker()
        assert read_context(store, explicit_id) == {
            "generation": None,
            "items": [],
            "complete": False,
        }
        first_prompt = f"Maya left a red  notebook in Bristol. Reference {unique_id}."
        first = invoke(first_prompt, explicit_id)
        assert first["metadata"]["conversation_id"] == explicit_id
        assert first["content"] == cold_reply(first_prompt)
        previous = wait_for_context(store, explicit_id, require_items=warm_required)
        record_property("prior_context_generation", previous["generation"])
        record_property("prior_context_items", len(previous["items"]))

        followup_prompt = f"What was mentioned about Maya? Reference {unique_id}."
        followup = invoke(followup_prompt, explicit_id)
        assert followup["metadata"]["conversation_id"] == explicit_id
        prefix = f"[echo] system: {system}\n"
        suffix = f"\nuser: {followup_prompt}"
        reply = followup["content"]
        if previous["items"]:
            assert reply.startswith(prefix) and reply.endswith(suffix)
            injected = reply[len(prefix) : -len(suffix)]
            assert injected.startswith(
                (
                    "system: Relevant knowledge from memory:",
                    "system: Recalled prior experiences",
                )
            )
            assert any(
                item.get("name") and item["name"] in injected
                for item in previous["items"]
            ), previous
            record_property("observed_context", "nonempty")
        else:
            # The base launcher may complete extraction with no graph context.
            # A completed empty generation must not inject unrelated history.
            assert reply == cold_reply(followup_prompt)
            record_property(
                "observed_context", "empty (warm-only assertion not applicable)"
            )
        newer = wait_for_context(
            store,
            explicit_id,
            previous_generation=previous["generation"],
            require_items=False,
        )
        assert newer["generation"] > previous["generation"]

        independent_ids = set()
        for index in range(2):
            prompt = f"A new conversation about London. Reference {unique_id}-{index}."
            independent = invoke(prompt)
            session = independent["metadata"]["conversation_id"]
            assert session != explicit_id and session not in independent_ids
            independent_ids.add(session)
            assert independent["content"] == cold_reply(prompt)
            wait_for_context(store, session, require_items=False)

    logs = http_client.get(f"{apollo_url}/api/diagnostics/logs", params={"limit": 200})
    logs.raise_for_status()
    messages = [entry["message"] for entry in logs.json()]
    assert sum(f"session={explicit_id} " in message for message in messages) >= 2
    assert all(
        any(f"session={session} " in message for message in messages)
        for session in independent_ids
    )


class TestCLIHelp:
    """Test CLI help output."""

    def test_main_help(self, cli_runner):
        """Main CLI should show help."""
        result = cli_runner.invoke(cli, ["--help"])
        assert result.exit_code == 0
        assert "Apollo CLI" in result.output

    def test_status_help(self, cli_runner):
        """Status command should show help."""
        result = cli_runner.invoke(cli, ["status", "--help"])
        assert result.exit_code == 0

    def test_chat_help(self, cli_runner):
        """Chat command should show help."""
        result = cli_runner.invoke(cli, ["chat", "--help"])
        assert result.exit_code == 0
        assert "message" in result.output.lower() or "chat" in result.output.lower()
        assert "--conversation-id" in result.output
