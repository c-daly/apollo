"""Verify API/CLI lifetime and per-request trace-context propagation."""

from contextlib import asynccontextmanager
from importlib import import_module
from unittest.mock import MagicMock

import pytest
from fastapi import FastAPI
from logos_hermes_sdk.models.llm_request import LLMRequest
from opentelemetry.sdk.trace import TracerProvider

from apollo.client.hermes_client import HermesClient
from apollo.config.settings import HermesConfig


@pytest.mark.asyncio
@pytest.mark.parametrize("fail", [False, True])
async def test_api_lifespan_flushes_after_services(monkeypatch, fail):
    api = import_module("apollo.api.server")
    events = []

    @asynccontextmanager
    async def service_lifespan(app):
        events.append("start")
        if fail:
            raise RuntimeError("startup failure")
        yield
        events.append("stop")

    monkeypatch.setattr(api, "_service_lifespan", service_lifespan)
    monkeypatch.setattr(api, "_OTEL_AVAILABLE", True)
    monkeypatch.setattr(api, "load_env_file", lambda: {"OTEL_CONSOLE_EXPORT": "true"})
    monkeypatch.setattr(
        api, "setup_service_telemetry", lambda name, env: events.append((name, env))
    )
    monkeypatch.setattr(api, "flush_telemetry", lambda: events.append("flush"))

    async def run():
        async with api.lifespan(FastAPI()):
            events.append("run")

    initial = ("apollo-api", {"OTEL_CONSOLE_EXPORT": "true"})
    if fail:
        with pytest.raises(RuntimeError, match="startup failure"):
            await run()
        assert events == [initial, "start", "flush"]
    else:
        await run()
        assert events == [initial, "start", "run", "stop", "flush"]


def test_hermes_sdk_receives_current_trace_context():
    sdk = MagicMock()
    sdk.default.llm_generate.return_value = {"id": "response"}
    client = HermesClient(HermesConfig(), sdk=sdk)
    provider = TracerProvider(shutdown_on_exit=False)
    tracer = provider.get_tracer("qualification")
    request = LLMRequest(prompt="private material")
    with tracer.start_as_current_span("request") as span:
        assert client.llm_generate(request).success
        context = span.get_span_context()
    headers = sdk.default.llm_generate.call_args.kwargs["_headers"]
    assert headers["traceparent"].split("-")[1] == f"{context.trace_id:032x}"
    assert "private material" not in str(headers)
    assert client.llm_generate(request).success
    assert "traceparent" not in sdk.default.llm_generate.call_args.kwargs["_headers"]
    provider.shutdown()
