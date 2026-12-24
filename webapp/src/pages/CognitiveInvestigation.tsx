import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  skipToken,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import type { InspectionPage } from '@logos/sophia-sdk'
import {
  InspectionEvidence,
  ReadbackEvidence,
} from '../components/cognition/InspectionEvidence'
import { RecordedControls } from '../components/cognition/RecordedControls'
import { InspectionTimeline } from '../components/cognition/InspectionTimeline'
import {
  LiveScopeBrowser,
  RecordedScopeBrowser,
} from '../components/cognition/ScopeBrowser'
import { InteractionGraph } from '../components/cognition/InteractionGraph'
import { VectorEvidence } from '../components/cognition/VectorEvidence'
import {
  CognitiveInspectionClient,
  createCognitiveInspectionClient,
  importRecordedInvestigation,
  inspectionRecordKey,
  isInspectionOwner,
  orderedRecords,
  recordsForCase,
  recordedReadback,
  type InspectionOwner,
  type InspectionScope,
  type ObservedRecord,
  type RecordedInvestigation,
} from '../lib/cognitive-inspection'
import {
  changeParams,
  combineRecorded,
  resolveRecordReference,
  recordedIdentity,
  recordTarget,
  targetForRecord,
  targetParams,
  RECORDED_INVESTIGATIONS_KEY,
  type RecordedInvestigations,
} from '../lib/investigation-navigation'
import {
  INSPECTION_LANES,
  inspectionLane,
  recordedContextGeneration,
} from '../lib/inspection-lanes'
import {
  inRecordedScope,
  readRecordedScope,
  recordedScopeParams,
  type RecordedScope,
} from '../lib/recorded-scope-browser'
import './CognitiveInvestigation.css'

const MAX_LIVE_PAGES = 20

function errorText(error: unknown) {
  return error instanceof Error ? error.message : 'Request failed'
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
    refetchOnMount: follow,
    refetchOnWindowFocus: follow,
    refetchOnReconnect: follow,
    retryOnMount: follow,
    refetchInterval: query =>
      follow &&
      (!query.state.data ||
        (query.state.data.pages.length === 1 &&
          !query.state.data.pages[0].nextCursor))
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
  const activeSearch = useRef<string | null>(null)
  useEffect(() => {
    activeSearch.current = params.toString()
    return () => {
      activeSearch.current = null
    }
  }, [params])
  const queryClient = useQueryClient()
  const imports = useQuery<RecordedInvestigations>({
    queryKey: RECORDED_INVESTIGATIONS_KEY,
    queryFn: skipToken,
    gcTime: Infinity,
  })
  const loadedRuns = imports.data ?? new Map<string, RecordedInvestigation>()
  const mode = params.get('source') === 'recorded' ? 'recorded' : 'live'
  const follow = params.get('follow') === '1'
  const runId = params.get('run_id') ?? ''
  const recorded = loadedRuns.get(runId)
  const caseId = params.get('case_id') ?? ''
  const target = recordTarget(params, mode)
  const stageFilter = params.get('stage') ?? ''
  const ownerFilter = params.get('owner') ?? ''
  const updateParams = (changes: Parameters<typeof changeParams>[1]) =>
    setParams(previous => changeParams(previous, changes))
  const scope = useMemo(
    () => ({
      lifeId: params.get('life_id') || undefined,
      conversationId: params.get('conversation_id') || undefined,
      requestId: params.get('request_id') || undefined,
    }),
    [params]
  )
  const capturedScope = useMemo(() => readRecordedScope(params), [params])
  const [importError, setImportError] = useState('')
  const [importing, setImporting] = useState(false)
  const [manualScopeOpen, setManualScopeOpen] = useState(false)
  const live = mode === 'live'
  const sophiaEnabled =
    live &&
    !!(
      scope.conversationId ||
      scope.requestId ||
      target ||
      params.get('live_timeline') === '1'
    )
  const hermesEnabled = live && !!(scope.conversationId || scope.requestId)
  const sophia = useTimeline(client, 'sophia', scope, sophiaEnabled, follow)
  const hermes = useTimeline(client, 'hermes', scope, hermesEnabled, follow)
  const records = useMemo(() => {
    if (!live) return recorded?.records ?? []
    return orderedRecords([
      ...(sophiaEnabled
        ? (sophia.data?.pages.flatMap(page =>
            (page.records ?? []).map(record => ({
              owner: 'sophia' as const,
              record,
            }))
          ) ?? [])
        : []),
      ...(hermesEnabled
        ? (hermes.data?.pages.flatMap(page =>
            (page.records ?? []).map(record => ({
              owner: 'hermes' as const,
              record,
            }))
          ) ?? [])
        : []),
    ])
  }, [live, recorded, sophia.data, sophiaEnabled, hermes.data, hermesEnabled])
  const caseRecords = useMemo(
    () =>
      live
        ? records
        : recordsForCase(records, caseId).filter(item =>
            inRecordedScope(item, capturedScope)
          ),
    [records, live, caseId, capturedScope]
  )
  const visibleRecords = caseRecords.filter(
    item =>
      (!stageFilter || inspectionLane(item.record) === stageFilter) &&
      (!ownerFilter || item.record.producer === ownerFilter)
  )
  const matchingTargets = records.filter(
    item =>
      target &&
      item.owner === target.owner &&
      item.record.recordId === target.recordId &&
      (item.record.correlation.lifeId ?? undefined) === target.lifeId &&
      (target.runId === undefined ||
        (item.record.correlation.runId ?? null) === target.runId)
  )
  const selected = matchingTargets.length === 1 ? matchingTargets[0] : undefined
  const selectedKey = selected ? inspectionRecordKey(selected) : null
  const detail = useQuery({
    queryKey: ['cognition', 'event', target],
    queryFn: () => {
      if (!target || !isInspectionOwner(target.owner))
        throw new Error('No connected inspection owner for this record.')
      return selected
        ? client.event(selected)
        : client.eventById(target.owner, target.recordId, target.lifeId)
    },
    enabled: live && !!target && matchingTargets.length < 2,
    retry: false,
    refetchOnMount: follow,
    refetchOnWindowFocus: follow,
    refetchOnReconnect: follow,
    retryOnMount: follow,
    refetchInterval: follow && live ? 5000 : false,
  })
  const event = live ? (detail.data ?? selected?.record) : selected?.record
  const generation = event && recordedContextGeneration(event)
  const generationRecords = generation
    ? records.filter(
        item =>
          recordedContextGeneration(item.record) === generation &&
          item.record.correlation.conversationId ===
            event?.correlation.conversationId &&
          (item.record.correlation.runId ?? null) ===
            (event?.correlation.runId ?? null) &&
          !(
            item.record.recordId === event?.recordId &&
            item.owner === event?.producer
          )
      )
    : []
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
            item.record.correlation.lifeId === event?.correlation.lifeId &&
            (item.record.correlation.runId ?? null) ===
              (event?.correlation.runId ?? null)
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
    : recorded && selected && recordedReadback(recorded, selected)
  const vectorRecord =
    receipt ??
    (event?.producer === 'sophia' &&
    event.references?.some(ref => ref.kind === 'retained_whole')
      ? event
      : undefined)
  function select(item: ObservedRecord) {
    updateParams(targetParams(mode, targetForRecord(item)))
  }
  function followReference(
    id: string,
    lifeId?: string,
    owner?: InspectionOwner
  ) {
    const resolved = resolveRecordReference(records, id, lifeId, owner)
    if (resolved.status === 'found') {
      select(resolved.item)
      return true
    }
    if (!live || resolved.status === 'ambiguous') return false
    // These exact record namespaces are emitted by Sophia's inspection API.
    const knownOwner =
      owner ??
      (['graph-step:', 'delivery-stage:', 'operation-stage:'].some(prefix =>
        id.startsWith(prefix)
      )
        ? 'sophia'
        : undefined)
    if (!knownOwner) return false
    updateParams(
      targetParams('live', {
        owner: knownOwner,
        recordId: id,
        lifeId: lifeId ?? (knownOwner === 'sophia' ? scope.lifeId : undefined),
      })
    )
    return true
  }
  function apply(scope: InspectionScope) {
    updateParams({
      life_id: scope.lifeId,
      conversation_id: scope.conversationId,
      request_id: scope.requestId,
      live_timeline: undefined,
      ...targetParams('live'),
    })
  }
  function applyRecorded(scope: RecordedScope) {
    updateParams({ ...recordedScopeParams(scope), ...targetParams('recorded') })
  }
  function browseSelectedTurn() {
    const c = event?.correlation
    if (!c?.conversationId || !c.requestId) return
    if (live) {
      updateParams({
        life_id: c.lifeId ?? undefined,
        conversation_id: c.conversationId,
        request_id: c.requestId,
        live_timeline: undefined,
        stage: undefined,
        owner: undefined,
      })
    } else {
      updateParams({
        ...recordedScopeParams({
          runId: c.runId ?? null,
          lifeId: c.lifeId ?? null,
          conversationId: c.conversationId,
          requestId: c.requestId,
        }),
        case_id: undefined,
        stage: undefined,
        owner: undefined,
      })
    }
  }
  function chooseRun(id: string) {
    updateParams({
      source: 'recorded',
      run_id: id || undefined,
      case_id: undefined,
      ...recordedScopeParams(),
      ...targetParams('recorded'),
    })
  }
  async function loadFiles(files: File[]) {
    if (!files.length) return
    const startingSearch = params.toString()
    setImporting(true)
    setImportError('')
    try {
      const value = await importRecordedInvestigation(files)
      const id = recordedIdentity(value)
      queryClient.setQueryData<RecordedInvestigations>(
        RECORDED_INVESTIGATIONS_KEY,
        previous =>
          new Map([
            ...(previous ?? []),
            [id, combineRecorded(previous?.get(id), value)],
          ])
      )
      // A completed local read may be retained after navigation without taking
      // the user away from the route they opened while it was in progress.
      if (activeSearch.current !== startingSearch) return
      if (id === runId) {
        updateParams({ source: 'recorded' })
      } else if (runId && !recorded) {
        setImportError(
          `The linked run is ${runId}; the selected artifacts identify ${id}. Choose the loaded run to inspect it.`
        )
      } else {
        chooseRun(id)
      }
    } catch (error) {
      if (activeSearch.current === startingSearch)
        setImportError(errorText(error))
    } finally {
      if (activeSearch.current !== null) setImporting(false)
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
            onClick={() => updateParams({ source: undefined })}
          >
            Live
          </button>
          <button
            aria-pressed={!live}
            onClick={() => updateParams({ source: 'recorded' })}
          >
            Recorded
          </button>
        </div>
      </header>
      {live && (
        <LiveScopeBrowser
          client={client}
          scope={scope}
          onApply={apply}
          follow={follow}
          records={records}
        />
      )}
      {live ? (
        <section className="ci-controls">
          <details
            className="ci-scope-breakdown"
            open={manualScopeOpen}
            onToggle={event => setManualScopeOpen(event.currentTarget.open)}
          >
            <summary>Enter exact scope IDs</summary>
            {manualScopeOpen && (
              <ScopePicker
                key={JSON.stringify(scope)}
                client={client}
                scope={scope}
                onApply={apply}
              />
            )}
          </details>
          <div className="ci-owner-grid">
            <OwnerStatus
              owner="sophia"
              enabled={sophiaEnabled}
              query={sophia}
            />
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
                void queryClient.invalidateQueries({
                  queryKey: ['cognition', 'browse'],
                })
                if (sophiaEnabled) void sophia.refetch()
                if (hermesEnabled) void hermes.refetch()
                if (target) void detail.refetch()
              }}
            >
              Refresh evidence
            </button>
            <label>
              <input
                type="checkbox"
                checked={follow}
                onChange={e =>
                  updateParams({ follow: e.target.checked ? '1' : undefined })
                }
              />{' '}
              Follow live
            </label>
            {!follow && (
              <small className="ci-muted">
                Paused. Refresh manually to advance the loaded scope.
              </small>
            )}
            {!scope.conversationId && !scope.requestId && (
              <button
                type="button"
                onClick={() =>
                  updateParams({
                    live_timeline:
                      params.get('live_timeline') === '1' ? undefined : '1',
                  })
                }
              >
                {params.get('live_timeline') === '1'
                  ? 'Hide lifetime timeline'
                  : 'Browse lifetime events'}
              </button>
            )}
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
          {loadedRuns.size > 0 && (
            <div className="ci-toolbar ci-run-picker">
              <label>
                Loaded run
                <select
                  aria-label="Loaded run"
                  value={runId}
                  onChange={e => chooseRun(e.target.value)}
                >
                  {!recorded && (
                    <option value={runId}>
                      {runId || 'Choose a loaded run'} (not loaded)
                    </option>
                  )}
                  {[...loadedRuns].map(([id, value]) => (
                    <option key={id} value={id}>
                      {value.run?.manifest.profile ?? 'Recorded capture'} · {id}
                    </option>
                  ))}
                </select>
              </label>
              {recorded && (
                <button
                  type="button"
                  onClick={() => {
                    queryClient.setQueryData<RecordedInvestigations>(
                      RECORDED_INVESTIGATIONS_KEY,
                      previous => {
                        const next = new Map(previous)
                        next.delete(runId)
                        return next
                      }
                    )
                    chooseRun('')
                  }}
                >
                  Forget loaded run
                </button>
              )}
            </div>
          )}
          {runId && !recorded && (
            <p className="ci-warning">
              Linked run {runId} is not loaded in this tab. Reattach its
              recorded artifacts to restore the selection if it has a canonical
              run identity.
            </p>
          )}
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
              setCaseId={id =>
                updateParams({
                  case_id: id || undefined,
                  ...targetParams('recorded'),
                })
              }
              select={select}
            />
          )}
          <p className="ci-muted">
            Recorded artifacts remain in this tab while navigating. For a run
            with a canonical ID, reattach its artifacts after a reload to
            restore the linked selection. Mixed or unidentified captures have a
            tab-local identity. Live diagnostic APIs are not queried in recorded
            mode.
          </p>
        </section>
      )}
      {!live && recorded && (
        <RecordedScopeBrowser
          key={runId}
          records={records}
          scope={capturedScope}
          onApply={applyRecorded}
        />
      )}
      {(live || recorded) && (
        <InteractionGraph
          client={client}
          scope={scope}
          live={live}
          records={caseRecords}
          follow={follow}
          onEvent={(
            eventId: string,
            lifeId?: string,
            exactRunId?: string | null
          ) => {
            if (live) return followReference(eventId, lifeId, 'sophia')
            const resolved = resolveRecordReference(
              exactRunId === undefined
                ? caseRecords
                : records.filter(
                    item =>
                      (item.record.correlation.runId ?? null) === exactRunId
                  ),
              eventId,
              lifeId,
              'sophia'
            )
            if (resolved.status !== 'found') return false
            select(resolved.item)
            return true
          }}
        />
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
          <div className="ci-timeline-filters">
            <label>
              Producer
              <select
                aria-label="Producer"
                value={ownerFilter}
                onChange={e =>
                  updateParams({ owner: e.target.value || undefined })
                }
              >
                <option value="">All loaded producers</option>
                {[
                  ...new Set([
                    'sophia',
                    'hermes',
                    ...caseRecords.map(item => item.record.producer),
                  ]),
                ].map(owner => (
                  <option key={owner} value={owner}>
                    {owner}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Stage
              <select
                aria-label="Stage"
                value={stageFilter}
                onChange={e =>
                  updateParams({ stage: e.target.value || undefined })
                }
              >
                <option value="">All stages</option>
                {INSPECTION_LANES.map(lane => (
                  <option key={lane.id} value={lane.id}>
                    {lane.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="ci-lane-coverage" aria-label="Loaded stage coverage">
            {INSPECTION_LANES.map(lane => {
              const count = caseRecords.filter(
                item => inspectionLane(item.record) === lane.id
              ).length
              return (
                <span key={lane.id}>
                  {lane.label} ·{' '}
                  {count ? `${count} records` : 'No records loaded'}
                </span>
              )
            })}
          </div>
          <p className="ci-muted">
            Stage coverage reflects loaded producer records. Connected
            inspection interfaces cover Sophia and Hermes. Recorded captures can
            identify additional producers; empty lanes have unknown activity.
          </p>
          {!live && recorded && records.length === 0 && (
            <p className="ci-warning">
              No producer timeline is attached for this run. Case results and
              available source references appear above; chronological events
              require an inspection artifact.
            </p>
          )}
          {selected && !visibleRecords.includes(selected) && (
            <div className="ci-toolbar">
              <small>
                The selected event is outside the displayed filters.
              </small>
              <button
                type="button"
                onClick={() =>
                  updateParams({
                    stage: undefined,
                    owner: undefined,
                    ...(!live && {
                      case_id: undefined,
                      ...recordedScopeParams(),
                    }),
                  })
                }
              >
                Show selected event
              </button>
            </div>
          )}
          {!!caseId && !live && (
            <p className="ci-muted">
              Selected case is highlighted. Case and captured-scope filters both
              apply.
            </p>
          )}
          <InspectionTimeline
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
              {target
                ? matchingTargets.length > 1
                  ? 'The linked identity occurs in multiple captured runs. Select the precise timeline record.'
                  : !live
                    ? 'Linked recorded event is outside the loaded evidence. Attach the matching run artifacts.'
                    : detail.isError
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
              {event.correlation.conversationId &&
                event.correlation.requestId && (
                  <button type="button" onClick={browseSelectedTurn}>
                    Browse this turn
                  </button>
                )}
              {generation && (
                <section className="ci-detail-section">
                  <h4>Other records with the same context generation</h4>
                  {generationRecords.length ? (
                    <ul className="ci-reference-list">
                      {generationRecords.map(item => (
                        <li key={inspectionRecordKey(item)}>
                          <button
                            type="button"
                            className="ci-inline-link"
                            onClick={() => select(item)}
                          >
                            {item.record.producer} · {item.record.detail.kind} ·{' '}
                            {item.record.outcome}
                          </button>
                          <code>{item.record.recordId}</code>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="ci-muted">
                      No other matching generation records loaded.
                    </p>
                  )}
                </section>
              )}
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
              {vectorRecord && (
                <VectorEvidence
                  key={inspectionRecordKey({
                    owner: 'sophia',
                    record: vectorRecord,
                  })}
                  client={client}
                  record={vectorRecord}
                  live={live}
                />
              )}
            </>
          )}
        </aside>
      </div>
    </div>
  )
}
