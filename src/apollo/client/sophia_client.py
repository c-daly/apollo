"""Client for interacting with Sophia cognitive core via the shared SDK."""

from __future__ import annotations

from typing import Any, Dict, Optional

from logos_sophia_sdk.models.plan_request import PlanRequest
from logos_sophia_sdk.models.plan_request_goal import PlanRequestGoal
from logos_sophia_sdk.models.simulation_request import SimulationRequest

from apollo.config.settings import SophiaConfig
from apollo.sdk import (
    ServiceResponse,
    SophiaSDK,
    build_sophia_sdk,
    execute_sophia_call,
    trace_headers,
)


class SophiaResponse(ServiceResponse):
    """Response wrapper so the CLI can render consistent output."""


class SophiaClient:
    """SDK-backed client for Sophia cognitive core APIs."""

    def __init__(self, config: SophiaConfig, sdk: Optional[SophiaSDK] = None) -> None:
        """Initialize Sophia client.

        Args:
            config: Sophia configuration
            sdk:   Optional pre-configured Sophia SDK (useful for tests)
        """
        self.config = config
        self._sdk = sdk or build_sophia_sdk(config)
        self.base_url = self._sdk.base_url
        self.timeout = self._sdk.timeout

    # ---------------------------------------------------------------------
    # Public API
    # ---------------------------------------------------------------------
    def send_command(self, command: str) -> SophiaResponse:
        """Send a natural-language command (mapped to /plan)."""
        if not command:
            return SophiaResponse(success=False, error="Command cannot be empty")

        goal = PlanRequestGoal(description=command, target_state="")
        request = PlanRequest(goal=goal, metadata={"source": "apollo-cli"})
        return self._submit_plan(request, context="sending command")

    def get_state(
        self,
        limit: int | None = None,
        cursor: str | None = None,
        model_type: str | None = None,
    ) -> SophiaResponse:
        """Read the current snapshot, or persisted history for legacy filter calls."""
        if cursor:
            return SophiaResponse(
                success=False,
                error="Sophia has no opaque CWM cursor. Use get_state_history(after_timestamp=...) with an ISO timestamp.",
            )
        if limit is not None or model_type is not None or cursor is not None:
            return self.get_state_history(
                limit=10 if limit is None else limit, model_type=model_type
            )
        success, data, error = execute_sophia_call(
            self._sdk,
            "retrieving state",
            lambda: self._sdk.world_model.get_state(
                _request_timeout=self.timeout,
                _headers=trace_headers(),
            ),
        )
        return SophiaResponse(success=success, data=data, error=error)

    def get_plans(self, limit: int = 10) -> SophiaResponse:
        """Fetch persisted CWM history for the CLI plans view."""
        return self.get_state_history(limit=limit)

    def get_state_history(
        self,
        limit: int = 10,
        *,
        model_type: str | None = None,
        after_timestamp: str | None = None,
    ) -> SophiaResponse:
        """Read persisted CWM records through Sophia's /cwm endpoint."""
        success, data, error = execute_sophia_call(
            self._sdk,
            "retrieving CWM history",
            lambda: self._sdk.world_model.list_persisted_cwm_states(
                limit=limit,
                types=model_type.lower() if model_type is not None else None,
                after_timestamp=after_timestamp,
                _request_timeout=self.timeout,
                _headers=trace_headers(),
            ),
        )
        return SophiaResponse(success=success, data=data, error=error)

    def create_goal(
        self, goal: str, metadata: Optional[Dict[str, Any]] = None
    ) -> SophiaResponse:
        """Create a goal by submitting a plan request."""
        if not goal:
            return SophiaResponse(
                success=False, error="Goal description cannot be empty"
            )

        metadata_copy = dict(metadata) if metadata else {}
        priority = metadata_copy.pop("priority", None)

        goal_obj = PlanRequestGoal(description=goal, target_state="")
        request = PlanRequest(
            goal=goal_obj,
            metadata=metadata_copy or None,
            priority=str(priority) if priority is not None else None,
        )
        return self._submit_plan(request, context="creating goal")

    def invoke_planner(self, goal_id: str) -> SophiaResponse:
        """Invoke the planner (mapped to /plan)."""
        if not goal_id:
            return SophiaResponse(
                success=False, error="Goal identifier cannot be empty"
            )

        goal = PlanRequestGoal(description=goal_id, target_state=goal_id)
        request = PlanRequest(goal=goal)
        return self._submit_plan(request, context="invoking planner")

    def execute_step(self, plan_id: str, step_index: int = 0) -> SophiaResponse:
        """Execution is not part of the current SDK surface."""
        return SophiaResponse(
            success=False,
            error=(
                "Plan execution is handled by Talos; no executor endpoint is "
                "exposed on this SDK surface."
            ),
        )

    def simulate_plan(
        self,
        plan_id: str,
        context: Optional[Dict[str, Any]] = None,
        horizon_steps: Optional[int] = None,
    ) -> SophiaResponse:
        """Simulate a plan using the shared SDK."""
        if not plan_id:
            return SophiaResponse(
                success=False, error="Plan identifier is required for simulation"
            )

        simulation_context: Dict[str, Any] = {"plan_id": plan_id}
        if context:
            simulation_context.update(context)

        request_kwargs: Dict[str, Any] = {}
        if horizon_steps is not None:
            request_kwargs["horizon_steps"] = horizon_steps

        request = SimulationRequest(
            capability_id=plan_id,
            context=simulation_context,
            **request_kwargs,
        )

        success, data, error = execute_sophia_call(
            self._sdk,
            "running simulation",
            lambda: self._sdk.planning.run_simulation(
                request,
                _request_timeout=self.timeout,
                _headers=trace_headers(),
            ),
        )
        return SophiaResponse(success=success, data=data, error=error)

    def health_check(self) -> bool:
        """Check if Sophia is accessible."""
        success, _, _ = execute_sophia_call(
            self._sdk,
            "performing health check",
            lambda: self._sdk.system.health_check(
                _request_timeout=min(5, self.timeout),
                _headers=trace_headers(),
            ),
        )
        return success

    # ---------------------------------------------------------------------
    # Internal helpers
    # ---------------------------------------------------------------------
    def _submit_plan(self, request: PlanRequest, context: str) -> SophiaResponse:
        success, data, error = execute_sophia_call(
            self._sdk,
            context,
            lambda: self._sdk.planning.create_plan(
                request,
                _request_timeout=self.timeout,
                _headers=trace_headers(),
            ),
        )
        return SophiaResponse(success=success, data=data, error=error)
