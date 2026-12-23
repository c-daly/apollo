import { useMemo, useState, type FormEvent } from 'react'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import type { InspectionRecord, InspectionPage } from '@logos/sophia-sdk'
import {
  InspectionEvidence,
  ReadbackEvidence,
} from '../components/cognition/InspectionEvidence'
import {
  CognitiveInspectionClient,
  createCognitiveInspectionClient,
  importRecordedInvestigation,
  inspectionRecordKey,
  orderedRecords,
  recordTime,
  type InspectionOwner,
  type InspectionScope,
  type ObservedRecord,
  type RecordedInvestigation,
} from '../lib/cognitive-inspection'
import './CognitiveInvestigation.css'

const MAX_LIVE_PAGES = 20

const LANES = [
  'Delivery',
  'Experience',
  'HCG / bindings',
  'Association',
  'Context',
  'Body / maintenance',
]

function lane(record: InspectionRecord) {
  switch (record.detail.kind) {
    case 'delivery':
      return 0
    case 'graph':
    case 'binding':
      return 2
    case 'association':
      return 3
    case 'context':
      return 4
    case 'body':
    case 'maintenance':
      return 5
    case 'receipt':
      if (
        ['graph_annotation', 'graph_bound_annotation'].includes(
          record.detail.role ?? ''
        )
      )
        return 2
      if (record.detail.role === 'association_query') return 3
      return 1
    default:
      return 1
  }
}

function displayKind(record: InspectionRecord) {
  return record.detail.kind === 'receipt'
    ? record.detail.role || 'receipt'
    : record.detail.kind
}

function errorText(error: unknown) {
  return error instanceof Error ? error.message : 'Request failed'
}

function Timeline({
  records,
  selected,
  select,
  caseId,
}: {
  records: ObservedRecord[]
  selected: string | null
  select: (item: ObservedRecord) => void
  caseId: string
}) {
  return (
    <div className="ci-timeline" aria-label="Cognitive events timeline">
      <div className="ci-lane-head">
        <span>Time / sequence</span>
        {LANES.map(name => (
          <span key={name}>{name}</span>
        ))}
      </div>
      {records.length === 0 && (
        <p className="ci-empty">No recorded events in the loaded scope.</p>
      )}
      {records.map(item => {
        const record = item.record
        const key = inspectionRecordKey(item)
        const time = recordTime(record)
        return (
          <div
            key={key}
            className={`ci-timeline-row ${caseId && record.correlation.caseId === caseId ? 'ci-case-row' : ''}`}
          >
            <div className="ci-time">
              <time>{time.value?.toISOString().slice(11, 23) ?? '—'}</time>
              <small>{time.basis}</small>
              <small>
                {record.correlation.sequence != null &&
                  `#${record.correlation.sequence} · `}
                {item.owner}
              </small>
            </div>
            <button
              style={{ gridColumn: lane(record) + 2 }}
              type="button"
              className={`ci-event ci-lane-${lane(record)} ${key === selected ? 'ci-event-selected' : ''}`}
              aria-pressed={key === selected}
              onClick={() => select(item)}
            >
              <strong>{displayKind(record).replace(/_/g, ' ')}</strong>
              <span>{record.outcome}</span>
              {record.availability && record.availability !== 'available' && (
                <small>{record.availability}</small>
              )}
              {record.correlation.caseId && (
                <small>{record.correlation.caseId}</small>
              )}
            </button>
          </div>
        )
      })}
    </div>
  )
}

function ScopePicker({
  client,
  scope,
  onApply,
}: {
  client: CognitiveInspectionClient
  scope: InspectionScope
  onApply: (s: InspectionScope) => void
}) {
  const [draft, setDraft] = useState(scope)
  const lives = useQuery({
    queryKey: ['cognition', 'scopes', 'life'],
    queryFn: () => client.scopes('life', {}),
    retry: false,
  })
  const conversations = useQuery({
    queryKey: ['cognition', 'scopes', 'conversation', scope.lifeId],
    queryFn: () => client.scopes('conversation', { lifeId: scope.lifeId }),
    retry: false,
  })
  const requests = useQuery({
    queryKey: [
      'cognition',
      'scopes',
      'request',
      scope.lifeId,
      scope.conversationId,
    ],
    queryFn: () => client.scopes('request', scope),
    enabled: !!scope.conversationId,
    retry: false,
  })
  function apply(e: FormEvent) {
    e.preventDefault()
    onApply({
      lifeId: draft.lifeId?.trim() || undefined,
      conversationId: draft.conversationId?.trim() || undefined,
      requestId: draft.requestId?.trim() || undefined,
    })
  }
  const fields = [
    {
      key: 'lifeId' as const,
      label: 'Life',
      placeholder: 'Current life',
      query: lives,
    },
    {
      key: 'conversationId' as const,
      label: 'Conversation',
      placeholder: 'All conversations in life',
      query: conversations,
    },
    {
      key: 'requestId' as const,
      label: 'Request',
      placeholder: 'All requests in scope',
      query: requests,
    },
  ]
  return (
    <form onSubmit={apply} className="ci-scope">
      {fields.map(({ key, label, placeholder, query }) => (
        <label key={key}>
          {label}
          <input
            list={`ci-${key}`}
            value={draft[key] ?? ''}
            placeholder={placeholder}
            onChange={e =>
              setDraft(previous => ({ ...previous, [key]: e.target.value }))
            }
          />
          <datalist id={`ci-${key}`}>
            {query.data?.scopes?.map(entry => (
              <option key={entry.id} value={entry.id}>
                {entry.label}
              </option>
            ))}
          </datalist>
          {query.isError && (
            <small className="ci-muted">
              Discovery unavailable. Enter an ID.
            </small>
          )}
          {query.data?.nextCursor && (
            <small className="ci-muted">
              First page shown. Other IDs may be entered.
            </small>
          )}
          {query.data?.availability &&
            query.data.availability !== 'available' && (
              <small className="ci-muted">
                {query.data.availability} · {query.data.reason}
              </small>
            )}
        </label>
      ))}
      <button type="submit">Apply scope</button>
    </form>
  )
}

function useTimeline(
  client: CognitiveInspectionClient,
  owner: InspectionOwner,
  scope: InspectionScope,
  enabled: boolean,
  follow: boolean
) {
  return useInfiniteQuery({
    queryKey: ['cognition', 'timeline', owner, scope],
    queryFn: ({ pageParam }) => client.timeline(owner, scope, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page, pages) =>
      pages.length < MAX_LIVE_PAGES
        ? (page.nextCursor ?? undefined)
        : undefined,
    enabled,
    retry: false,
    refetchInterval: query =>
      follow &&
      query.state.data?.pages.length === 1 &&
      !query.state.data.pages[0].nextCursor
        ? 5000
        : false,
  })
}

function OwnerStatus({
  owner,
  enabled,
  query,
}: {
  owner: InspectionOwner
  enabled: boolean
  query: ReturnType<typeof useTimeline>
}) {
  const pages = query.data?.pages ?? []
  const records = new Set(
    pages.flatMap(page =>
      (page.records ?? []).map(record => inspectionRecordKey({ owner, record }))
    )
  ).size
  const page = pages[pages.length - 1] as InspectionPage | undefined
  const availability = pages.some(page => page.availability === 'partial')
    ? 'partial'
    : (page?.availability ?? 'unrecorded')
  const reasons = [...new Set(pages.map(page => page.reason).filter(Boolean))]
  return (
    <div className="ci-owner-status">
      <strong>{owner === 'sophia' ? 'Sophia' : 'Hermes'}</strong>
      {!enabled ? (
        <span className="ci-muted">Choose a conversation or request</span>
      ) : query.isError ? (
        <span className="ci-status ci-status-unavailable">
          Unavailable · {errorText(query.error)}
          {records ? ` · ${records} previously loaded` : ''}
        </span>
      ) : query.isPending ? (
        <span>Loading…</span>
      ) : (
        <>
          <span className={`ci-status ci-status-${availability}`}>
            {availability} · {records} records
            {page?.highWatermark != null &&
              ` · high watermark ${page.highWatermark}`}
          </span>
          {reasons.map(reason => (
            <small key={reason}>{reason}</small>
          ))}
        </>
      )}
      {enabled && page?.nextCursor && !query.hasNextPage && (
        <small>
          Loaded page limit reached. Narrow the scope to inspect more history.
        </small>
      )}
      {enabled && query.hasNextPage && (
        <button
          type="button"
          disabled={query.isFetching}
          onClick={() => void query.fetchNextPage()}
        >
          Load next {owner} page
        </button>
      )}
    </div>
  )
}

function RecordedControls({
  value,
  caseId,
  setCaseId,
}: {
  value: RecordedInvestigation
  caseId: string
  setCaseId: (id: string) => void
}) {
  const manifest = value.run?.manifest
  const cases = [
    ...new Set([
      ...(value.run?.cases.map(result => result.caseId) ?? []),
      ...value.records.flatMap(item =>
        item.record.correlation.caseId ? [item.record.correlation.caseId] : []
      ),
    ]),
  ]
  const results =
    value.run?.cases.filter(result => result.caseId === caseId) ?? []
  return (
    <div className="ci-recorded-summary">
      <div className="ci-recorded-head">
        <div>
          <strong>{manifest?.profile ?? 'Recorded inspection'}</strong>
          <p className="ci-muted">
            Run {manifest?.runId ?? 'manifest unavailable'}
          </p>
        </div>
        <label>
          Case
          <select value={caseId} onChange={e => setCaseId(e.target.value)}>
            <option value="">All loaded cases</option>
            {cases.map(id => (
              <option key={id}>{id}</option>
            ))}
          </select>
        </label>
      </div>
      {manifest && (
        <details>
          <summary>Run provenance</summary>
          <dl className="ci-fields">
            {Object.entries(manifest.revisions ?? {}).map(([name, rev]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>
                  <code>{rev}</code>
                </dd>
              </div>
            ))}
            <div>
              <dt>Corpus</dt>
              <dd>{manifest.corpusVersion}</dd>
            </div>
            <div>
              <dt>Protocol</dt>
              <dd>{manifest.protocolVersion}</dd>
            </div>
          </dl>
        </details>
      )}
      {results.length > 0 && (
        <details open>
          <summary>Case results ({results.length})</summary>
          <div className="ci-case-results">
            {results.map((result, index) => (
              <details key={`${result.capabilityId}-${index}`}>
                <summary>
                  {result.capabilityId} · {result.intervention}{' '}
                  <span className="ci-tag">{result.outcome}</span>
                </summary>
                {result.reason && <p>{result.reason}</p>}
                <pre className="ci-material">
                  {JSON.stringify(
                    {
                      expected: result.expected,
                      observed: result.observed,
                      measurements: result.measurements,
                      evidence: result.evidence,
                    },
                    null,
                    2
                  )}
                </pre>
              </details>
            ))}
          </div>
        </details>
      )}
      <div className="ci-owner-grid">
        {(['sophia', 'hermes'] as const).map(owner => {
          const count = value.records.filter(
            item => item.owner === owner
          ).length
          return (
            <div key={owner} className="ci-owner-status">
              <strong>{owner === 'sophia' ? 'Sophia' : 'Hermes'}</strong>
              <span>
                {count ? `${count} recorded events` : 'No owner records loaded'}
              </span>
            </div>
          )
        })}
      </div>
      {value.pageStatuses.map((status, index) => (
        <p key={index} className="ci-muted">
          {status}
        </p>
      ))}
      <p className="ci-muted">Loaded files: {value.sourceNames.join(', ')}</p>
      {value.warnings.map((warning, index) => (
        <p key={index} className="ci-warning">
          {warning}
        </p>
      ))}
    </div>
  )
}

export default function CognitiveInvestigation({
  inspectionClient,
}: {
  inspectionClient?: CognitiveInspectionClient
}) {
  const client = useMemo(
    () => inspectionClient ?? createCognitiveInspectionClient(),
    [inspectionClient]
  )
  const [params, setParams] = useSearchParams()
  const scope = useMemo(
    () => ({
      lifeId: params.get('life_id') || undefined,
      conversationId: params.get('conversation_id') || undefined,
      requestId: params.get('request_id') || undefined,
    }),
    [params]
  )
  const [mode, setMode] = useState<'live' | 'recorded'>('live')
  const [follow, setFollow] = useState(false)
  const [recorded, setRecorded] = useState<RecordedInvestigation>()
  const [caseId, setCaseId] = useState('')
  const [importError, setImportError] = useState('')
  const [importing, setImporting] = useState(false)
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const [linkedTarget, setLinkedTarget] = useState<{
    owner: InspectionOwner
    recordId: string
    lifeId?: string
  }>()
  const live = mode === 'live'
  const hermesEnabled = live && !!(scope.conversationId || scope.requestId)
  const sophia = useTimeline(client, 'sophia', scope, live, follow)
  const hermes = useTimeline(client, 'hermes', scope, hermesEnabled, follow)
  const records = useMemo(() => {
    if (!live) return recorded?.records ?? []
    return orderedRecords([
      ...(sophia.data?.pages.flatMap(page =>
        (page.records ?? []).map(record => ({
          owner: 'sophia' as const,
          record,
        }))
      ) ?? []),
      ...(hermesEnabled
        ? (hermes.data?.pages.flatMap(page =>
            (page.records ?? []).map(record => ({
              owner: 'hermes' as const,
              record,
            }))
          ) ?? [])
        : []),
    ])
  }, [live, recorded, sophia.data, hermes.data, hermesEnabled])
  const visibleRecords = useMemo(() => {
    if (live || !caseId) return records
    const conversations = new Set(
      records
        .filter(item => item.record.correlation.caseId === caseId)
        .map(item => item.record.correlation.conversationId)
        .filter(Boolean)
    )
    return records.filter(
      item =>
        item.record.correlation.caseId === caseId ||
        (item.record.correlation.conversationId &&
          conversations.has(item.record.correlation.conversationId))
    )
  }, [records, live, caseId])
  const selected = records.find(
    item => inspectionRecordKey(item) === selectedKey
  )
  const detail = useQuery({
    queryKey: ['cognition', 'event', selectedKey, linkedTarget],
    queryFn: () =>
      linkedTarget
        ? client.eventById(
            linkedTarget.owner,
            linkedTarget.recordId,
            linkedTarget.lifeId
          )
        : client.event(selected!),
    enabled: live && !!(selected || linkedTarget),
    retry: false,
  })
  const event = live ? (detail.data ?? selected?.record) : selected?.record
  const receipt =
    event?.producer === 'sophia' &&
    (event.detail.kind === 'receipt' ||
      (live && event.recordId === event.correlation.eventId))
      ? event
      : records.find(
          item =>
            item.owner === 'sophia' &&
            item.record.detail.kind === 'receipt' &&
            item.record.correlation.eventId &&
            item.record.correlation.eventId === event?.correlation.eventId &&
            item.record.correlation.lifeId === event?.correlation.lifeId
        )?.record
  const readbackKey = receipt
    ? inspectionRecordKey({ owner: 'sophia', record: receipt })
    : null
  const readback = useQuery({
    queryKey: ['cognition', 'readback', readbackKey],
    queryFn: () => client.readback(receipt!),
    enabled: false,
    retry: false,
  })
  const readbackValue = live
    ? readback.data
    : recorded?.readbacks.get(readbackKey ?? '')
  function clearSelection() {
    setSelectedKey(null)
    setLinkedTarget(undefined)
  }
  function select(item: ObservedRecord) {
    setSelectedKey(inspectionRecordKey(item))
    setLinkedTarget(undefined)
  }
  function followReference(
    id: string,
    lifeId?: string,
    owner?: InspectionOwner
  ) {
    const item = records.find(
      candidate =>
        (!owner || candidate.owner === owner) &&
        (!lifeId || candidate.record.correlation.lifeId === lifeId) &&
        (candidate.record.recordId === id ||
          candidate.record.correlation.eventId === id)
    )
    if (item) {
      select(item)
      return true
    }
    if (!live || !event) return false
    setSelectedKey(null)
    setLinkedTarget({
      owner:
        owner ??
        (lifeId ||
        id.startsWith('graph-step:') ||
        id.startsWith('delivery-stage:') ||
        id.startsWith('operation-stage:')
          ? 'sophia'
          : event.producer === 'hermes'
            ? 'hermes'
            : 'sophia'),
      recordId: id,
      lifeId: lifeId ?? event.correlation.lifeId ?? undefined,
    })
    return true
  }
  function apply(scope: InspectionScope) {
    const updated = new URLSearchParams()
    if (scope.lifeId) updated.set('life_id', scope.lifeId)
    if (scope.conversationId)
      updated.set('conversation_id', scope.conversationId)
    if (scope.requestId) updated.set('request_id', scope.requestId)
    clearSelection()
    setParams(updated)
  }
  async function loadFiles(files: File[]) {
    if (!files.length) return
    setImporting(true)
    setImportError('')
    try {
      setRecorded(await importRecordedInvestigation(files))
      setCaseId('')
      clearSelection()
      setMode('recorded')
    } catch (error) {
      setImportError(errorText(error))
    } finally {
      setImporting(false)
    }
  }
  return (
    <div className="ci-page">
      <header className="ci-header">
        <div>
          <h1>Cognitive investigation</h1>
          <p>
            Inspect observed cognition across services and recorded baseline
            runs.
          </p>
        </div>
        <div className="ci-segment" aria-label="Evidence source">
          <button
            aria-pressed={live}
            onClick={() => {
              setMode('live')
              clearSelection()
            }}
          >
            Live
          </button>
          <button
            aria-pressed={!live}
            onClick={() => {
              setMode('recorded')
              clearSelection()
            }}
          >
            Recorded
          </button>
        </div>
      </header>
      {live ? (
        <section className="ci-controls">
          <ScopePicker
            key={params.toString()}
            client={client}
            scope={scope}
            onApply={apply}
          />
          <div className="ci-owner-grid">
            <OwnerStatus owner="sophia" enabled query={sophia} />
            <OwnerStatus
              owner="hermes"
              enabled={hermesEnabled}
              query={hermes}
            />
          </div>
          <div className="ci-toolbar">
            <button
              disabled={
                sophia.isFetching || (hermesEnabled && hermes.isFetching)
              }
              onClick={() => {
                void sophia.refetch()
                if (hermesEnabled) void hermes.refetch()
                if (selected || linkedTarget) void detail.refetch()
              }}
            >
              Refresh evidence
            </button>
            <label>
              <input
                type="checkbox"
                checked={follow}
                onChange={e => setFollow(e.target.checked)}
              />{' '}
              Follow live
            </label>
            {follow &&
              (sophia.hasNextPage ||
                (hermesEnabled && hermes.hasNextPage) ||
                (sophia.data?.pages.length ?? 0) > 1 ||
                (hermesEnabled && (hermes.data?.pages.length ?? 0) > 1)) && (
                <small>
                  Auto-refresh only follows complete single-page scopes. Use
                  Refresh evidence for paginated history.
                </small>
              )}
          </div>
        </section>
      ) : (
        <section className="ci-controls">
          <label className="ci-file">
            Load baseline.json, inspection.json and optional readbacks.json
            <input
              type="file"
              multiple
              accept=".json,application/json"
              disabled={importing}
              onChange={e => {
                void loadFiles(Array.from(e.target.files ?? []))
                e.target.value = ''
              }}
            />
          </label>
          {importing && <p>Reading local artifacts…</p>}
          {importError && (
            <p role="alert" className="ci-warning">
              {importError}
            </p>
          )}
          {recorded && (
            <RecordedControls
              value={recorded}
              caseId={caseId}
              setCaseId={id => {
                setCaseId(id)
                clearSelection()
              }}
            />
          )}
          <p className="ci-muted">
            Recorded evidence is loaded locally. Live diagnostic APIs are not
            queried in this mode. Artifact contents are displayed as supplied.
          </p>
        </section>
      )}
      <div className="ci-workspace">
        <section className="ci-timeline-panel">
          <div className="ci-panel-title">
            <h2>Correlated timeline</h2>
            <span>{visibleRecords.length} loaded events</span>
          </div>
          <p className="ci-muted">
            Owner-reported UTC timestamps organize the lanes. Sequence numbers
            are local to a life. Correlation establishes recorded relationships.
          </p>
          {!!caseId && !live && (
            <p className="ci-muted">
              Selected case is highlighted; recorded events from its
              conversation remain visible.
            </p>
          )}
          <Timeline
            records={visibleRecords}
            selected={selectedKey}
            select={select}
            caseId={live ? '' : caseId}
          />
        </section>
        <aside className="ci-detail-panel" aria-label="Selected event evidence">
          <div className="ci-panel-title">
            <h2>Event evidence</h2>
          </div>
          {!event ? (
            <p className="ci-empty">
              {linkedTarget
                ? detail.isError
                  ? `Referenced event unavailable · ${errorText(detail.error)}`
                  : 'Loading referenced event…'
                : 'Select an event to inspect its source evidence.'}
            </p>
          ) : (
            <>
              {live && detail.isFetching && (
                <p className="ci-muted">Loading owner detail…</p>
              )}
              {live && detail.isError && (
                <p className="ci-warning">
                  Detail unavailable · {errorText(detail.error)}. Showing loaded
                  timeline receipt.
                </p>
              )}
              <InspectionEvidence
                key={event.recordId}
                record={event}
                onEvent={followReference}
              />
              {receipt && live && (
                <button
                  disabled={readback.isFetching}
                  onClick={() => void readback.refetch()}
                >
                  Read retained material
                </button>
              )}
              {receipt && readback.isError && live && (
                <p className="ci-warning">
                  Readback unavailable · {errorText(readback.error)}
                </p>
              )}
              {receipt && !live && !readbackValue && (
                <p className="ci-muted">
                  No recorded material readback loaded for this event.
                </p>
              )}
              {readbackValue && <ReadbackEvidence readback={readbackValue} />}
            </>
          )}
        </aside>
      </div>
    </div>
  )
}
