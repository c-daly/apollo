"""Presentation models for HCG data obtained through Sophia's HTTP interface."""

import json
import re
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from apollo.client.hcg_query_client import HCGQueryClient, HCGQueryError
from apollo.data.models import (
    Entity,
    State,
    Process,
    CausalEdge,
    PlanHistory,
    StateHistory,
    GraphSnapshot,
)

_EDGE_BATCH_LIMIT = 10_000


def validate_entity_id(entity_id: str) -> str:
    """Validate and sanitize entity ID to prevent injection attacks.

    Args:
        entity_id: The entity identifier to validate

    Returns:
        Sanitized entity ID

    Raises:
        ValueError: If entity_id is invalid
    """
    if not entity_id or not isinstance(entity_id, str):
        raise ValueError("Invalid entity ID: must be a non-empty string")

    # Strip whitespace
    entity_id = entity_id.strip()

    if not entity_id:
        raise ValueError("Invalid entity ID: cannot be empty or whitespace")

    # Length limit (256 chars is reasonable for IDs)
    if len(entity_id) > 256:
        raise ValueError("Invalid entity ID: exceeds maximum length of 256 characters")

    # Whitelist approach: only allow safe characters
    # Allow: alphanumeric, hyphens, underscores, dots, colons (for UUIDs and namespaced IDs)
    # This blocks quotes, slashes, backslashes, null bytes, and other injection vectors
    if not re.match(r"^[\w\-.:]+$", entity_id):
        raise ValueError("Invalid entity ID: contains invalid characters")

    return entity_id


def _json_value(value: Any, default: Any) -> Any:
    if isinstance(value, str):
        try:
            return json.loads(value)
        except json.JSONDecodeError:
            return default
    return value if value is not None else default


def _timestamp(node: dict, field: str) -> Any:
    props = node.get("properties", {})
    return (
        props.get(field)
        or node.get("created_at")
        or props.get("created")
        or datetime.now(timezone.utc)
    )


def _entity(node: dict) -> Entity:
    props = dict(node.get("properties", {}))
    if node.get("name"):
        props.setdefault("name", node["name"])
    return Entity(
        id=node["id"],
        type=node["type"],
        properties=props,
        labels=node.get("labels", []),
        created_at=node.get("created_at"),
        updated_at=props.get("updated_at"),
    )


def _edge(node: dict) -> CausalEdge:
    props = node.get("properties", {})
    return CausalEdge(
        id=node["id"],
        source_id=node["source_id"],
        target_id=node["target_id"],
        edge_type=node["edge_type"],
        properties=props,
        weight=props.get("weight", 1.0),
        created_at=_timestamp(node, "created_at"),
    )


class HCGClient(HCGQueryClient):
    """Expose typed HCG presentation models using Sophia's public API."""

    def get_entities(
        self, entity_type: Optional[str] = None, limit: int = 100, offset: int = 0
    ) -> List[Entity]:
        return [
            _entity(node)
            for node in self.list_nodes(
                "entities", type=entity_type, limit=limit, offset=offset
            )
        ]

    def get_entity_by_id(self, entity_id: str) -> Optional[Entity]:
        entity_id = validate_entity_id(entity_id)
        try:
            return _entity(self.entity(entity_id))
        except HCGQueryError as exc:
            if exc.status_code == 404:
                return None
            raise

    def get_states(self, limit: int = 100, offset: int = 0) -> List[State]:
        states = []
        for node in self.list_nodes("states", limit=limit, offset=offset):
            props = node["properties"]
            states.append(
                State(
                    id=node["id"],
                    description=props.get("description", node.get("name", "")),
                    variables=_json_value(props.get("variables"), {}),
                    timestamp=_timestamp(node, "timestamp"),
                    properties=props,
                )
            )
        return states

    def get_processes(
        self, status: Optional[str] = None, limit: int = 100, offset: int = 0
    ) -> List[Process]:
        processes = []
        for node in self.list_nodes(
            "processes", status=status, limit=limit, offset=offset
        ):
            props = node["properties"]
            processes.append(
                Process(
                    id=node["id"],
                    name=node.get("name", ""),
                    description=props.get("description"),
                    status=props.get("status", "pending"),
                    inputs=_json_value(props.get("inputs"), []),
                    outputs=_json_value(props.get("outputs"), []),
                    properties=props,
                    created_at=_timestamp(node, "created_at"),
                    completed_at=props.get("completed_at"),
                )
            )
        return processes

    def get_causal_edges(
        self,
        entity_id: Optional[str] = None,
        edge_type: Optional[str] = None,
        limit: int = 100,
    ) -> List[CausalEdge]:
        if entity_id is None:
            return [
                _edge(edge)
                for edge in self.list_nodes("edges", edge_type=edge_type, limit=limit)
            ]
        raw = self.list_nodes(
            "edges", source_id=entity_id, edge_type=edge_type, limit=limit
        )
        raw += self.list_nodes(
            "edges", target_id=entity_id, edge_type=edge_type, limit=limit
        )
        distinct = {edge["id"]: edge for edge in raw}
        return [_edge(edge) for edge in list(distinct.values())[:limit]]

    def get_plan_history(
        self, goal_id: Optional[str] = None, limit: int = 10
    ) -> List[PlanHistory]:
        plans = []
        for node in self.list_nodes("plans", goal_id=goal_id, limit=limit):
            props = node["properties"]
            plans.append(
                PlanHistory(
                    id=node["id"],
                    goal_id=props.get("goal_id", ""),
                    status=props.get("status", "pending"),
                    steps=_json_value(props.get("steps"), []),
                    created_at=_timestamp(node, "created_at"),
                    started_at=props.get("started_at"),
                    completed_at=props.get("completed_at"),
                    result=_json_value(props.get("result"), None),
                )
            )
        return plans

    def get_state_history(
        self, state_id: Optional[str] = None, limit: int = 50
    ) -> List[StateHistory]:
        history = []
        for node in self.list_nodes("history", state_id=state_id, limit=limit):
            props = node["properties"]
            history.append(
                StateHistory(
                    id=node["id"],
                    state_id=props.get("state_id", ""),
                    timestamp=_timestamp(node, "timestamp"),
                    changes=_json_value(props.get("changes"), {}),
                    previous_values=_json_value(props.get("previous_values"), None),
                    trigger=props.get("trigger"),
                )
            )
        return history

    def get_graph_snapshot(
        self, entity_types: Optional[List[str]] = None, limit: int = 200
    ) -> GraphSnapshot:
        # Sophia's snapshot supports one type per request. Build a combined
        # view for the existing Apollo multi-type filter from interface results.
        metadata: Dict[str, Any] = {"entity_types": entity_types or []}
        if entity_types and len(entity_types) > 1:
            selected: Dict[str, Entity] = {}
            type_edges: Dict[str, dict] = {}
            for entity_type in dict.fromkeys(entity_types):
                snapshot = self.snapshot(limit, entity_type)
                selected.update(
                    {node["id"]: _entity(node) for node in snapshot["entities"]}
                )
                type_edges.update({edge["id"]: edge for edge in snapshot["edges"]})
                if len(selected) >= limit:
                    break
            entities = list(selected.values())[:limit]
            ids = {node.id for node in entities}
            # One bounded edge request retrieves cross-type relationships.
            # A full batch may omit edges, so report that explicitly and retain
            # any additional relationships from the type snapshots we have.
            raw_edges = self.list_nodes("edges", limit=_EDGE_BATCH_LIMIT) if ids else []
            batch_full = len(raw_edges) >= _EDGE_BATCH_LIMIT
            edges_by_id = {edge["id"]: edge for edge in raw_edges}
            if batch_full:
                for edge_id, edge in type_edges.items():
                    edges_by_id.setdefault(edge_id, edge)
            matching = [
                edge
                for edge in edges_by_id.values()
                if edge["source_id"] in ids and edge["target_id"] in ids
            ]
            edges = [_edge(edge) for edge in matching[:_EDGE_BATCH_LIMIT]]
            metadata["edge_batch_limit_reached"] = batch_full
            timestamp = datetime.now(timezone.utc)
        else:
            result = self.snapshot(limit, entity_types[0] if entity_types else None)
            entities = [_entity(node) for node in result["entities"]]
            edges = [_edge(edge) for edge in result["edges"]]
            timestamp = datetime.fromisoformat(result["timestamp"])
        return GraphSnapshot(
            entities=entities,
            edges=edges,
            timestamp=timestamp,
            metadata={
                **metadata,
                "entity_count": len(entities),
                "edge_count": len(edges),
            },
        )
