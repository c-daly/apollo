"""Exercise the launcher's Cypher against a marked disposable Foundry graph."""

import os
from pathlib import Path
import runpy

import pytest


@pytest.mark.integration
def test_detects_a_missing_seeded_parent_link() -> None:
    marker = os.getenv("APOLLO_ONTOLOGY_TEST_MARKER")
    if not marker:
        pytest.skip("requires a marked disposable ontology database")

    from logos_hcg import HCGClient, HCGSeeder

    script = Path(__file__).resolve().parents[2] / "scripts/ensure_isolated_ontology.py"
    hierarchy_present = runpy.run_path(str(script))["hierarchy_present"]
    with (
        HCGClient(
            os.environ["APOLLO_ONTOLOGY_TEST_URI"],
            os.environ["APOLLO_ONTOLOGY_TEST_USER"],
            os.environ["APOLLO_ONTOLOGY_TEST_PASSWORD"],
        ) as client,
        client.driver.session(database=client.database) as session,
    ):
        row = session.run(
            "MATCH (m:ApolloOntologyTestMarker {id: $id}) RETURN count(m) AS count",
            id=marker,
        ).single(strict=True)
        assert row["count"] == 1, "disposable ontology marker absent"
        seeder = HCGSeeder(client)
        seeder.seed_type_definitions()
        assert hierarchy_present(session)
        with session.begin_transaction() as tx:
            removed = tx.run(
                "MATCH (edge:Node {relation:'IS_A', source:$child, target:$parent}) "
                "DETACH DELETE edge",
                child=seeder.type_uuids["entity"],
                parent=seeder.type_uuids["node"],
            ).consume()
            assert removed.counters.nodes_deleted == 1
            assert not hierarchy_present(tx)
            tx.rollback()
        assert hierarchy_present(session)
