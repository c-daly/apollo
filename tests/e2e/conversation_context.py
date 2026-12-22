"""Read-only observation of the live conversation cache for Apollo E2E tests."""

import argparse
import json
import os
import re
import time
from typing import Any

import redis
from neo4j import GraphDatabase


GENERATION = re.compile(r"[0-9]{20}:[0-9a-f]{64}:01")


def verify_graph_marker() -> None:
    """Require the matching disposable graph marker before submitting turns."""
    marker = os.environ["LOGOS_E2E_STORE_MARKER"]
    with GraphDatabase.driver(
        os.environ["NEO4J_URI"],
        auth=(os.environ["NEO4J_USER"], os.environ["NEO4J_PASSWORD"]),
    ) as driver, driver.session() as session:
        row = session.run(
            "MATCH (n:LogosE2ETestMarker {id: $id}) RETURN count(n) AS count", id=marker
        ).single()
        if row is None or row["count"] != 1:
            raise RuntimeError("Neo4j test store marker does not match")


def verified_redis() -> redis.Redis:
    """Open only the explicitly configured, marker-verified test store."""
    url = os.environ.get("REDIS_URL")
    marker = os.environ.get("LOGOS_E2E_STORE_MARKER")
    if not url or not marker:
        raise RuntimeError(
            "Connected chat tests require REDIS_URL and LOGOS_E2E_STORE_MARKER"
        )
    store = redis.Redis.from_url(
        url, decode_responses=True, socket_connect_timeout=2, socket_timeout=2
    )
    if store.get("logos:e2e-test-marker") != marker:
        store.close()
        raise RuntimeError("Redis test store marker does not match")
    return store


def read_context(store: redis.Redis, conversation_id: str) -> dict[str, Any]:
    """Read context and both stage fragments from one atomic snapshot."""
    raw, generation, raw_stages = store.mget(
        [
            f"sophia:context:{conversation_id}",
            f"sophia:context-generation:{conversation_id}",
            f"sophia:context-stages:{conversation_id}",
        ]
    )
    assert (raw is None) == (
        generation is None
    ), "Context payload and generation must be published together"
    items = json.loads(raw) if raw is not None else []
    assert isinstance(items, list) and all(isinstance(item, dict) for item in items)
    stages = json.loads(raw_stages) if raw_stages is not None else {}
    complete = (
        raw is not None
        and isinstance(generation, str)
        and GENERATION.fullmatch(generation) is not None
        and isinstance(stages, dict)
        and stages.get("turn") == generation[:-2]
        and all(
            isinstance(stages.get(stage), dict)
            and isinstance(stages[stage].get("payload"), str)
            for stage in ("00", "01")
        )
    )
    return {"generation": generation, "items": items, "complete": complete}


def wait_for_context(
    store: redis.Redis,
    conversation_id: str,
    *,
    previous_generation: str | None = None,
    require_items: bool = True,
) -> dict[str, Any]:
    """Wait until Sophia has published both stages of a new turn."""
    timeout = float(os.environ.get("LOGOS_E2E_CONTEXT_TIMEOUT", "90"))
    deadline = time.monotonic() + timeout
    snapshot: dict[str, Any] = {}
    while time.monotonic() < deadline:
        snapshot = read_context(store, conversation_id)
        generation = snapshot["generation"]
        if snapshot["complete"] and (
            previous_generation is None or generation > previous_generation
        ):
            if require_items and not snapshot["items"]:
                raise AssertionError(
                    f"Completed context generation {generation} for {conversation_id} is empty"
                )
            return snapshot
        time.sleep(0.2)
    raise AssertionError(
        f"No qualifying context for {conversation_id} after {timeout}s: "
        f"{snapshot.get('generation')}, {len(snapshot.get('items', []))} items, "
        f"both stages complete={snapshot.get('complete', False)}"
    )


def main() -> None:
    """Expose the same read-only observer to the existing Playwright suite."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("verify", "wait"))
    parser.add_argument("conversation_id", nargs="?")
    parser.add_argument("--previous-generation")
    parser.add_argument("--allow-empty", action="store_true")
    args = parser.parse_args()
    with verified_redis() as store:
        if args.action == "verify":
            verify_graph_marker()
            print(json.dumps({"marker_verified": True}))
        else:
            if not args.conversation_id:
                parser.error("wait requires a conversation ID")
            print(
                json.dumps(
                    wait_for_context(
                        store,
                        args.conversation_id,
                        previous_generation=args.previous_generation,
                        require_items=not args.allow_empty,
                    )
                )
            )


if __name__ == "__main__":
    main()
