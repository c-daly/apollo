import type {
  ObservedRecord,
  RecordedInvestigation,
} from './cognitive-inspection'
import {
  isInspectionOwner,
  mergeRecordedEvidence,
  MAX_RECORDED_BYTES,
} from './cognitive-inspection'

export type InvestigationSource = 'live' | 'recorded'

export type RecordTarget = {
  owner: string
  recordId: string
  lifeId?: string
  // An explicit null identifies a record captured without a run ID. A missing
  // value accepts a unique matching record regardless of its run (older URLs).
  runId?: string | null
}

export type ParamChanges = Record<string, string | undefined>

export function changeParams(
  previous: URLSearchParams,
  changes: ParamChanges
): URLSearchParams {
  const next = new URLSearchParams(previous)
  for (const [key, value] of Object.entries(changes)) {
    if (value !== undefined) next.set(key, value)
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
  const runParam = params.get(`${source}_record_run`)
  return {
    owner,
    recordId,
    lifeId: params.get(`${source}_record_life`) || undefined,
    runId: runParam === '' ? null : (runParam ?? undefined),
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
    [`${source}_record_run`]: target?.runId === null ? '' : target?.runId,
  }
}

export function targetForRecord(item: ObservedRecord): RecordTarget {
  return {
    owner: item.owner,
    recordId: item.record.recordId,
    lifeId: item.record.correlation.lifeId ?? undefined,
    runId: item.record.correlation.runId ?? null,
  }
}

/** Distinguish a missing reference from a cross-producer or cross-life ambiguity. */
export function resolveRecordReference(
  records: ObservedRecord[],
  id: string,
  lifeId?: string,
  owner?: string
):
  | { status: 'found'; item: ObservedRecord }
  | { status: 'missing' | 'ambiguous' } {
  const scope = records.filter(
    item =>
      (!owner || item.owner === owner) &&
      (!lifeId || item.record.correlation.lifeId === lifeId)
  )
  const matches = scope.filter(
    item =>
      item.record.recordId === id || item.record.correlation.eventId === id
  )
  if (!matches.length) return { status: 'missing' }
  if (
    new Set(
      matches.map(item =>
        JSON.stringify([
          item.owner,
          item.record.correlation.lifeId,
          item.record.correlation.runId,
        ])
      )
    ).size !== 1
  )
    return { status: 'ambiguous' }
  const exact = matches.filter(item => item.record.recordId === id)
  const candidates = exact.length ? exact : matches
  return {
    status: 'found',
    item:
      candidates.find(item => item.record.detail.kind !== 'receipt') ??
      candidates[0],
  }
}

/** Use the canonical run identity where available. Anonymous captures get a tab-local ID. */
export function recordedIdentity(value: RecordedInvestigation): string {
  if (value.run) return value.run.manifest.runId
  const [first] = value.sourceRunIds
  if (value.sourceRunIds.length === 1 && first) return first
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
  const warnings = [...previous.warnings, ...next.warnings]
  if (
    previous.run &&
    next.run &&
    JSON.stringify(previous.runWire ?? previous.run) !==
      JSON.stringify(next.runWire ?? next.run)
  ) {
    warnings.push(
      'A different baseline for this run was attached. The latest case results and run provenance replace the previous baseline. Earlier inspection captures remain loaded.'
    )
  }
  const merged = mergeRecordedEvidence(
    [...previous.records, ...next.records],
    [...previous.readbacks.values(), ...next.readbacks.values()]
  )
  return {
    ...previous,
    ...next,
    ...merged,
    run: next.run ?? previous.run,
    sourceNames: [...previous.sourceNames, ...next.sourceNames],
    sourceBytes,
    sourceRunIds: [
      ...new Set([...previous.sourceRunIds, ...next.sourceRunIds]),
    ],
    pageStatuses: [
      ...new Set([...previous.pageStatuses, ...next.pageStatuses]),
    ],
    warnings: [...new Set([...warnings, ...merged.warnings])],
  }
}
