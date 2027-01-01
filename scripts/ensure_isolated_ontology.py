"""Initialize Foundry's type hierarchy before an isolated Sophia starts."""

from __future__ import annotations

import os
from typing import TYPE_CHECKING

from logos_config import Neo4jConfig
from logos_hcg import TYPE_PARENTS, HCGClient, HCGSeeder

if TYPE_CHECKING:
    from neo4j import Session, Transaction


def hierarchy_present(session: Session | Transaction) -> bool:
    """Check the structural links, including realms with no content yet."""
    rows = session.run(
        """
        MATCH (child:Node {type: 'type_definition'})<-[:FROM]-
              (edge:Node {relation: 'IS_A'})-[:TO]->
              (parent:Node {type: 'type_definition'})
        WHERE child.name IN $names
          AND edge.source = child.uuid AND edge.target = parent.uuid
        RETURN child.name, parent.name
        """,
        names=list(TYPE_PARENTS),
    )
    return TYPE_PARENTS.items() <= {tuple(row) for row in rows}


def main() -> None:
    """Use only the explicit isolated store. Never load demo data or clear it."""
    config = Neo4jConfig(password=os.environ["NEO4J_PASSWORD"])
    with HCGClient(os.environ["NEO4J_URI"], config.user, config.password) as client:
        # Re-seeding merges existing nodes but also rewrites their timestamps.
        with client.driver.session(database=client.database) as session:
            if hierarchy_present(session):
                return
            HCGSeeder(client).seed_type_definitions()
            if not hierarchy_present(session):
                raise RuntimeError(
                    "Incomplete isolated graph ontology after initialization"
                )


if __name__ == "__main__":
    main()
