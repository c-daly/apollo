import { describe, expect, it } from 'vitest'
import type { BindingReference, InspectionRecord } from '@logos/sophia-sdk'
import type { ObservedRecord } from '../../lib/cognitive-inspection'
import { buildInteractionGraph } from './interaction-graph'

function binding(id: string, nodeUuid: string): BindingReference {
  return {
    bindingId: id,
    nodeUuid,
    name: 'Same label',
    representation: 'complex 2048',
    vectorDigest: 'digest-' + id,
  }
}

function record(
  recordId: string,
  detail: InspectionRecord['detail'],
  options: Partial<InspectionRecord['correlation']> = {}
): ObservedRecord {
  return {
    owner: 'sophia',
    record: {
      recordId,
      producer: 'sophia',
      correlation: {
        lifeId: 'life',
        runId: 'run',
        eventId: recordId,
        ...options,
      },
      outcome: 'recorded',
      detail,
    },
  }
}

describe('retained interaction graph', () => {
  it('preserves observed graph, binding, recall and cached-context relationships', () => {
    const cue = binding('cue-vector', 'hcg-cue')
    const extra = binding('extra-vector', 'hcg-extra')
    const source = record('graph-write', {
      kind: 'graph',
      operation: 'graph_annotation',
      nodeIds: ['hcg-cue'],
      edgeIds: ['edge-1'],
      resolvedMentions: [
        { index: 0, name: 'Observed cue', nodeUuid: 'hcg-cue' },
      ],
    })
    const annotation = record(
      'annotation',
      { kind: 'binding', status: 'complete', bindings: [cue] },
      { relatedEventIds: ['graph-write'] }
    )
    const query = record('query', {
      kind: 'association',
      status: 'accepted',
      cues: [cue],
      associated: extra,
      candidates: [
        {
          eventId: 'annotation',
          sequence: 1,
          wholeDigest: 'digest-1',
          disposition: 'selected_contribution',
        },
        {
          eventId: 'rejected',
          sequence: 2,
          wholeDigest: 'digest-2',
          disposition: 'excluded_conversation',
          reason: 'Different conversation',
          extrasTruncated: true,
        },
      ],
      contribution: {
        eventId: 'source-proposal',
        annotationEventId: 'annotation',
        sequence: 1,
        wholeDigest: 'digest-1',
        occurredAt: new Date('2026-12-22'),
        source: 'sophia',
        role: 'graph_bound_annotation',
      },
      candidatesTruncated: true,
    })
    const context = record('context', {
      kind: 'context',
      disposition: 'prepared',
      associationReferences: [
        {
          kind: 'experience',
          id: 'query',
          relation: 'cached_query',
          lifeId: 'life',
        },
      ],
    })
    const output = record(
      'output',
      {
        kind: 'receipt',
        status: 'committed',
        source: 'hermes',
        experienceKind: 'output',
        role: 'assistant',
      },
      { relatedEventIds: ['context'] }
    )
    const graph = buildInteractionGraph([
      source,
      annotation,
      query,
      context,
      output,
    ])
    const find = (identity: string) =>
      graph.nodes.find(node => node.identity === identity)?.id
    const links = (from: string, into: string) =>
      graph.edges
        .filter(
          edge => edge.source === find(from) && edge.target === find(into)
        )
        .map(edge => edge.label)
    expect(links('graph-write', 'hcg-cue')).toContain('Reported stored node')
    expect(links('hcg-cue', 'cue-vector')).toContain('Recorded binding')
    expect(links('cue-vector', 'query')).toContain('Recall cue')
    expect(links('annotation', 'query')).toContain('Selected contribution')
    expect(links('query', 'extra-vector')).toContain('Reported association')
    expect(links('query', 'context')).toContain('cached query')
    expect(links('context', 'output')).toContain('Related event')
    expect(links('extra-vector', 'hcg-cue')).toEqual([])
    expect(find('rejected')).toBeUndefined()
    expect(graph.capturedCandidates).toBe(1)
    expect(graph.truncatedCandidates).toBe(1)
    expect(graph.truncatedExtras).toBe(1)

    const expanded = buildInteractionGraph(
      [source, annotation, query, context, output],
      true
    )
    const excluded = expanded.edges.find(
      edge => edge.label === 'Recall · excluded conversation'
    )
    expect(excluded).toMatchObject({
      excluded: true,
      reason: 'Different conversation',
    })
    expect(excluded?.score).toBeUndefined()
  })

  it('qualifies references by the observed life and run and never identifies nodes by label', () => {
    const detail: InspectionRecord['detail'] = {
      kind: 'binding',
      status: 'complete',
      bindings: [
        binding('binding-one', 'hcg-one'),
        binding('binding-two', 'hcg-two'),
      ],
    }
    const graph = buildInteractionGraph([
      record('annotation', detail),
      record('annotation', detail, { lifeId: 'other-life' }),
      record('annotation', detail, { runId: 'other-run' }),
      record(
        'query',
        {
          kind: 'association',
          status: 'miss',
          cues: [binding('binding-one', 'hcg-one')],
        },
        {
          lifeId: 'other-life',
          runId: 'other-run',
          relatedEventIds: ['annotation'],
        }
      ),
    ])
    expect(
      graph.nodes.filter(node => node.identity === 'annotation')
    ).toHaveLength(4)
    expect(
      graph.nodes.filter(
        node => node.kind === 'hcg' && node.label === 'Same label'
      )
    ).toHaveLength(7)
    const reference = graph.nodes.find(
      node =>
        node.identity === 'annotation' &&
        node.lifeId === 'other-life' &&
        node.runId === 'other-run'
    )
    expect(reference?.recorded).toBe(false)
    expect(graph.capturedCandidates).toBe(0)
    expect(graph.queries).toBe(1)
  })

  it('discloses graph limits while preserving valid link endpoints', () => {
    const graph = buildInteractionGraph(
      [
        record('graph', {
          kind: 'graph',
          operation: 'graph_annotation',
          nodeIds: ['node-a', 'node-b', 'node-c'],
        }),
      ],
      false,
      { nodes: 2, edges: 1 }
    )
    expect(graph.truncated).toBe(true)
    expect(graph.nodes).toHaveLength(2)
    expect(graph.edges).toHaveLength(1)
    const ids = graph.nodes.map(node => node.id)
    expect(ids).toContain(graph.edges[0].source)
    expect(ids).toContain(graph.edges[0].target)
  })

  it('keeps cached references with no recorded life distinct from qualified identities', () => {
    const graph = buildInteractionGraph([
      record('query', { kind: 'association', status: 'accepted' }),
      record('proposal', {
        kind: 'receipt',
        status: 'committed',
        source: 'hermes',
        experienceKind: 'proposal',
      }),
      record('context', {
        kind: 'context',
        disposition: 'prepared',
        associationReferences: [
          { kind: 'experience', id: 'query', relation: 'cached_query' },
          {
            kind: 'experience',
            id: 'proposal',
            relation: 'cached_query_proposal',
          },
        ],
      }),
    ])
    const qualified = graph.nodes.find(
      node => node.identity === 'query' && node.lifeId === 'life'
    )
    const unqualified = graph.nodes.find(
      node => node.identity === 'query' && node.lifeId === undefined
    )
    expect(qualified?.recorded).toBe(true)
    expect(unqualified?.recorded).toBe(false)
    expect(
      graph.edges.some(
        edge => edge.source === qualified?.id && edge.label === 'cached query'
      )
    ).toBe(false)
    expect(
      graph.edges.some(
        edge => edge.source === unqualified?.id && edge.label === 'cached query'
      )
    ).toBe(true)
    const cachedProposal = graph.nodes.find(
      node => node.identity === 'proposal' && node.lifeId === undefined
    )
    expect(cachedProposal?.recorded).toBe(false)
    expect(
      graph.edges.some(
        edge =>
          edge.source === cachedProposal?.id &&
          edge.label === 'cached query proposal'
      )
    ).toBe(true)
  })
})
