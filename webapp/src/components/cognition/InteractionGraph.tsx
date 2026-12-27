import { useEffect, useMemo, useRef, useState } from 'react'
import { useInfiniteQuery } from '@tanstack/react-query'
import cytoscape, { type Core } from 'cytoscape'
import { Link } from 'react-router-dom'
import {
  orderedRecords,
  type CognitiveInspectionClient,
  type InspectionScope,
  type ObservedRecord,
} from '../../lib/cognitive-inspection'
import {
  buildInteractionGraph,
  isInteractionRecord,
  type InteractionEdge,
  type InteractionNetwork,
  type InteractionNodeKind,
} from './interaction-graph'
import './InteractionGraph.css'

const MAX_PAGES = 10
const MAX_CAPTURE_RECORDS = 200

const kindLabels: Record<InteractionNodeKind, string> = {
  hcg: 'HCG node',
  'hcg-edge': 'HCG edge record',
  binding: 'Bound vector',
  occurrence: 'Retained occurrence',
  query: 'Association query',
  context: 'Context',
  exchange: 'Proposal / output',
}
const colors: Record<InteractionNodeKind, string> = {
  hcg: '#78b79b',
  'hcg-edge': '#9ba794',
  binding: '#84a7ed',
  occurrence: '#b29de8',
  query: '#f0bc70',
  context: '#53b9c5',
  exchange: '#a5afb9',
}

const layoutGroups: InteractionNodeKind[][] = [
  ['hcg', 'hcg-edge'],
  ['binding'],
  ['occurrence'],
  ['query'],
  ['context', 'exchange'],
]

function overviewPositions(graph: InteractionNetwork, height: number) {
  const positions = new Map<string, { x: number; y: number }>()
  const rows = Math.max(2, Math.min(5, Math.floor((height - 40) / 88)))
  let column = 0
  for (const kinds of layoutGroups) {
    const nodes = graph.nodes
      .filter(node => kinds.includes(node.kind))
      .sort(
        (a, b) =>
          (a.sequence ?? Infinity) - (b.sequence ?? Infinity) ||
          a.kind.localeCompare(b.kind) ||
          a.label.localeCompare(b.label) ||
          a.id.localeCompare(b.id)
      )
    const columns = Math.ceil(nodes.length / rows)
    for (const [i, node] of nodes.entries()) {
      const groupColumn = Math.floor(i / rows)
      const remaining = Math.min(rows, nodes.length - groupColumn * rows)
      positions.set(node.id, {
        x: (column + groupColumn) * 148,
        y: ((i % rows) + (rows - remaining) / 2) * 88,
      })
    }
    column += columns
  }
  return positions
}

/** A single canvas arrow can represent several recorded directed relations. */
function canvasLinks(edges: InteractionEdge[]) {
  const groups = new Map<string, InteractionEdge[]>()
  for (const edge of edges) {
    const key = JSON.stringify([edge.source, edge.target])
    const group = groups.get(key) ?? []
    group.push(edge)
    groups.set(key, group)
  }
  return [...groups.entries()].map(([id, links]) => ({
    data: {
      id,
      source: links[0].source,
      target: links[0].target,
      label:
        links.length === 1 ? links[0].label : `${links.length} recorded links`,
      excluded: links.every(link => link.excluded) ? 'yes' : 'no',
      generic: links.every(link =>
        ['Related event', 'Recorded reference'].includes(link.label)
      )
        ? 'yes'
        : 'no',
    },
  }))
}

function NetworkCanvas({
  graph,
  onSelect,
  selection,
}: {
  graph: InteractionNetwork
  onSelect: (id: string) => void
  selection?: string
}) {
  const element = useRef<HTMLDivElement>(null)
  const instance = useRef<Core | null>(null)
  const [available, setAvailable] = useState(true)
  useEffect(() => {
    if (!element.current || !graph.nodes.length) return
    let cy: Core | undefined
    try {
      const positions = overviewPositions(graph, element.current.clientHeight)
      const links = canvasLinks(graph.edges)
      cy = cytoscape({
        container: element.current,
        elements: [
          ...graph.nodes.map(node => ({
            data: {
              id: node.id,
              label:
                node.sequence == null
                  ? node.label
                  : `${node.label}\n#${node.sequence}`,
              color: colors[node.kind],
              kind: node.kind,
            },
            position: positions.get(node.id),
          })),
          ...links,
        ],
        style: [
          {
            selector: 'node',
            style: {
              label: 'data(label)',
              'background-color': 'data(color)',
              'border-color': '#262a34',
              'border-width': 1.5,
              color: '#e9edf5',
              'font-size': 13,
              'text-wrap': 'wrap',
              'text-max-width': '132px',
              'text-valign': 'bottom',
              'text-margin-y': 6,
              width: 29,
              height: 29,
            },
          },
          {
            selector: 'node[kind="query"]',
            style: { shape: 'diamond', width: 34, height: 34 },
          },
          { selector: 'node[kind="binding"]', style: { shape: 'hexagon' } },
          {
            selector: 'node[kind="occurrence"]',
            style: { shape: 'round-rectangle' },
          },
          {
            selector: 'node:selected',
            style: { 'border-width': 4, 'border-color': '#ffffff' },
          },
          {
            selector: 'edge',
            style: {
              width: 1.6,
              'curve-style': 'bezier',
              'line-color': '#7b849b',
              'target-arrow-shape': 'triangle',
              'target-arrow-color': '#7b849b',
              'arrow-scale': 0.7,
              opacity: 0.68,
              label: links.length <= 15 ? 'data(label)' : '',
              'font-size': 10,
              color: '#e1e6f0',
              'text-background-color': '#171a21',
              'text-background-opacity': 0.85,
              'text-background-padding': '2px',
            },
          },
          {
            selector: 'edge[generic="yes"]',
            style: { opacity: 0.23 },
          },
          {
            selector: 'edge[excluded="yes"]',
            style: { 'line-style': 'dashed', opacity: 0.55 },
          },
          {
            selector: 'edge.incident',
            style: {
              opacity: 1,
              width: 2.2,
              'line-color': '#dfca98',
              'target-arrow-color': '#dfca98',
            },
          },
          {
            selector: '.deemphasized',
            style: { opacity: 0.15 },
          },
          {
            selector: 'edge:selected',
            style: {
              'line-color': '#e2cf9e',
              'target-arrow-color': '#e2cf9e',
              width: 2.5,
            },
          },
        ],
        minZoom: 0.15,
        maxZoom: 3,
        layout: {
          name: 'preset',
          fit: false,
        },
      })
      instance.current = cy
      cy.fit(undefined, 30)
      if (cy.zoom() < 0.72) {
        cy.zoom(0.72)
        cy.center()
      }
      cy.on('tap', 'node', event => onSelect(event.target.id()))
      cy.on('tap', 'edge', event => onSelect(event.target.target().id()))
      setAvailable(true)
    } catch {
      cy?.destroy()
      instance.current = null
      setAvailable(false)
    }
    return () => {
      cy?.destroy()
      instance.current = null
    }
  }, [graph, onSelect])

  useEffect(() => {
    const cy = instance.current
    if (cy) {
      cy.nodes().unselect()
      cy.edges().removeClass('incident')
      cy.elements().removeClass('deemphasized')
      if (selection) {
        const node = cy.getElementById(selection)
        const neighborhood = node.closedNeighborhood()
        cy.elements().difference(neighborhood).addClass('deemphasized')
        node.select()
        node.connectedEdges().addClass('incident')
        cy.center(node)
      }
    }
  }, [graph, selection])

  return (
    <>
      <div
        className="ci-memory-network"
        ref={element}
        role="img"
        aria-label="Directed graph of recorded HCG bindings, retained occurrences, recall and context"
      />
      {!available && (
        <p className="ci-muted">
          Interactive canvas unavailable. Inspect the same recorded links using
          the node selector below.
        </p>
      )}
      {available && (
        <div className="ci-network-tools">
          <button
            type="button"
            onClick={() => instance.current?.fit(undefined, 30)}
          >
            Fit graph
          </button>
          <button
            type="button"
            onClick={() => {
              const cy = instance.current
              if (cy)
                cy.zoom({
                  level: cy.zoom() * 1.25,
                  renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 },
                })
            }}
          >
            Zoom in
          </button>
          <button
            type="button"
            onClick={() => {
              const cy = instance.current
              if (cy)
                cy.zoom({
                  level: cy.zoom() / 1.25,
                  renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 },
                })
            }}
          >
            Zoom out
          </button>
        </div>
      )}
    </>
  )
}

export function InteractionGraph({
  client,
  scope,
  live,
  records,
  follow,
  onEvent,
}: {
  client: CognitiveInspectionClient
  scope: InspectionScope
  live: boolean
  records: ObservedRecord[]
  follow: boolean
  onEvent: (eventId: string, lifeId?: string, runId?: string | null) => boolean
}) {
  const [open, setOpen] = useState(false)
  const [showExcluded, setShowExcluded] = useState(false)
  const [selectedId, setSelectedId] = useState<string>()
  const [notice, setNotice] = useState('')
  const enabled = live && !!(scope.lifeId || scope.conversationId)
  const query = useInfiniteQuery({
    queryKey: ['cognition', 'interactions', scope],
    queryFn: ({ pageParam }) => client.interactions(scope, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page, pages) =>
      pages.length < MAX_PAGES ? (page.nextCursor ?? undefined) : undefined,
    enabled: open && enabled,
    retry: false,
    refetchOnMount: follow,
    refetchOnWindowFocus: follow,
    refetchOnReconnect: follow,
    refetchInterval: q =>
      follow &&
      open &&
      q.state.data?.pages.length === 1 &&
      !q.state.data.pages[0].nextCursor
        ? 10_000
        : false,
  })
  const captured = useMemo(
    () => (live ? [] : records.filter(isInteractionRecord)),
    [records, live]
  )
  const loaded = useMemo(
    () =>
      live
        ? orderedRecords(
            query.data?.pages.flatMap(page =>
              (page.records ?? []).map(record => ({ owner: 'sophia', record }))
            ) ?? []
          )
        : captured.slice(0, MAX_CAPTURE_RECORDS),
    [live, query.data, captured]
  )
  const graph = useMemo(
    () => buildInteractionGraph(loaded, showExcluded),
    [loaded, showExcluded]
  )
  const selected = graph.nodes.find(node => node.id === selectedId)
  const incident = selected
    ? graph.edges.filter(
        edge => edge.source === selected.id || edge.target === selected.id
      )
    : []
  const pages = query.data?.pages ?? []
  const last = pages[pages.length - 1]
  const reasons = [...new Set(pages.map(page => page.reason).filter(Boolean))]
  const partial = pages.some(page => page.availability !== 'available')
  return (
    <section
      className="ci-memory-graph"
      aria-label="Associative memory interaction graph"
    >
      <div className="ci-panel-title">
        <div>
          <h2>HCG and associative memory</h2>
          <p className="ci-muted">
            Actual graph bindings, retained occurrences, recalled evidence and
            their recorded passage into context.
          </p>
        </div>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(value => !value)}
        >
          {open ? 'Close graph' : 'Open graph'}
        </button>
      </div>
      {open && (
        <>
          {live && !enabled ? (
            <p className="ci-muted">
              Choose a life or conversation to browse its retained interaction
              graph.
            </p>
          ) : (
            <>
              {query.isError && live && (
                <p className="ci-warning" role="status">
                  Interaction evidence unavailable.{' '}
                  {query.error instanceof Error
                    ? query.error.message
                    : 'Request failed'}
                </p>
              )}
              {query.isPending && enabled && (
                <p className="ci-muted">Reading retained interactions…</p>
              )}
              <div className="ci-network-coverage">
                <span>
                  {live ? 'Loaded owner evidence' : 'Attached capture only'} ·{' '}
                  {loaded.length} interaction records
                </span>
                <span>
                  {graph.nodes.length} graph identities · {graph.edges.length}{' '}
                  recorded links
                </span>
                {live && last?.highWatermark != null && (
                  <span>Through admission #{last.highWatermark}</span>
                )}
                {live && partial && (
                  <span className="ci-warning">
                    Partial or unavailable evidence
                  </span>
                )}
                {reasons.map(reason => (
                  <span className="ci-muted" key={reason}>
                    {reason}
                  </span>
                ))}
                {!live && captured.length > loaded.length && (
                  <span className="ci-warning">
                    Graph source limited to the first {loaded.length} of{' '}
                    {captured.length} captured interactions. Narrow the scope.
                  </span>
                )}
                {live && last?.nextCursor && !query.hasNextPage && (
                  <span className="ci-warning">
                    Loaded-page limit reached. Narrow the scope.
                  </span>
                )}
                {graph.truncated && (
                  <span className="ci-warning">
                    Graph rendering limit reached. Some loaded identities or
                    links are omitted.
                  </span>
                )}
              </div>
              <div className="ci-network-toolbar">
                <label>
                  <input
                    type="checkbox"
                    checked={showExcluded}
                    onChange={event => setShowExcluded(event.target.checked)}
                  />{' '}
                  Include rejected and unassessed recalled occurrences
                </label>
                {live && enabled && (
                  <>
                    <button
                      type="button"
                      disabled={query.isFetching}
                      onClick={() => void query.refetch()}
                    >
                      Refresh interactions
                    </button>
                    {query.hasNextPage && (
                      <button
                        type="button"
                        disabled={query.isFetching}
                        onClick={() => void query.fetchNextPage()}
                      >
                        Load more interactions
                      </button>
                    )}
                  </>
                )}
              </div>
              {graph.queries > 0 && (
                <p className="ci-muted">
                  Per-candidate evidence recorded for {graph.capturedCandidates}{' '}
                  of {graph.queries} loaded association queries.
                  {graph.truncatedCandidates > 0
                    ? ` ${graph.truncatedCandidates} queries have truncated evidence.`
                    : ''}{' '}
                  {graph.truncatedExtras > 0 &&
                    `${graph.truncatedExtras} candidates have truncated extra bindings. `}
                  Scores are shown for individual links only when the owner
                  recorded them.
                </p>
              )}
              {graph.nodes.length ? (
                <>
                  <div
                    className="ci-network-legend"
                    aria-label="Graph identity types"
                  >
                    {Object.entries(kindLabels).map(([kind, label]) => (
                      <span key={kind}>
                        <i
                          style={{
                            backgroundColor:
                              colors[kind as InteractionNodeKind],
                          }}
                        />
                        {label}
                      </span>
                    ))}
                  </div>
                  <NetworkCanvas
                    graph={graph}
                    onSelect={setSelectedId}
                    selection={selected?.id}
                  />
                  <label className="ci-network-picker">
                    Inspect a graph identity
                    <select
                      aria-label="Inspect a graph identity"
                      value={selected?.id ?? ''}
                      onChange={event => {
                        setSelectedId(event.target.value || undefined)
                        setNotice('')
                      }}
                    >
                      <option value="">Choose a node</option>
                      {graph.nodes.map(node => (
                        <option key={node.id} value={node.id}>
                          {kindLabels[node.kind]} · {node.label} ·{' '}
                          {node.identity.slice(0, 18)}
                          {node.sequence == null ? '' : ` · #${node.sequence}`}
                          {node.lifeId ? ` · ${node.lifeId}` : ''}
                          {node.runId ? ` · ${node.runId.slice(0, 10)}` : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                  {selected && (
                    <div className="ci-network-detail">
                      <div>
                        <h3>{selected.label}</h3>
                        <span className="ci-muted">
                          {kindLabels[selected.kind]} ·{' '}
                          {selected.recorded
                            ? 'Recorded identity'
                            : 'Referenced identity; detailed record not loaded'}
                        </span>
                        <dl className="ci-network-identity">
                          <dt>Identity</dt>
                          <dd>
                            <code>{selected.identity}</code>
                          </dd>
                          <dt>Life</dt>
                          <dd>{selected.lifeId ?? 'Not recorded'}</dd>
                          {selected.runId && (
                            <>
                              <dt>Run</dt>
                              <dd>{selected.runId}</dd>
                            </>
                          )}
                          {selected.sequence != null && (
                            <>
                              <dt>Sequence</dt>
                              <dd>{selected.sequence}</dd>
                            </>
                          )}
                          {selected.outcome && (
                            <>
                              <dt>Outcome</dt>
                              <dd>{selected.outcome}</dd>
                            </>
                          )}
                          {selected.vectorDigest && (
                            <>
                              <dt>Vector digest</dt>
                              <dd>
                                <code>{selected.vectorDigest}</code>
                              </dd>
                            </>
                          )}
                          {selected.representation && (
                            <>
                              <dt>Representation</dt>
                              <dd>{selected.representation}</dd>
                            </>
                          )}
                        </dl>
                        <div className="ci-network-tools">
                          {selected.graphId && selected.kind !== 'hcg-edge' && (
                            <Link
                              className="ci-reference-link"
                              target="_blank"
                              rel="noopener noreferrer"
                              to={`/explorer?${new URLSearchParams({ node: selected.graphId, inspection: '1' })}`}
                            >
                              Open HCG neighborhood
                            </Link>
                          )}
                          {selected.eventId && selected.owner === 'sophia' && (
                            <button
                              type="button"
                              disabled={!selected.lifeId && !selected.recorded}
                              title={
                                !selected.lifeId && !selected.recorded
                                  ? 'Referenced life identity was not recorded'
                                  : undefined
                              }
                              onClick={() => {
                                if (
                                  !onEvent(
                                    selected.eventId!,
                                    selected.lifeId,
                                    selected.runId ?? null
                                  )
                                )
                                  setNotice(
                                    'This reference could not be resolved uniquely in the current scope.'
                                  )
                                else setNotice('')
                              }}
                            >
                              Inspect occurrence
                            </button>
                          )}
                        </div>
                        {notice && (
                          <p className="ci-muted" role="status">
                            {notice}
                          </p>
                        )}
                      </div>
                      <div>
                        <h4>Recorded relationships</h4>
                        {incident.length ? (
                          <ul className="ci-network-relations">
                            {incident.map(edge => {
                              const outgoing = edge.source === selected.id
                              const other = graph.nodes.find(
                                node =>
                                  node.id ===
                                  (outgoing ? edge.target : edge.source)
                              )
                              if (!other) return null
                              return (
                                <li key={edge.id}>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedId(other.id)
                                      setNotice('')
                                    }}
                                  >
                                    {outgoing ? '→' : '←'} {other.label}
                                  </button>
                                  <span>
                                    {edge.label}
                                    {edge.score != null
                                      ? ` · score ${edge.score}`
                                      : ''}
                                  </span>
                                  {edge.reason && <small>{edge.reason}</small>}
                                </li>
                              )
                            })}
                          </ul>
                        ) : (
                          <p className="ci-muted">
                            No other linked identity loaded for this node.
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                  <p className="ci-muted">
                    Arrows represent recorded references. Multiple relations
                    between the same identities share an arrow. Select an
                    identity to inspect its complete loaded relationship list.
                    Nodes are grouped by evidence type and carry no measured
                    vector distance or causal weight.
                  </p>
                </>
              ) : (
                <p className="ci-muted">
                  No typed interaction identities in the currently loaded
                  evidence. Additional pages or attached records may contain
                  them.
                </p>
              )}
            </>
          )}
        </>
      )}
    </section>
  )
}
