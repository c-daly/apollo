import type {
  ObservedRecord,
  RecordedInvestigation,
} from './cognitive-inspection'
import {
  inspectionRecordKey,
  isInspectionOwner,
  orderedRecords,
  MAX_RECORDED_BYTES,
} from './cognitive-inspection'

export type InvestigationSource = 'live' | 'recorded'

export type RecordTarget = {
  owner: string
  recordId: string
  lifeId?: string
}

export type ParamChanges = Record<string, string | undefined>

export function changeParams(
  previous: URLSearchParams,
  changes: ParamChanges
): URLSearchParams {
  const next = new URLSearchParams(previous)
  for (const [key, value] of Object.entries(changes)) {
    if (value) next.set(key, value)
    else next.delete(key)
  }
  return next
}

export function recordTarget(
  params: URLSearchParams,
  source: InvestigationSource
): RecordTarget | undefined {
  const owner = params.get(`${source}_owner`)
  const recordId = params.get(`${source}_record`)
  if (!owner || !recordId || (source === 'live' && !isInspectionOwner(owner)))
    return undefined
  return {
    owner,
    recordId,
    lifeId: params.get(`${source}_record_life`) || undefined,
  }
}

export function targetParams(
  source: InvestigationSource,
  target?: RecordTarget
): ParamChanges {
  return {
    [`${source}_owner`]: target?.owner,
    [`${source}_record`]: target?.recordId,
    [`${source}_record_life`]: target?.lifeId,
  }
}

export function targetForRecord(item: ObservedRecord): RecordTarget {
  return {
    owner: item.owner,
    recordId: item.record.recordId,
    lifeId: item.record.correlation.lifeId ?? undefined,
  }
}

/** A cross-producer or cross-life ambiguous identity must remain unresolved. */
export function findRecordReference(
  records: ObservedRecord[],
  id: string,
  lifeId?: string,
  owner?: string
): ObservedRecord | undefined {
  const scope = records.filter(
    item =>
      (!owner || item.owner === owner) &&
      (!lifeId || item.record.correlation.lifeId === lifeId)
  )
  const exact = scope.filter(item => item.record.recordId === id)
  const candidates = exact.length
    ? exact
    : scope.filter(item => item.record.correlation.eventId === id)
  if (
    new Set(
      candidates.map(item =>
        JSON.stringify([item.owner, item.record.correlation.lifeId])
      )
    ).size !== 1
  )
    return undefined
  return (
    candidates.find(item => item.record.detail.kind !== 'receipt') ??
    candidates[0]
  )
}

/** Use the canonical run identity where available. Anonymous captures get a tab-local ID. */
export function recordedIdentity(value: RecordedInvestigation): string {
  if (value.run) return value.run.manifest.runId
  const runIds = new Set([
    ...value.records.map(item => item.record.correlation.runId),
    ...[...value.readbacks.values()].map(item => item.correlation.runId),
  ])
  const first = [...runIds][0]
  if (runIds.size === 1 && first) return first
  return `capture-${Array.from(crypto.getRandomValues(new Uint8Array(12)), byte => byte.toString(16).padStart(2, '0')).join('')}`
}

/** Tab-local cache retains imports across routes until explicitly forgotten. */
export const RECORDED_INVESTIGATIONS_KEY = [
  'cognition',
  'recorded-investigations',
] as const
export type RecordedInvestigations = Map<string, RecordedInvestigation>

/** Attach more artifacts for the same run without discarding earlier evidence. */
export function combineRecorded(
  previous: RecordedInvestigation | undefined,
  next: RecordedInvestigation
): RecordedInvestigation {
  if (!previous) return next
  const sourceBytes = previous.sourceBytes + next.sourceBytes
  if (sourceBytes > MAX_RECORDED_BYTES)
    throw new Error(
      'The attached run exceeds the local 128 MiB inspection limit. Forget the loaded run to replace its artifacts.'
    )
  const byKey = new Map(
    previous.records.map(item => [inspectionRecordKey(item), item])
  )
  const conflicts = next.records.filter(item => {
    const prior = byKey.get(inspectionRecordKey(item))
    return prior && JSON.stringify(prior.record) !== JSON.stringify(item.record)
  }).length
  const warnings = [...previous.warnings, ...next.warnings]
  if (conflicts)
    warnings.push(
      `${conflicts} repeated record identities have differing captured details. The latest attached details are displayed.`
    )
  const readbackConflicts = [...next.readbacks].filter(([key, readback]) => {
    const previousReadback = previous.readbacks.get(key)
    return (
      previousReadback &&
      JSON.stringify(previousReadback) !== JSON.stringify(readback)
    )
  }).length
  if (readbackConflicts)
    warnings.push(
      `${readbackConflicts} repeated readback identities have differing captured material or availability. The latest attached readback is displayed.`
    )
  return {
    ...previous,
    ...next,
    run: next.run ?? previous.run,
    records: orderedRecords([...previous.records, ...next.records]),
    readbacks: new Map([...previous.readbacks, ...next.readbacks]),
    sourceNames: [...previous.sourceNames, ...next.sourceNames],
    sourceBytes,
    pageStatuses: [
      ...new Set([...previous.pageStatuses, ...next.pageStatuses]),
    ],
    warnings: [...new Set(warnings)],
  }
}
