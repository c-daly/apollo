/**
 * Graph data processing utilities
 *
 * Transforms raw HCG snapshots into renderable graph data
 */

import type {
  GraphSnapshot,
  Entity,
  CausalEdge,
  GraphNode,
  GraphEdge,
  ProcessedGraph,
  FilterConfig,
  ClusterAssignment,
  NeighborhoodPayload,
} from '../types'
import { NEIGHBORHOOD_LIMIT, NODE_COLORS } from '../types'

// ---------------------------------------------------------------------------
// Lazy-load (seed + expand): mapping a de-reified neighborhood into the
// internal snapshot shape, and merging neighborhoods into an accumulated
// working set with dedupe (nodes by id, edges by id).
// ---------------------------------------------------------------------------

/**
 * Map one de-reified neighborhood node (uuid/name/type/properties) to the
 * internal Entity shape the render pipeline consumes. The neighborhood's
 * `uuid` becomes the Entity `id` (renderers key on id), and `name`/`type`
 * carry through. created_at is read from properties when present.
 */
export function neighborhoodNodeToEntity(n: {
  uuid: string
  name: string
  type: string
  properties?: Record<string, unknown>
}): Entity {
  const props = n.properties ?? {}
  const createdAt =
    typeof props.created === 'string'
      ? (props.created as string)
      : typeof props.created_at === 'string'
        ? (props.created_at as string)
        : undefined
  return {
    id: n.uuid,
    type: n.type,
    name: n.name,
    properties: props,
    labels: [n.type],
    created_at: createdAt,
  }
}

/**
 * Map one de-reified logical edge (id/source/target/relation) to the internal
 * CausalEdge shape. The endpoint already collapses reified edges to direct
 * src --relation--> tgt links, so `relation` becomes `edge_type` 1:1.
 */
export function neighborhoodEdgeToCausalEdge(e: {
  id: string
  source: string
  target: string
  relation: string
}): CausalEdge {
  return {
    id: e.id,
    source_id: e.source,
    target_id: e.target,
    edge_type: e.relation,
    properties: {},
    weight: 1,
    created_at: '',
  }
}

/**
 * A fresh one-hop response replaces the root's incident links. Other branches
 * of the working set survive. Without a root, only accumulate new records.
 */
export function mergeNeighborhood(
  current: GraphSnapshot,
  payload: NeighborhoodPayload,
  scope?: { rootId: string; expandedNodeIds: readonly string[] }
): GraphSnapshot {
  const nodeById = new Map<string, Entity>()
  const edgeById = new Map<string, CausalEdge>()
  for (const e of current?.entities ?? []) {
    if (e?.id) nodeById.set(e.id, e)
  }
  for (const e of current?.edges ?? []) {
    if (e?.id) edgeById.set(e.id, e)
  }

  if (scope) {
    // A failed or incomplete response cannot establish that links disappeared.
    if (
      !Array.isArray(payload?.nodes) || !Array.isArray(payload?.edges) ||
      payload.nodes.some(n => !n?.uuid) || payload.edges.some(e => !e?.id)
    ) return current
    const incoming = new Set(payload.nodes.map(n => n.uuid))
    const expanded = new Set(scope.expandedNodeIds)
    const dropped = new Set<string>()
    const capped = incoming.size >= NEIGHBORHOOD_LIMIT
    for (const [id, edge] of edgeById) {
      const { source_id: source, target_id: target } = edge
      if (source !== scope.rootId && target !== scope.rootId) continue
      const other = source === scope.rootId ? target : source
      // A capped result can omit the other end of a link learned by
      // expanding that endpoint independently.
      if (capped && !incoming.has(other) && expanded.has(other)) continue
      edgeById.delete(id)
      if (!incoming.has(other) && !expanded.has(other)) dropped.add(other)
    }
    for (const edge of edgeById.values()) {
      dropped.delete(edge.source_id)
      dropped.delete(edge.target_id)
    }
    for (const id of dropped) nodeById.delete(id)
    if (!incoming.has(scope.rootId)) nodeById.delete(scope.rootId)
  }

  for (const n of payload?.nodes ?? []) {
    if (n?.uuid && (scope || !nodeById.has(n.uuid))) {
      nodeById.set(n.uuid, neighborhoodNodeToEntity(n))
    }
  }
  for (const e of payload?.edges ?? []) {
    if (e?.id && (scope || !edgeById.has(e.id))) {
      edgeById.set(e.id, neighborhoodEdgeToCausalEdge(e))
    }
  }

  const entities = Array.from(nodeById.values())
  const edges = Array.from(edgeById.values())
  return {
    entities,
    edges,
    timestamp: new Date().toISOString(),
    metadata: { entity_count: entities.length, edge_count: edges.length },
  }
}

/**
 * How to render the HCG.
 * - 'logical': the graph as it is *meant to be seen* — reified edge-nodes
 *   collapsed into direct labelled edges between content nodes.
 * - 'reified': the graph as it is *stored* — every edge is itself a node,
 *   wired (edge)-[:FROM]->(source) and (edge)-[:TO]->(target). All nodes.
 */
export type GraphMode = 'logical' | 'reified'

/** True for an entity-type-definition node (ontology type, e.g. "object").
 *  Detected by the authoritative `is_type_definition` property; falls back to
 *  the legacy `type_`-id convention only when the property is absent. Edge-type
 *  definitions (ancestors include "edge_type") are excluded — they are edges. */
export function isEntityTypeDef(e: Entity): boolean {
  const p = e.properties || {}
  if (p.is_type_definition === true) {
    const anc = Array.isArray(p.ancestors) ? (p.ancestors as unknown[]) : []
    return !anc.includes('edge_type')
  }
  return e.id.startsWith('type_') && !e.id.startsWith('type_edge_')
}

/** True for an edge-type-definition node (relation metadata, e.g. "IS_A").
 *  These describe edges and must never render as content nodes in the logical
 *  view. Detected by `is_type_definition` + an `edge_type` ancestor; falls back
 *  to the legacy `type_edge_` id convention. */
export function isEdgeTypeDef(e: Entity): boolean {
  const p = e.properties || {}
  if (p.is_type_definition === true) {
    const anc = Array.isArray(p.ancestors) ? (p.ancestors as unknown[]) : []
    return anc.includes('edge_type')
  }
  return e.id.startsWith('type_edge_')
}

/**
 * Logical view — the graph as meant to be seen.
 * Drops edge-type-definition metadata nodes (they ARE edges); keeps content
 * nodes and entity-type-defs (so IS_A has a target). Edges are already
 * collapsed source->target by Sophia's snapshot, so they pass through directly.
 */
export function toLogicalSnapshot(snapshot: GraphSnapshot): GraphSnapshot {
  return {
    ...snapshot,
    entities: snapshot.entities.filter(e => !isEdgeTypeDef(e)),
    edges: snapshot.edges,
  }
}

/**
 * Reified view — the graph as stored. Every edge becomes a node, re-expanding
 * the (source)<-[:FROM]-(edge)-[:TO]->(target) shape that the snapshot API
 * collapsed. All nodes: content, type-defs, and one node per edge instance.
 */
export function toReifiedSnapshot(snapshot: GraphSnapshot): GraphSnapshot {
  const edgeNodes: Entity[] = snapshot.edges.map(e => ({
    id: e.id,
    type: 'edge',
    name: e.edge_type,
    properties: { ...(e.properties || {}), relation: e.edge_type, reified: true },
    labels: ['edge'],
    created_at: e.created_at,
  }))
  const structural: CausalEdge[] = snapshot.edges.flatMap(e => [
    {
      id: `${e.id}__from`,
      source_id: e.id,
      target_id: e.source_id,
      edge_type: 'FROM',
      properties: {},
      weight: e.weight,
      created_at: e.created_at,
    },
    {
      id: `${e.id}__to`,
      source_id: e.id,
      target_id: e.target_id,
      edge_type: 'TO',
      properties: {},
      weight: e.weight,
      created_at: e.created_at,
    },
  ])
  return {
    ...snapshot,
    entities: [...snapshot.entities, ...edgeNodes],
    edges: structural,
  }
}

/** Apply the chosen view transform, then the standard render pipeline. */
export function buildGraph(
  snapshot: GraphSnapshot,
  mode: GraphMode,
  filterConfig: FilterConfig,
  expandedNodeIds?: Set<string> | null,
  typeIds?: ReadonlySet<string>
): ProcessedGraph {
  const transformed =
    mode === 'reified' ? toReifiedSnapshot(snapshot) : toLogicalSnapshot(snapshot)
  // Type membership is read from the ORIGINAL snapshot IS_A edges (not the
  // transformed one) so the selected-type filter is correct in both modes:
  // reification rewrites edges into FROM/TO and would otherwise lose IS_A.
  //
  // The selection only RESTRICTS the graph in restrict mode. The default
  // selection mode is highlight (context-preserving): the graph is left intact
  // and the renderer dims non-members instead. When selectionMode is absent we
  // keep the original restrict behaviour so direct buildGraph callers and the
  // existing test fixtures are unaffected.
  const restrict = filterConfig.selectionMode !== 'highlight'
  const typeMemberIds = restrict
    ? computeTypeMemberIds(snapshot, filterConfig.selectedTypeId ?? null)
    : null
  // Resolve positional types before reification rewrites IS_A to FROM/TO.
  const skeletonIds = filterConfig.skeletonOnly
    ? typeIds ?? new Set(deriveTypeSummaries(snapshot).map(t => t.id))
    : undefined
  return processGraph(transformed, filterConfig, typeMemberIds, expandedNodeIds, skeletonIds)
}

/** A flat (non-hierarchical) summary of one emergent/ontology type. */
export interface TypeSummary {
  /** type-definition node id (the IS_A target) */
  id: string
  /** human-readable type name, e.g. "chemical element" */
  name: string
  /** number of content nodes that IS_A this type */
  count: number
}

/**
 * Every IS_A target is a type, including learned nodes whose type field
 * still names their realm. Keep explicit definitions even with no members.
 */
export function deriveTypeSummaries(snapshot: GraphSnapshot): TypeSummary[] {
  const counts = new Map<string, number>()
  for (const e of snapshot.edges) {
    if (e.edge_type === 'IS_A') {
      counts.set(e.target_id, (counts.get(e.target_id) ?? 0) + 1)
    }
  }
  return snapshot.entities
    .filter(e => counts.has(e.id) || e.type === 'type_definition')
    .map(e => ({
      id: e.id,
      name: String(e.name || e.properties?.name || e.id),
      count: counts.get(e.id) ?? 0,
    }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
}

/**
 * Build the set of node ids that belong to a selected emergent type: the
 * type-definition node itself plus the source_id of every IS_A edge that
 * targets it. Returns null when nothing is selected (no filtering).
 */
export function computeTypeMemberIds(
  snapshot: GraphSnapshot,
  selectedTypeId: string | null
): Set<string> | null {
  if (!selectedTypeId) return null
  const ids = new Set<string>([selectedTypeId])
  for (const e of snapshot.edges) {
    if (e.edge_type === 'IS_A' && e.target_id === selectedTypeId) {
      ids.add(e.source_id)
    }
  }
  return ids
}

/**
 * Build the id set of the highlight subgraph for a focused node (type or
 * instance): the focus node plus its 1-hop neighbourhood across all edge kinds
 * (IS_A members/parents and semantic neighbours alike). Used to emphasise a
 * subgraph in context, where the renderer dims everything outside this set
 * without removing the rest of the graph. Returns null when nothing is focused.
 *
 * For a type-definition focus this yields the type, its IS_A members (edges
 * targeting it), its child types and parent type; for an instance it yields the
 * node, its type(s) and any semantically related nodes.
 */
export function computeHighlightSubgraphIds(
  snapshot: GraphSnapshot,
  focusId: string | null
): Set<string> | null {
  if (!focusId) return null
  const ids = new Set<string>([focusId])
  for (const e of snapshot.edges) {
    // Keep the other endpoint and, in reified mode, the edge-proxy node itself
    // (rendered with id === e.id) so the proxy bridging the focus to its
    // neighbour stays bright. Harmless in logical mode (no node has that id).
    if (e.source_id === focusId) {
      ids.add(e.target_id)
      ids.add(e.id)
    } else if (e.target_id === focusId) {
      ids.add(e.source_id)
      ids.add(e.id)
    }
  }
  return ids
}

/**
 * Process a graph snapshot into renderable format
 */
export function processGraph(
  snapshot: GraphSnapshot,
  filterConfig: FilterConfig,
  typeMemberIds?: Set<string> | null,
  expandedNodeIds?: Set<string> | null,
  typeIds?: ReadonlySet<string>
): ProcessedGraph {
  // Convert entities to nodes, marking those the user has expanded so the
  // renderers can flag explored nodes in the lazy-load working set.
  let nodes = snapshot.entities.map(e =>
    expandedNodeIds && expandedNodeIds.has(e.id)
      ? { ...entityToNode(e), expanded: true }
      : entityToNode(e)
  )

  // Convert edges
  let edges = snapshot.edges.map(edgeToGraphEdge)

  // A lazy neighborhood can include a type but omit all its incoming edges.
  // Use the catalog when available so that boundary nodes remain visible.
  const skeletonOnly = filterConfig.skeletonOnly === true
  if (skeletonOnly) {
    const ids = typeIds ?? new Set(deriveTypeSummaries(snapshot).map(t => t.id))
    nodes = nodes.filter(n => ids.has(n.id))
  }

  // Apply filters
  nodes = applyNodeFilters(nodes, filterConfig)

  // Restrict to a selected emergent type: keep only the type node and its
  // IS_A members (see buildGraph / computeTypeMemberIds). Membership comes
  // from IS_A edges, not node.type, since post-NDT node.type is just the realm.
  if (typeMemberIds) {
    nodes = nodes.filter(n => typeMemberIds.has(n.id))
  }

  // Edge visibility: a single pass over the edge list applying every edge
  // filter at once, instead of chaining four .filter() passes (each allocating
  // a fresh array) over ~8k edges on every filterConfig change. The conditions:
  //   - both endpoints are visible nodes
  //   - skeleton mode keeps only type-to-type IS_A hierarchy edges
  //   - edge-kind toggle (skipped in skeleton mode, which already restricted to
  //     IS_A above -- 'semantic' there would leave an edgeless skeleton)
  //   - explicit edge-type allow-list (a Set, so membership is O(1) not O(k))
  const nodeIds = new Set(nodes.map(n => n.id))
  const edgeKind = skeletonOnly ? 'both' : (filterConfig.edgeKind ?? 'both')
  const edgeTypeAllow =
    filterConfig.edgeTypes.length > 0 ? new Set(filterConfig.edgeTypes) : null
  edges = edges.filter(e => {
    if (!nodeIds.has(e.source) || !nodeIds.has(e.target)) return false
    if (skeletonOnly && e.type !== 'IS_A') return false
    if (edgeKind === 'is_a' && e.type !== 'IS_A') return false
    if (edgeKind === 'semantic' && e.type === 'IS_A') return false
    if (edgeTypeAllow && !edgeTypeAllow.has(e.type)) return false
    return true
  })

  // Generate clusters (simple type-based clustering for now)
  const clusters = generateClusters(nodes)

  return { nodes, edges, clusters }
}

/**
 * Convert an Entity to a GraphNode
 */
function entityToNode(entity: Entity): GraphNode {
  const props = entity.properties || {}

  // Extract label: prefer top-level name (from API), then properties, then ID
  const label =
    entity.name ||
    (props.name as string) ||
    (props.title as string) ||
    (props.description as string)?.slice(0, 30) ||
    entity.id

  // Extract status
  const status =
    typeof props.status === 'string' ? props.status.toLowerCase() : undefined

  // Extract embedding if present. Sophia returns it as a top-level API field
  // (entity.embedding); fall back to properties.embedding for other sources.
  const embedding = Array.isArray(entity.embedding)
    ? entity.embedding
    : Array.isArray(props.embedding)
      ? (props.embedding as number[])
      : undefined

  return {
    id: entity.id,
    label,
    type: entity.type,
    status,
    embedding,
    properties: props,
    raw: entity,
  }
}

/**
 * Convert a CausalEdge to a GraphEdge
 */
function edgeToGraphEdge(edge: CausalEdge): GraphEdge {
  return {
    id: edge.id,
    source: edge.source_id,
    target: edge.target_id,
    type: edge.edge_type,
    label: edge.edge_type,
    weight: edge.weight,
    properties: edge.properties,
    raw: edge,
  }
}

/**
 * Apply filter configuration to nodes
 */
function applyNodeFilters(
  nodes: GraphNode[],
  filterConfig: FilterConfig
): GraphNode[] {
  // Single pass applying every node filter at once, rather than chaining five
  // .filter() passes (each allocating a new array) over ~3.8k nodes on every
  // filterConfig change -- which includes every search keystroke. Membership
  // lists become Sets (O(1) .has() vs O(k) .includes()) and the query is
  // lower-cased once. Predicates are ordered cheapest-first for short-circuit.
  const typeAllow =
    filterConfig.entityTypes.length > 0 ? new Set(filterConfig.entityTypes) : null
  const statusAllow =
    filterConfig.status.length > 0 ? new Set(filterConfig.status) : null
  const clusterAllow =
    filterConfig.clusters.length > 0 ? new Set(filterConfig.clusters) : null
  const query = filterConfig.searchQuery.trim()
    ? filterConfig.searchQuery.toLowerCase()
    : null
  const propertyFilters = filterConfig.propertyFilters

  return nodes.filter(n => {
    if (typeAllow && !typeAllow.has(n.type)) return false
    if (statusAllow && !(n.status && statusAllow.has(n.status))) return false
    if (clusterAllow && !(n.clusterId && clusterAllow.has(n.clusterId))) return false
    if (query) {
      if (
        !n.id.toLowerCase().includes(query) &&
        !n.label.toLowerCase().includes(query) &&
        !n.type.toLowerCase().includes(query)
      ) {
        return false
      }
    }
    for (const pf of propertyFilters) {
      if (!matchPropertyFilter(n, pf)) return false
    }
    return true
  })
}

/**
 * Check if a node matches a property filter
 */
function matchPropertyFilter(
  node: GraphNode,
  filter: { path: string; operator: string; value: unknown }
): boolean {
  const value = getNestedValue(node.properties, filter.path)

  switch (filter.operator) {
    case 'eq':
      return value === filter.value
    case 'ne':
      return value !== filter.value
    case 'gt':
      return typeof value === 'number' && value > (filter.value as number)
    case 'lt':
      return typeof value === 'number' && value < (filter.value as number)
    case 'contains':
      return (
        typeof value === 'string' &&
        value.toLowerCase().includes((filter.value as string).toLowerCase())
      )
    case 'exists':
      return value !== undefined && value !== null
    default:
      return true
  }
}

/**
 * Get a nested value from an object using dot notation
 */
function getNestedValue(obj: Record<string, unknown>, path: string): unknown {
  return path.split('.').reduce((acc: unknown, key) => {
    if (acc && typeof acc === 'object' && key in acc) {
      return (acc as Record<string, unknown>)[key]
    }
    return undefined
  }, obj)
}

/**
 * Generate cluster assignments based on node types
 * This is a simple implementation - will be enhanced with embedding-based clustering
 */
function generateClusters(nodes: GraphNode[]): ClusterAssignment[] {
  const typeGroups = new Map<string, GraphNode[]>()

  for (const node of nodes) {
    const type = node.type
    if (!typeGroups.has(type)) {
      typeGroups.set(type, [])
    }
    typeGroups.get(type)!.push(node)
  }

  const clusters: ClusterAssignment[] = []

  for (const [type, members] of typeGroups) {
    if (members.length === 0) continue

    // Assign cluster ID to nodes
    const clusterId = `cluster-${type}`
    for (const node of members) {
      node.clusterId = clusterId
    }

    clusters.push({
      id: clusterId,
      label: type.charAt(0).toUpperCase() + type.slice(1),
      memberIds: members.map(n => n.id),
      color: NODE_COLORS[type] || NODE_COLORS.default,
    })
  }

  return clusters
}

/**
 * Calculate layout positions using a simple force-directed approach
 * Used as fallback when no layout engine is available
 */
export function calculateSimpleLayout(
  nodes: GraphNode[],
  _edges: GraphEdge[],
  width: number,
  height: number,
  is3D: boolean = false
): GraphNode[] {
  // Simple grid layout as starting point
  const cols = Math.ceil(Math.sqrt(nodes.length))
  const cellWidth = width / (cols + 1)
  const cellHeight = height / (Math.ceil(nodes.length / cols) + 1)

  return nodes.map((node, index) => {
    const row = Math.floor(index / cols)
    const col = index % cols

    return {
      ...node,
      position: {
        x: (col + 1) * cellWidth - width / 2,
        y: (row + 1) * cellHeight - height / 2,
        z: is3D ? (Math.random() - 0.5) * 200 : 0,
      },
    }
  })
}
