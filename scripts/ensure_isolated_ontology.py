"""Initialize Foundry's type hierarchy before an isolated Sophia starts."""

import os

from logos_config import Neo4jConfig
from logos_hcg import TYPE_PARENTS, HCGClient, HCGSeeder


def hierarchy_present(client: HCGClient) -> bool:
    """Check the structural links, including realms with no content yet."""
    with client.driver.session(database=client.database) as session:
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
        if hierarchy_present(client):
            return
        HCGSeeder(client).seed_type_definitions()
        if not hierarchy_present(client):
            raise RuntimeError(
                "Incomplete isolated graph ontology after initialization"
            )


if __name__ == "__main__":
    main()
