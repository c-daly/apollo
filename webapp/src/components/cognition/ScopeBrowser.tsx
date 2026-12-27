import { useMemo, useState } from 'react'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import type { InspectionScopeSummary } from '@logos/sophia-sdk'
import type {
  BrowseKind,
  BrowseScope,
  CognitiveInspectionClient,
  InspectionScope,
  ObservedRecord,
} from '../../lib/cognitive-inspection'
import {
  groupCapturedScopes,
  inRecordedScope,
  recordedScopeKey,
  summarizeCapture,
  type CapturedSummary,
  type RecordedScope,
} from '../../lib/recorded-scope-browser'

function number(value: number) {
  return value.toLocaleString()
}

function date(value?: Date | null) {
  return value && Number.isFinite(value.getTime())
    ? value
        .toISOString()
        .replace('T', ' ')
        .replace('.000Z', ' UTC')
        .replace('Z', ' UTC')
    : undefined
}

function DateRange({
  first,
  last,
}: {
  first?: Date | null
  last?: Date | null
}) {
  const start = date(first)
  const end = date(last)
  return (
    <span>
      {start && end && start !== end
        ? `${start} → ${end}`
        : (start ?? end ?? 'Occurrence time unavailable')}
    </span>
  )
}

function CountBars({
  title,
  counts,
  empty,
}: {
  title: string
  counts?: Record<string, number> | null
  empty: string
}) {
  const values = Object.entries(counts ?? {})
    .filter(([, count]) => Number.isFinite(count) && count > 0)
    .sort(([a, ac], [b, bc]) => bc - ac || a.localeCompare(b))
  const max = Math.max(1, values[0]?.[1] ?? 0)
  return (
    <section className="ci-count-block">
      <h4>{title}</h4>
      {values.length ? (
        <ul className="ci-count-bars" aria-label={title}>
          {values.slice(0, 32).map(([name, count]) => (
            <li key={name}>
              <span>{name.replace(/_/g, ' ')}</span>
              <span className="ci-count-track" aria-hidden="true">
                <span style={{ width: `${(count / max) * 100}%` }} />
              </span>
              <strong>{number(count)}</strong>
            </li>
          ))}
        </ul>
      ) : (
        <p className="ci-muted">{empty}</p>
      )}
      {values.length > 32 && (
        <p className="ci-muted">
          Showing the 32 most frequent recorded categories.
        </p>
      )}
    </section>
  )
}

function ContextEvidenceSummary({
  records,
  title,
}: {
  records: ObservedRecord[]
  title: string
}) {
  const measured = useMemo(() => {
    const counts: Record<string, number> = Object.create(null)
    const generations = new Set<string>()
    let total = 0
    for (const item of records) {
      const { detail, producer, correlation } = item.record
      if (detail.kind !== 'context') continue
      total += 1
      const label = `${producer} · ${detail.disposition}${detail.status && detail.status !== detail.disposition ? ` · ${detail.status}` : ''}`
      counts[label] = (counts[label] ?? 0) + 1
      if (detail.generation && correlation.conversationId) {
        generations.add(
          JSON.stringify([
            correlation.runId ?? null,
            correlation.conversationId,
            detail.generation,
          ])
        )
      }
    }
    return { counts, total, generations: generations.size }
  }, [records])
  return (
    <details className="ci-scope-breakdown">
      <summary>
        {title} · {number(measured.total)} records
      </summary>
      <p className="ci-muted">
        Only the typed context records loaded in this view are counted.{' '}
        {number(measured.generations)} distinct scoped generation identifiers
        observed. Comprehensive coverage depends on connected or captured
        producer data.
      </p>
      <CountBars
        title="Observed context dispositions"
        counts={measured.counts}
        empty="No context detail records loaded."
      />
    </details>
  )
}

function Metric({
  label,
  value,
  detail,
}: {
  label: string
  value: number | string
  detail?: string
}) {
  return (
    <div className="ci-scope-metric">
      <span>{label}</span>
      <strong>{typeof value === 'number' ? number(value) : value}</strong>
      {detail && <small>{detail}</small>}
    </div>
  )
}

function ScopeSummary({
  summary,
  compact = false,
}: {
  summary: InspectionScopeSummary
  compact?: boolean
}) {
  const outcomes = Object.values(summary.associationStatusCounts ?? {}).reduce(
    (sum, count) => sum + count,
    0
  )
  const distributions = (
    <div className="ci-scope-charts">
      <CountBars
        title="Association dispositions"
        counts={summary.associationStatusCounts}
        empty={
          summary.associationQueryCount
            ? 'Outcomes were not indexed for these queries.'
            : 'No indexed association queries.'
        }
      />
      <CountBars
        title="Experience roles"
        counts={summary.roleCounts}
        empty="Role counts unavailable."
      />
      <section className="ci-count-block">
        <h4>Graph result records</h4>
        {summary.graphResultCount > 0 ? (
          <dl className="ci-graph-totals">
            <div>
              <dt>Stored node count (sum)</dt>
              <dd>{number(summary.graphStoredNodeCount)}</dd>
            </div>
            <div>
              <dt>Stored edge count (sum)</dt>
              <dd>{number(summary.graphStoredEdgeCount)}</dd>
            </div>
          </dl>
        ) : (
          <p className="ci-muted">Graph result counts were not indexed.</p>
        )}
        <p className="ci-muted">
          Counts sum indexed graph results; one graph identity may appear
          repeatedly.
        </p>
      </section>
    </div>
  )
  return (
    <div className="ci-scope-overview">
      <div className="ci-scope-metrics">
        <Metric
          label="Journal occurrences"
          value={summary.occurrenceCount}
          detail={`${number(summary.completedCount)} completed journal entries`}
        />
        <Metric label="Conversations" value={summary.conversationCount} />
        <Metric label="Requests" value={summary.requestCount} />
        <Metric
          label="Association queries"
          value={summary.associationQueryCount}
          detail={`${number(outcomes)} with indexed outcome`}
        />
        <Metric
          label="HCG annotations"
          value={summary.graphAnnotationCount}
          detail={`${number(summary.graphResultCount)} indexed graph results`}
        />
      </div>
      <div className="ci-scope-period">
        <span>
          <DateRange
            first={summary.firstOccurredAt}
            last={summary.lastOccurredAt}
          />
        </span>
        <span>
          Admission sequence {summary.firstSequence ?? '—'}–
          {summary.lastSequence ?? '—'} · snapshot through #
          {number(summary.throughSequence)}
        </span>
        <span>
          {number(summary.indexedCount)} of {number(summary.occurrenceCount)}{' '}
          entries indexed
        </span>
      </div>
      {compact ? (
        <details className="ci-scope-breakdown">
          <summary>Show role, association and graph distributions</summary>
          {distributions}
        </details>
      ) : (
        distributions
      )}
      <details className="ci-scope-breakdown">
        <summary>Experience kind and source</summary>
        <div className="ci-scope-charts">
          <CountBars
            title="Experience kinds"
            counts={summary.experienceKindCounts}
            empty="Kind counts unavailable."
          />
          <CountBars
            title="Sources"
            counts={summary.sourceCounts}
            empty="Source counts unavailable."
          />
        </div>
      </details>
      {summary.countsTruncated && (
        <p className="ci-warning">
          Some indexed count categories were omitted by the owner.
        </p>
      )}
    </div>
  )
}

type SequenceRange = { first?: number | null; last?: number | null }

function SequenceSpan({
  span,
  within,
}: {
  span: SequenceRange
  within?: SequenceRange
}) {
  if (span.first == null || span.last == null)
    return <span className="ci-muted">Sequence unavailable</span>
  const first = within?.first
  const last = within?.last
  const valid =
    first != null && last != null && first <= span.first && last >= span.last
  const width = valid ? last - first + 1 : 1
  return (
    <div className="ci-index-sequence">
      <span>
        #{number(span.first)}–{number(span.last)}
      </span>
      {valid && (
        <span className="ci-sequence-track" aria-hidden="true">
          <span
            style={{
              left: `${((span.first - first) / width) * 100}%`,
              width: `${((span.last - span.first + 1) / width) * 100}%`,
            }}
          />
        </span>
      )}
    </div>
  )
}

function range(summary?: InspectionScopeSummary): SequenceRange {
  return { first: summary?.firstSequence, last: summary?.lastSequence }
}

function liveLabel(kind: BrowseKind) {
  return kind === 'life'
    ? 'life'
    : kind === 'conversation'
      ? 'conversation'
      : 'turn'
}

function useBrowseIndex(
  client: CognitiveInspectionClient,
  kind: BrowseKind,
  scope: InspectionScope,
  follow: boolean
) {
  return useInfiniteQuery({
    queryKey: ['cognition', 'browse', 'index', kind, scope],
    queryFn: ({ pageParam }) =>
      client.browse(kind, scope, pageParam.cursor, pageParam.legacy),
    initialPageParam: {} as { cursor?: string; legacy?: boolean },
    getNextPageParam: page =>
      page.nextCursor
        ? { cursor: page.nextCursor, legacy: page.legacy }
        : undefined,
    retry: false,
    refetchOnMount: follow,
    refetchOnReconnect: follow,
    refetchOnWindowFocus: follow,
    refetchInterval: query =>
      follow &&
      (!query.state.data ||
        (query.state.data.pages.length === 1 &&
          !query.state.data.pages[0].nextCursor))
        ? 5000
        : false,
  })
}

function useBrowseSummary(
  client: CognitiveInspectionClient,
  kind: BrowseKind,
  scope: InspectionScope,
  enabled: boolean,
  follow: boolean
) {
  return useQuery({
    queryKey: ['cognition', 'browse', 'summary', kind, scope],
    queryFn: () => client.browse(kind, scope),
    enabled,
    retry: false,
    refetchOnMount: follow,
    refetchOnReconnect: follow,
    refetchOnWindowFocus: follow,
    refetchInterval: follow ? 5000 : false,
  })
}

export function LiveScopeBrowser({
  client,
  scope,
  onApply,
  follow,
  records,
}: {
  client: CognitiveInspectionClient
  scope: InspectionScope
  onApply: (scope: InspectionScope) => void
  follow: boolean
  records: ObservedRecord[]
}) {
  const conversation = !!scope.conversationId
  const life = !!scope.lifeId || conversation
  const parentKind = conversation ? 'conversation' : 'life'
  const parentScope = {
    lifeId: scope.lifeId,
    conversationId: scope.conversationId,
  }
  const kind: BrowseKind = conversation
    ? 'request'
    : life
      ? 'conversation'
      : 'life'
  const index = useBrowseIndex(client, kind, parentScope, follow)
  const parent = useBrowseSummary(client, parentKind, parentScope, life, follow)
  const turn = useBrowseSummary(
    client,
    'request',
    scope,
    !!scope.requestId && conversation,
    follow
  )
  const pages = index.data?.pages ?? []
  const entries = pages.flatMap(page => page.items ?? [])
  const summaryItem = parent.data?.items?.[0]
  const summary = summaryItem?.summary
  const indexWatermark = pages[0]?.highWatermark
  const sharedSnapshot =
    summary != null &&
    indexWatermark != null &&
    pages.every(page => page.highWatermark === summary.throughSequence)
  const differentSnapshots =
    summary != null &&
    pages.some(
      page =>
        page.highWatermark != null &&
        page.highWatermark !== summary.throughSequence
    )
  const lifeId = summaryItem?.lifeId ?? scope.lifeId
  const selectedTurn = turn.data?.items?.find(
    item => item.id === scope.requestId
  )
  const differentTurnSnapshot =
    selectedTurn?.summary != null &&
    summary != null &&
    selectedTurn.summary.throughSequence !== summary.throughSequence
  const legacy = pages.some(page => page.legacy) || parent.data?.legacy
  const reasons = [
    ...new Set(
      [...pages, ...(parent.data ? [parent.data] : [])]
        .map(page => page.reason)
        .filter(Boolean)
    ),
  ]
  const unavailable = [...pages, ...(parent.data ? [parent.data] : [])].some(
    page => page.availability && page.availability !== 'available'
  )

  function open(item: BrowseScope) {
    const selectedLife = item.lifeId ?? lifeId ?? undefined
    onApply(
      item.kind === 'life'
        ? { lifeId: item.id }
        : item.kind === 'conversation'
          ? { lifeId: selectedLife, conversationId: item.id }
          : {
              lifeId: selectedLife,
              conversationId: item.conversationId ?? scope.conversationId,
              requestId: item.id,
            }
    )
  }

  return (
    <section
      className="ci-controls ci-scope-browser"
      aria-label="Lifetime browser"
    >
      <nav className="ci-breadcrumbs" aria-label="Life and conversation path">
        <button
          type="button"
          aria-label="Lifetimes"
          aria-current={!life ? 'page' : undefined}
          onClick={() => onApply({})}
        >
          Lifetimes
        </button>
        {life && (
          <button
            type="button"
            aria-label={lifeId ?? 'Current life'}
            aria-current={!conversation ? 'page' : undefined}
            onClick={() => onApply({ lifeId: lifeId ?? undefined })}
          >
            {lifeId ?? 'Current life'}
          </button>
        )}
        {conversation && (
          <button
            type="button"
            aria-label={scope.conversationId}
            aria-current={!scope.requestId ? 'page' : undefined}
            onClick={() => onApply(parentScope)}
          >
            {scope.conversationId}
          </button>
        )}
        {scope.requestId && <span aria-current="page">{scope.requestId}</span>}
      </nav>
      <div className="ci-panel-title">
        <h2>
          {conversation
            ? 'Conversation overview'
            : life
              ? 'Lifetime overview'
              : 'Available lifetimes'}
        </h2>
        {summary && <span>Owner-reported journal summary</span>}
      </div>
      {life &&
        (parent.isPending ? (
          <p>Loading scope summary…</p>
        ) : summary ? (
          <ScopeSummary summary={summary} compact={!!scope.requestId} />
        ) : (
          <p className="ci-muted">
            Scope summary unavailable
            {parent.isError ? ` · ${parent.error.message}` : ''}.
          </p>
        ))}
      {scope.requestId && conversation && (
        <div className="ci-selected-turn">
          <h3>Selected turn · {scope.requestId}</h3>
          {selectedTurn?.summary ? (
            <ScopeSummary summary={selectedTurn.summary} compact />
          ) : (
            <p className="ci-muted">
              {turn.isPending
                ? 'Loading turn summary…'
                : 'Turn summary unavailable.'}
            </p>
          )}
        </div>
      )}
      {differentTurnSnapshot && (
        <p className="ci-warning">
          Selected request and conversation summaries use different journal
          snapshots.
        </p>
      )}
      {conversation && (
        <ContextEvidenceSummary
          records={records}
          title={
            scope.requestId
              ? 'Loaded turn context observations'
              : 'Loaded conversation context observations'
          }
        />
      )}
      {legacy && (
        <p className="ci-warning">
          This owner provides scope IDs only. Whole-scope summaries and
          admission ordering are unavailable.
        </p>
      )}
      {unavailable && (
        <p className="ci-warning">
          Scope coverage is incomplete
          {reasons.length ? ` · ${reasons.join(' · ')}` : ''}.
        </p>
      )}
      <div className="ci-panel-title ci-scope-index-title">
        <h3>
          {kind === 'life'
            ? 'Lives'
            : kind === 'conversation'
              ? 'Conversations'
              : 'Turn / request scopes'}
        </h3>
        <span>
          {number(entries.length)} loaded
          {index.hasNextPage ? ' · more available' : ''}
          {indexWatermark != null &&
            ` · index through #${number(indexWatermark)}`}
        </span>
      </div>
      {differentSnapshots && (
        <p className="ci-warning">
          Scope summary and child index use different journal snapshots.
          Sequence ranges are displayed individually.
        </p>
      )}
      <p className="ci-muted">
        Requests are distinct recorded request identities. A request scope may
        include several events and need not correspond to a conversational turn.
      </p>
      {index.isError && (
        <p role="status" className="ci-warning">
          Scope browser unavailable · {index.error.message}
        </p>
      )}
      {index.isPending && <p>Loading scopes…</p>}
      {!index.isPending && !index.isError && !entries.length && (
        <p className="ci-muted">
          No {liveLabel(kind)} identities were reported for this scope.
        </p>
      )}
      <div className="ci-scope-index">
        {entries.map(item => {
          const count = item.summary
          const selected = kind === 'request' && item.id === scope.requestId
          const known = count
            ? Object.values(count.associationStatusCounts ?? {}).reduce(
                (sum, n) => sum + n,
                0
              )
            : 0
          const dispositions = Object.entries(
            count?.associationStatusCounts ?? {}
          ).filter(([, value]) => value > 0)
          return (
            <button
              key={`${item.lifeId ?? ''}:${item.id}`}
              type="button"
              className="ci-index-row"
              aria-current={selected ? 'true' : undefined}
              aria-label={`${kind === 'request' ? 'Inspect' : 'Browse'} ${liveLabel(kind)} ${item.id}`}
              onClick={() => open(item)}
            >
              <div className="ci-index-identity">
                <strong>{item.id}</strong>
                {count ? (
                  <DateRange
                    first={count.firstOccurredAt}
                    last={count.lastOccurredAt}
                  />
                ) : (
                  <span>Summary unavailable</span>
                )}
              </div>
              {count && (
                <>
                  <SequenceSpan
                    span={range(count)}
                    within={
                      sharedSnapshot &&
                      count.throughSequence === summary?.throughSequence
                        ? range(summary)
                        : undefined
                    }
                  />
                  <div className="ci-index-count">
                    <strong>{number(count.occurrenceCount)}</strong>
                    <span>
                      occurrences
                      {kind !== 'request'
                        ? ` · ${number(count.requestCount)} requests`
                        : ''}
                    </span>
                    <span>
                      {number(known)}/{number(count.associationQueryCount)}{' '}
                      association outcomes indexed
                    </span>
                    {!!dispositions.length && (
                      <span>
                        {dispositions
                          .map(
                            ([status, value]) =>
                              `${status.replace(/_/g, ' ')} ${number(value)}`
                          )
                          .join(' · ')}
                      </span>
                    )}
                  </div>
                </>
              )}
              <span className="ci-index-arrow" aria-hidden="true">
                ›
              </span>
            </button>
          )
        })}
      </div>
      {index.hasNextPage && (
        <button
          className="ci-index-next"
          disabled={index.isFetchingNextPage}
          type="button"
          onClick={() => void index.fetchNextPage()}
        >
          {index.isFetchingNextPage
            ? 'Loading next page…'
            : `Load next ${kind === 'life' ? 'lives' : kind === 'conversation' ? 'conversations' : 'turns'}`}
        </button>
      )}
    </section>
  )
}

function captureLabel(value: string | null | undefined, kind: BrowseKind) {
  return value ?? `${liveLabel(kind)} identity unavailable`
}

function captureRange(value: CapturedSummary): SequenceRange {
  return { first: value.firstSequence, last: value.lastSequence }
}

export function RecordedScopeBrowser({
  records,
  scope,
  onApply,
}: {
  records: ObservedRecord[]
  scope: RecordedScope
  onApply: (scope: RecordedScope) => void
}) {
  const conversation = scope.conversationId !== undefined
  const life = scope.lifeId !== undefined
  const turn = scope.requestId !== undefined
  const parentScope = useMemo(
    () => ({
      runId: scope.runId,
      lifeId: scope.lifeId,
      conversationId: scope.conversationId,
    }),
    [scope]
  )
  const groups = useMemo(
    () => groupCapturedScopes(records, parentScope),
    [records, parentScope]
  )
  const multipleSourceRuns =
    new Set(groups.map(group => group.scope.runId)).size > 1
  const sharedRun = !multipleSourceRuns && !!groups[0]?.scope.runId
  const groupKey = recordedScopeKey(parentScope)
  const [page, setPage] = useState({ key: '', offset: 0 })
  const offset =
    page.key === groupKey
      ? Math.min(
          page.offset,
          Math.max(0, Math.floor((groups.length - 1) / 50) * 50)
        )
      : 0
  const visibleGroups = groups.slice(offset, offset + 50)
  const overall = useMemo(
    () => summarizeCapture(records, parentScope),
    [records, parentScope]
  )
  const selected = useMemo(
    () => (turn ? summarizeCapture(records, scope) : undefined),
    [records, scope, turn]
  )
  const contextRecords = useMemo(
    () => records.filter(item => inRecordedScope(item, scope)),
    [records, scope]
  )
  const kind: BrowseKind = conversation
    ? 'request'
    : life
      ? 'conversation'
      : 'life'
  return (
    <section
      className="ci-controls ci-scope-browser"
      aria-label="Captured lifetime browser"
    >
      <nav
        className="ci-breadcrumbs"
        aria-label="Captured life and conversation path"
      >
        <button
          type="button"
          aria-label="Captured lives"
          aria-current={!life ? 'page' : undefined}
          onClick={() => onApply({})}
        >
          Captured lives
        </button>
        {life && (
          <button
            type="button"
            aria-label={captureLabel(scope.lifeId, 'life')}
            aria-current={!conversation ? 'page' : undefined}
            onClick={() =>
              onApply({ runId: scope.runId, lifeId: scope.lifeId })
            }
          >
            {captureLabel(scope.lifeId, 'life')}
          </button>
        )}
        {conversation && (
          <button
            type="button"
            aria-label={captureLabel(scope.conversationId, 'conversation')}
            aria-current={!turn ? 'page' : undefined}
            onClick={() => onApply(parentScope)}
          >
            {captureLabel(scope.conversationId, 'conversation')}
          </button>
        )}
        {turn && (
          <span aria-current="page">
            {captureLabel(scope.requestId, 'request')}
          </span>
        )}
      </nav>
      <div className="ci-panel-title">
        <h2>
          {conversation
            ? 'Captured conversation overview'
            : life
              ? 'Captured lifetime overview'
              : 'Captured scope overview'}
        </h2>
        <span>Attached records only</span>
      </div>
      <p className="ci-muted">
        These counts characterize supplied capture records. Missing run or life
        identities remain separate. Full retained history coverage is unknown.
        Requests are distinct recorded request identities, which may span
        several events and need not correspond to conversational turns.
      </p>
      <div className="ci-scope-metrics">
        <Metric label="Captured records" value={overall.records} />
        <Metric label="Sophia receipt records" value={overall.receipts} />
        <Metric
          label="Conversation identities"
          value={overall.conversationCount}
        />
        <Metric label="Requests" value={overall.requestCount} />
        <Metric
          label="Association detail records"
          value={overall.associationRecords}
        />
      </div>
      <div className="ci-scope-period">
        <DateRange
          first={overall.firstOccurredAt}
          last={overall.lastOccurredAt}
        />
        {sharedRun ? (
          <SequenceSpan span={captureRange(overall)} />
        ) : (
          <span>Sequence ranges are scoped to each captured run.</span>
        )}
      </div>
      <div className="ci-scope-charts">
        <CountBars
          title="Captured association dispositions"
          counts={overall.associationStatuses}
          empty="No typed association detail records attached."
        />
        <CountBars
          title="Captured receipt roles"
          counts={overall.receiptRoles}
          empty="No receipt roles attached."
        />
      </div>
      {selected && (
        <p className="ci-selected-turn">
          Selected turn · {number(selected.records)} captured records ·{' '}
          {number(selected.associationRecords)} association detail records
        </p>
      )}
      <ContextEvidenceSummary
        records={contextRecords}
        title="Captured context observations"
      />
      <div className="ci-panel-title ci-scope-index-title">
        <h3>
          {kind === 'life'
            ? 'Captured lives'
            : kind === 'conversation'
              ? 'Captured conversations'
              : 'Captured turn / request scopes'}
        </h3>
        <span>
          {groups.length
            ? `${offset + 1}–${offset + visibleGroups.length} of ${number(groups.length)}`
            : '0 groups'}
        </span>
      </div>
      <div className="ci-scope-index">
        {visibleGroups.map(group => {
          const id = captureLabel(
            kind === 'life'
              ? group.scope.lifeId
              : kind === 'conversation'
                ? group.scope.conversationId
                : group.scope.requestId,
            kind
          )
          const current = turn && group.scope.requestId === scope.requestId
          return (
            <button
              type="button"
              key={recordedScopeKey(group.scope)}
              aria-current={current ? 'true' : undefined}
              className="ci-index-row"
              aria-label={`${kind === 'request' ? 'Inspect' : 'Browse'} captured ${liveLabel(kind)} ${id}${kind === 'life' || multipleSourceRuns ? ` (${group.scope.runId ?? 'run identity unavailable'})` : ''}`}
              onClick={() => onApply(group.scope)}
            >
              <div className="ci-index-identity">
                <strong>{id}</strong>
                {(kind === 'life' || multipleSourceRuns) && (
                  <span>Source run {group.scope.runId ?? 'unavailable'}</span>
                )}
                <DateRange
                  first={group.summary.firstOccurredAt}
                  last={group.summary.lastOccurredAt}
                />
              </div>
              <SequenceSpan
                span={captureRange(group.summary)}
                within={sharedRun ? captureRange(overall) : undefined}
              />
              <div className="ci-index-count">
                <strong>{number(group.summary.records)}</strong>
                <span>
                  captured records · {number(group.summary.requestCount)}{' '}
                  requests
                </span>
                <span>
                  {number(group.summary.associationRecords)} association detail
                  records
                </span>
                {!!Object.keys(group.summary.associationStatuses).length && (
                  <span>
                    {Object.entries(group.summary.associationStatuses)
                      .map(
                        ([status, value]) =>
                          `${status.replace(/_/g, ' ')} ${number(value)}`
                      )
                      .join(' · ')}
                  </span>
                )}
              </div>
              <span className="ci-index-arrow" aria-hidden="true">
                ›
              </span>
            </button>
          )
        })}
      </div>
      {groups.length > 50 && (
        <div className="ci-toolbar">
          <button
            type="button"
            disabled={!offset}
            onClick={() => setPage({ key: groupKey, offset: offset - 50 })}
          >
            Previous captured scopes
          </button>
          <button
            type="button"
            disabled={offset + 50 >= groups.length}
            onClick={() => setPage({ key: groupKey, offset: offset + 50 })}
          >
            Next captured scopes
          </button>
        </div>
      )}
      {!groups.length && (
        <p className="ci-muted">No scope identities in the attached records.</p>
      )}
    </section>
  )
}
