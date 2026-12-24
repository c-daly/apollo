import type { BindingReference, EvidenceReference } from '@logos/sophia-sdk'
import type { ObservedRecord } from '../../lib/cognitive-inspection'

export type InteractionNodeKind =
  | 'hcg'
  | 'hcg-edge'
  | 'binding'
  | 'occurrence'
  | 'query'
  | 'context'
  | 'exchange'

type Location = { lifeId?: string; runId?: string }

export type InteractionNode = Location & {
  id: string
  kind: InteractionNodeKind
  identity: string
  label: string
  sequence?: number
  outcome?: string
  owner?: string
  eventId?: string
  graphId?: string
  vectorDigest?: string
  representation?: string
  recorded: boolean
}

export type InteractionEdge = {
  id: string
  source: string
  target: string
  label: string
  reason?: string
  score?: number
  excluded?: boolean
}

export type InteractionNetwork = {
  nodes: InteractionNode[]
  edges: InteractionEdge[]
  truncated: boolean
  queries: number
  capturedCandidates: number
  truncatedCandidates: number
  truncatedExtras: number
}

// Graph, vector and occurrence IDs stay distinct. An unqualified reference
// does not silently acquire the identity of a different life or capture.
function key(kind: string, id: string, location: Location, owner?: string) {
  return JSON.stringify([
    kind,
    location.runId ?? null,
    location.lifeId ?? null,
    owner ?? null,
    id,
  ])
}

function locationFor(item: ObservedRecord): Location {
  return {
    lifeId: item.record.correlation.lifeId ?? undefined,
    runId: item.record.correlation.runId ?? undefined,
  }
}

function short(id: string) {
  return id.length > 18 ? id.slice(0, 14) + '…' : id
}

function recordKind(item: ObservedRecord): InteractionNodeKind | null {
  const detail = item.record.detail
  switch (detail.kind) {
    case 'graph':
    case 'binding':
      return 'occurrence'
    case 'association':
      return 'query'
    case 'context':
      return 'context'
    case 'receipt':
      if (detail.role === 'association_query') return 'query'
      if (
        ['graph_annotation', 'graph_bound_annotation'].includes(
          detail.role ?? ''
        )
      )
        return 'occurrence'
      if (detail.source === 'hermes') {
        if (detail.experienceKind === 'context') return 'context'
        if (['proposal', 'output'].includes(detail.experienceKind ?? ''))
          return 'exchange'
      }
      return null
    default:
      return null
  }
}

export function isInteractionRecord(item: ObservedRecord) {
  return recordKind(item) !== null
}

function recordLabel(item: ObservedRecord) {
  const detail = item.record.detail
  switch (detail.kind) {
    case 'graph':
      return detail.operation.replace(/_/g, ' ')
    case 'binding':
      return 'Graph-bound annotation'
    case 'association':
      return 'Recall · ' + detail.status.replace(/_/g, ' ')
    case 'context':
      return 'Context · ' + detail.disposition.replace(/_/g, ' ')
    case 'receipt':
      return (detail.role || detail.experienceKind || 'Occurrence').replace(
        /_/g,
        ' '
      )
    default:
      return item.record.outcome.replace(/_/g, ' ')
  }
}

/** A graph of recorded references, never a similarity calculation. */
export function buildInteractionGraph(
  records: ObservedRecord[],
  showExcluded = false,
  limits = { nodes: 240, edges: 420 }
): InteractionNetwork {
  const nodes = new Map<string, InteractionNode>()
  const edges = new Map<string, InteractionEdge>()
  const exact = new Map<string, ObservedRecord>()
  for (const item of records) {
    exact.set(
      key('event', item.record.recordId, locationFor(item), item.owner),
      item
    )
  }
  const result: InteractionNetwork = {
    nodes: [],
    edges: [],
    truncated: false,
    queries: 0,
    capturedCandidates: 0,
    truncatedCandidates: 0,
    truncatedExtras: 0,
  }
  function remember(node: InteractionNode) {
    const previous = nodes.get(node.id)
    if (previous) {
      nodes.set(node.id, {
        ...previous,
        ...(!previous.recorded && node.recorded ? node : {}),
        ...(previous.kind === 'hcg' &&
        previous.label === short(previous.identity)
          ? { label: node.label }
          : {}),
        vectorDigest: previous.vectorDigest ?? node.vectorDigest,
      })
    } else if (nodes.size < limits.nodes) {
      nodes.set(node.id, node)
    } else {
      result.truncated = true
    }
    return node.id
  }
  function connect(
    source: string,
    target: string,
    label: string,
    detail?: Pick<InteractionEdge, 'reason' | 'score' | 'excluded'>
  ) {
    if (!nodes.has(source) || !nodes.has(target)) {
      result.truncated = true
      return
    }
    if (source === target) return
    const id = JSON.stringify([source, target, label])
    if (!edges.has(id) && edges.size >= limits.edges) {
      result.truncated = true
      return
    }
    edges.set(id, { id, source, target, label, ...detail })
  }
  function recorded(item: ObservedRecord) {
    const record = item.record
    const location = locationFor(item)
    const receipt = record.detail.kind === 'receipt' ? record.detail : undefined
    const whole = record.references?.find(
      ref => ref.kind === 'retained_whole' && ref.id === record.recordId
    )
    return remember({
      ...location,
      id: key('event', record.recordId, location, item.owner),
      kind: recordKind(item) ?? 'occurrence',
      identity: record.recordId,
      label: recordLabel(item),
      eventId: record.recordId,
      owner: item.owner,
      sequence: record.correlation.sequence ?? undefined,
      outcome: record.outcome,
      vectorDigest: receipt?.wholeDigest ?? whole?.digest ?? undefined,
      recorded: true,
    })
  }
  function occurrence(
    eventId: string,
    location: Location,
    info?: { sequence?: number; digest?: string }
  ) {
    const id = key('event', eventId, location, 'sophia')
    const actual = exact.get(id)
    if (actual) {
      const selected = recorded(actual)
      const node = nodes.get(selected)
      if (node && !node.vectorDigest) node.vectorDigest = info?.digest
      return selected
    }
    return remember({
      ...location,
      id,
      kind: 'occurrence',
      identity: eventId,
      label:
        info?.sequence !== undefined
          ? 'Occurrence #' + info.sequence
          : 'Referenced ' + short(eventId),
      eventId,
      owner: 'sophia',
      sequence: info?.sequence,
      vectorDigest: info?.digest,
      recorded: false,
    })
  }
  function hcg(
    id: string,
    location: Location,
    label?: string | null,
    kind: 'hcg' | 'hcg-edge' = 'hcg'
  ) {
    return remember({
      ...location,
      id: key(kind, id, location),
      kind,
      identity: id,
      label: label ?? (kind === 'hcg-edge' ? 'Edge ' + short(id) : short(id)),
      graphId: id,
      recorded: true,
    })
  }
  function binding(reference: BindingReference, location: Location) {
    const node = hcg(reference.nodeUuid, location, reference.name)
    const id = remember({
      ...location,
      id: key('binding', reference.bindingId, location),
      kind: 'binding',
      identity: reference.bindingId,
      label: reference.name
        ? reference.name + ' · vector'
        : 'Binding ' + short(reference.bindingId),
      graphId: reference.nodeUuid,
      vectorDigest: reference.vectorDigest,
      representation: reference.representation,
      eventId: reference.establishedEventId ?? undefined,
      owner: 'sophia',
      recorded: true,
    })
    connect(node, id, 'Recorded binding')
    if (reference.establishedEventId)
      connect(
        occurrence(reference.establishedEventId, location),
        id,
        'Established binding'
      )
    return id
  }
  function referenceNode(
    ref: EvidenceReference,
    location: Location,
    cached = false
  ) {
    // A reused context cache can outlive the producing life. Its reference is
    // unqualified unless the producer actually recorded a life identity.
    const address = {
      ...location,
      lifeId:
        ref.lifeId ??
        (cached || ref.relation?.startsWith('cached_')
          ? undefined
          : location.lifeId),
    }
    if (ref.kind === 'experience')
      return occurrence(ref.id, address, { digest: ref.digest ?? undefined })
    if (['graph_node', 'node', 'node_uuid'].includes(ref.kind))
      return hcg(ref.id, address, ref.label)
    if (ref.kind === 'graph_edge')
      return hcg(ref.id, address, ref.label, 'hcg-edge')
    return undefined
  }

  for (const item of records) {
    if (!isInteractionRecord(item)) continue
    const record = item.record
    const detail = record.detail
    const location = locationFor(item)
    const current = recorded(item)
    for (const related of record.correlation.relatedEventIds ?? [])
      connect(occurrence(related, location), current, 'Related event')
    for (const ref of record.references ?? []) {
      const related = referenceNode(ref, location)
      if (related)
        connect(
          related,
          current,
          ref.relation?.replace(/_/g, ' ') || 'Recorded reference'
        )
    }
    if (detail.kind === 'graph') {
      // Only graph_annotation reports the stored-node/edge result fields.
      const annotation = detail.operation === 'graph_annotation'
      for (const mention of detail.resolvedMentions ?? [])
        connect(
          hcg(mention.nodeUuid, location, mention.name),
          current,
          'Resolved mention'
        )
      for (const nodeId of detail.nodeIds ?? [])
        connect(
          current,
          hcg(nodeId, location),
          annotation ? 'Reported stored node' : 'Reported graph node'
        )
      for (const edgeId of detail.edgeIds ?? [])
        connect(
          current,
          hcg(edgeId, location, undefined, 'hcg-edge'),
          annotation ? 'Reported stored edge' : 'Reported graph edge'
        )
      if (detail.selected) {
        const selection = referenceNode(detail.selected, location)
        if (selection) connect(selection, current, 'Selected candidate')
      }
    } else if (detail.kind === 'binding') {
      for (const represented of [
        ...(detail.bindings ?? []),
        ...(detail.binding ? [detail.binding] : []),
      ])
        connect(
          binding(represented, location),
          current,
          'Binding in annotation'
        )
    } else if (detail.kind === 'association') {
      result.queries += 1
      if (detail.candidates != null) result.capturedCandidates += 1
      if (detail.candidatesTruncated || detail.evidenceTruncated)
        result.truncatedCandidates += 1
      for (const cue of detail.cues ?? [])
        connect(binding(cue, location), current, 'Recall cue')
      if (detail.associated)
        connect(
          current,
          binding(detail.associated, location),
          'Reported association'
        )
      if (detail.contribution) {
        const contribution = detail.contribution
        const support = occurrence(contribution.annotationEventId, location, {
          sequence: contribution.sequence,
          digest: contribution.wholeDigest,
        })
        connect(support, current, 'Selected contribution')
        connect(
          occurrence(contribution.eventId, location),
          support,
          'Source occurrence'
        )
        for (const mention of contribution.mentions ?? [])
          connect(
            hcg(mention.nodeUuid, location, mention.name),
            support,
            'Contribution mention'
          )
      }
      // Older records may retain eligible evidence without a candidate list.
      for (const support of detail.evidence ?? []) {
        const candidate = occurrence(support.eventId, location, {
          sequence: support.sequence,
          digest: support.wholeDigest,
        })
        connect(candidate, current, 'Eligible recalled occurrence')
        if (support.proposalEventId)
          connect(
            occurrence(support.proposalEventId, location),
            candidate,
            'Source proposal'
          )
      }
      for (const candidate of detail.candidates ?? []) {
        if (candidate.extrasTruncated) result.truncatedExtras += 1
        const excluded =
          candidate.disposition.startsWith('excluded_') ||
          ['not_assessed', 'invalid', 'ambiguous', 'unavailable'].includes(
            candidate.disposition
          )
        if (excluded && !showExcluded) continue
        const node = occurrence(candidate.eventId, location, {
          sequence: candidate.sequence,
          digest: candidate.wholeDigest,
        })
        connect(
          node,
          current,
          'Recall · ' + candidate.disposition.replace(/_/g, ' '),
          {
            excluded,
            reason: candidate.reason ?? undefined,
            score: candidate.score ?? undefined,
          }
        )
        if (candidate.proposalEventId)
          connect(
            occurrence(candidate.proposalEventId, location),
            node,
            'Source proposal'
          )
        for (const extra of candidate.extras ?? [])
          connect(node, binding(extra, location), 'Reported extra binding')
      }
    } else if (detail.kind === 'context') {
      for (const ref of [
        ...(detail.hcgReferences ?? []),
        ...(detail.associationReferences ?? []),
      ]) {
        const node = referenceNode(ref, location, true)
        if (node)
          connect(
            node,
            current,
            ref.relation?.replace(/_/g, ' ') || 'Cached context reference'
          )
      }
    }
  }

  return { ...result, nodes: [...nodes.values()], edges: [...edges.values()] }
}
