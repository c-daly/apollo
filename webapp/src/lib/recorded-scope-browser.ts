import type { ObservedRecord } from './cognitive-inspection'
import { inspectionRecordKey } from './cognitive-inspection'

/** An explicit null is an observed missing identity, not a wildcard. */
export type RecordedScope = {
  runId?: string | null
  lifeId?: string | null
  conversationId?: string | null
  requestId?: string | null
}

const scopeFields = [
  ['runId', 'recorded_scope_run'],
  ['lifeId', 'recorded_scope_life'],
  ['conversationId', 'recorded_scope_conversation'],
  ['requestId', 'recorded_scope_request'],
] as const

export function readRecordedScope(params: URLSearchParams): RecordedScope {
  const result: RecordedScope = {}
  for (const [field, param] of scopeFields) {
    if (params.has(param)) result[field] = params.get(param) || null
  }
  if (result.lifeId === undefined) delete result.conversationId
  if (result.conversationId === undefined) delete result.requestId
  return result
}

export function recordedScopeParams(scope: RecordedScope = {}) {
  return Object.fromEntries(
    scopeFields.map(([field, param]) => [
      param,
      scope[field] === null ? '' : scope[field],
    ])
  )
}

export function inRecordedScope(item: ObservedRecord, scope: RecordedScope) {
  return scopeFields.every(
    ([field]) =>
      scope[field] === undefined ||
      (item.record.correlation[field] ?? null) === scope[field]
  )
}

export function recordedScopeKey(scope: RecordedScope): string {
  return JSON.stringify(
    scopeFields.map(([field]) =>
      scope[field] === undefined ? [] : [scope[field]]
    )
  )
}

export type CapturedSummary = {
  records: number
  receipts: number
  associationRecords: number
  associationStatuses: Record<string, number>
  receiptRoles: Record<string, number>
  conversationCount: number
  requestCount: number
  firstOccurredAt?: Date
  lastOccurredAt?: Date
  firstSequence?: number
  lastSequence?: number
}

function increment(counts: Record<string, number>, name: string) {
  counts[name] = (counts[name] ?? 0) + 1
}

/** Capture statistics count observed records and retain exact source identity. */
export function summarizeCapture(
  records: ObservedRecord[],
  scope: RecordedScope
): CapturedSummary {
  const unique = new Map<string, ObservedRecord>()
  for (const item of records) {
    if (inRecordedScope(item, scope))
      unique.set(inspectionRecordKey(item), item)
  }
  const summary: CapturedSummary = {
    records: unique.size,
    receipts: 0,
    associationRecords: 0,
    associationStatuses: Object.create(null),
    receiptRoles: Object.create(null),
    conversationCount: 0,
    requestCount: 0,
  }
  const conversations = new Set<string>()
  const requests = new Set<string>()
  for (const item of unique.values()) {
    const { detail, correlation } = item.record
    const conversation = [
      correlation.runId ?? null,
      correlation.lifeId ?? null,
      correlation.conversationId ?? null,
    ]
    if (correlation.conversationId)
      conversations.add(JSON.stringify(conversation))
    if (correlation.requestId)
      requests.add(JSON.stringify([...conversation, correlation.requestId]))
    if (item.owner === 'sophia' && detail.kind === 'receipt') {
      summary.receipts += 1
      if (detail.role) increment(summary.receiptRoles, detail.role)
    }
    if (detail.kind === 'association') {
      summary.associationRecords += 1
      increment(summary.associationStatuses, detail.status)
    }
    const occurred = correlation.occurredAt
    if (occurred && Number.isFinite(occurred.getTime())) {
      if (!summary.firstOccurredAt || occurred < summary.firstOccurredAt)
        summary.firstOccurredAt = occurred
      if (!summary.lastOccurredAt || occurred > summary.lastOccurredAt)
        summary.lastOccurredAt = occurred
    }
    const sequence = correlation.sequence
    if (
      scope.lifeId &&
      scope.runId !== undefined &&
      item.owner === 'sophia' &&
      sequence != null
    ) {
      summary.firstSequence = Math.min(
        summary.firstSequence ?? sequence,
        sequence
      )
      summary.lastSequence = Math.max(
        summary.lastSequence ?? sequence,
        sequence
      )
    }
  }
  summary.conversationCount = conversations.size
  summary.requestCount = requests.size
  return summary
}

export type CapturedScopeGroup = {
  scope: RecordedScope
  summary: CapturedSummary
}

export function groupCapturedScopes(
  records: ObservedRecord[],
  parent: RecordedScope
): CapturedScopeGroup[] {
  const groups = new Map<
    string,
    { scope: RecordedScope; records: ObservedRecord[] }
  >()
  for (const item of records) {
    if (!inRecordedScope(item, parent)) continue
    const c = item.record.correlation
    const scope: RecordedScope =
      parent.lifeId === undefined
        ? { runId: c.runId ?? null, lifeId: c.lifeId ?? null }
        : parent.conversationId === undefined
          ? {
              ...parent,
              runId: c.runId ?? null,
              conversationId: c.conversationId ?? null,
            }
          : {
              ...parent,
              runId: c.runId ?? null,
              requestId: c.requestId ?? null,
            }
    const key = recordedScopeKey(scope)
    const group = groups.get(key) ?? { scope, records: [] }
    group.records.push(item)
    groups.set(key, group)
  }
  return [...groups.values()]
    .map(group => ({
      scope: group.scope,
      summary: summarizeCapture(group.records, group.scope),
    }))
    .sort((a, b) => {
      if (parent.lifeId && parent.runId !== undefined) {
        const first =
          (a.summary.firstSequence ?? Infinity) -
          (b.summary.firstSequence ?? Infinity)
        if (first) return first
      }
      const time =
        (a.summary.firstOccurredAt?.getTime() ?? Infinity) -
        (b.summary.firstOccurredAt?.getTime() ?? Infinity)
      return (
        time ||
        recordedScopeKey(a.scope).localeCompare(recordedScopeKey(b.scope))
      )
    })
}
