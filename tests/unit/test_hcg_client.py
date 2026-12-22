"""Exercise Apollo's HCG presentation through Sophia's HTTP interface."""

from datetime import datetime
from unittest.mock import Mock, patch

import pytest
import requests

from apollo.client.hcg_query_client import HCGQueryError
from apollo.config.settings import SophiaConfig
from apollo.data.hcg_client import HCGClient

STAMP = "2026-06-01T12:00:00+00:00"


@pytest.fixture
def client():
    return HCGClient(SophiaConfig(host="sophia.example", port=47000, api_key="token"))


def node(uuid, kind, **props):
    return {
        "id": uuid,
        "type": kind,
        "name": uuid,
        "properties": props,
        "created_at": STAMP,
        "labels": ["Node"],
    }


def edge(uuid, source, target):
    return {
        "id": uuid,
        "source_id": source,
        "target_id": target,
        "edge_type": "relates",
        "properties": {"created_at": STAMP, "weight": 0.4},
    }


def response(data):
    result = Mock()
    result.json.return_value = data
    result.raise_for_status.return_value = None
    return result


@patch("apollo.client.hcg_query_client.requests.get")
def test_entities_use_authenticated_interface(get, client):
    get.return_value = response([node("n1", "concept", description="example")])
    entities = client.get_entities("concept", limit=3, offset=2)
    assert entities[0].id == "n1"
    assert entities[0].properties["name"] == "n1"
    assert entities[0].created_at == datetime.fromisoformat(STAMP)
    assert get.call_args.args == ("http://sophia.example:47000/hcg/entities",)
    assert get.call_args.kwargs["params"] == {
        "type": "concept",
        "limit": 3,
        "offset": 2,
    }
    assert get.call_args.kwargs["headers"]["Authorization"] == "Bearer token"


@patch("apollo.client.hcg_query_client.requests.get")
def test_get_entity_not_found(get, client):
    result = response(None)
    result.status_code = 404
    result.text = "not found"
    result.raise_for_status.side_effect = requests.HTTPError("404")
    get.return_value = result
    assert client.get_entity_by_id("missing") is None


@patch("apollo.client.hcg_query_client.requests.get")
def test_health_recovers_without_recreating_client(get, client):
    get.side_effect = [
        requests.ConnectionError("offline"),
        response({"neo4j_connected": True}),
    ]
    assert not client.health_check()
    assert client.health_check()


@patch("apollo.client.hcg_query_client.requests.get")
def test_process_state_and_history_models(get, client):
    get.side_effect = [
        response([node("p1", "process", status="running", inputs='["s1"]')]),
        response([node("s1", "state", variables='{"level": 1}', timestamp=STAMP)]),
        response([node("plan1", "plan", goal_id="goal", status="pending", steps="[]")]),
        response(
            [
                node(
                    "h1",
                    "state_history",
                    state_id="s1",
                    timestamp=STAMP,
                    changes='{"level": 2}',
                )
            ]
        ),
    ]
    assert client.get_processes("running")[0].inputs == ["s1"]
    assert client.get_states()[0].variables == {"level": 1}
    assert client.get_plan_history("goal")[0].goal_id == "goal"
    assert client.get_state_history("s1")[0].changes == {"level": 2}


@patch("apollo.client.hcg_query_client.requests.get")
def test_incident_edges_include_both_directions_and_dedupe(get, client):
    outgoing = edge("e1", "n1", "n2")
    self_loop = edge("e2", "n1", "n1")
    incoming = edge("e3", "n3", "n1")
    get.side_effect = [response([outgoing, self_loop]), response([self_loop, incoming])]
    edges = client.get_causal_edges("n1")
    assert [entry.id for entry in edges] == ["e1", "e2", "e3"]
    assert get.call_args_list[0].kwargs["params"]["source_id"] == "n1"
    assert get.call_args_list[1].kwargs["params"]["target_id"] == "n1"


@patch("apollo.client.hcg_query_client.requests.get")
def test_graph_snapshot_preserves_data(get, client):
    get.return_value = response(
        {
            "entities": [node("n1", "concept"), node("n2", "concept")],
            "edges": [edge("e1", "n1", "n2")],
            "timestamp": STAMP,
        }
    )
    snapshot = client.get_graph_snapshot(["concept"], limit=10)
    assert [entry.id for entry in snapshot.entities] == ["n1", "n2"]
    assert snapshot.edges[0].weight == 0.4
    assert snapshot.timestamp == datetime.fromisoformat(STAMP)
    assert snapshot.metadata["entity_count"] == 2


@patch("apollo.client.hcg_query_client.requests.get")
def test_multi_type_snapshot_uses_one_edge_batch(get, client):
    get.side_effect = [
        response(
            {"entities": [node("n1", "concept")], "edges": [], "timestamp": STAMP}
        ),
        response({"entities": [node("n2", "entity")], "edges": [], "timestamp": STAMP}),
        response([edge("e1", "n1", "n2"), edge("outside", "n1", "other")]),
    ]
    snapshot = client.get_graph_snapshot(["concept", "entity"], limit=20)
    assert [item.id for item in snapshot.edges] == ["e1"]
    assert snapshot.metadata["edge_batch_limit_reached"] is False
    assert get.call_count == 3


@patch("apollo.client.hcg_query_client.requests.get")
def test_multi_type_snapshot_reports_saturation_without_per_node_queries(get, client):
    get.side_effect = [
        response(
            {
                "entities": [node(f"concept-{n}", "concept") for n in range(100)],
                "edges": [edge("within-type", "concept-0", "concept-1")],
                "timestamp": STAMP,
            }
        ),
        response(
            {
                "entities": [node(f"entity-{n}", "entity") for n in range(100)],
                "edges": [],
                "timestamp": STAMP,
            }
        ),
        response(
            [edge("cross-type", "concept-0", "entity-0")]
            + [edge(f"outside-{n}", "other", "elsewhere") for n in range(9999)]
        ),
    ]
    snapshot = client.get_graph_snapshot(["concept", "entity"], limit=200)
    assert {item.id for item in snapshot.edges} == {"within-type", "cross-type"}
    assert snapshot.metadata["entity_count"] == 200
    assert snapshot.metadata["edge_count"] == 2
    assert snapshot.metadata["edge_batch_limit_reached"] is True
    assert get.call_count == 3
    assert get.call_args.kwargs["params"] == {"limit": 10000}


@patch("apollo.client.hcg_query_client.requests.get")
def test_connection_failure_is_explicit(get, client):
    get.side_effect = requests.ConnectionError("offline")
    with pytest.raises(HCGQueryError) as caught:
        client.get_entities()
    assert caught.value.status_code == 503
