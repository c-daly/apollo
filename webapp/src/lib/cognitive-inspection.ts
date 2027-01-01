import {
  CognitiveInspectionApi as SophiaInspectionApi,
  Configuration as SophiaConfiguration,
  InspectionReadbackFromJSON,
  InspectionRecordFromJSON,
  BaselineRunFromJSON,
  CaseResultOutcomeEnum,
  ResponseError,
} from '@logos/sophia-sdk'
import type {
  BaselineRun,
  GetCognitiveForecastsRequest,
  InspectionBrowsePage,
  InspectionBrowseScope,
  InspectionPage,
  InspectionReadback,
  InspectionRecord,
  InspectionScopePage,
  InspectionVector,
  InspectionVectorReadback,
} from '@logos/sophia-sdk'
import {
  CognitiveInspectionApi as HermesInspectionApi,
  Configuration as HermesConfiguration,
} from '@logos/hermes-sdk'
import { getHermesConfig, getSophiaConfig } from './config'

export type InspectionOwner = 'sophia' | 'hermes'
export function isInspectionOwner(owner: string): owner is InspectionOwner {
  return owner === 'sophia' || owner === 'hermes'
}
export type InspectionScope = {
  lifeId?: string
  conversationId?: string
  requestId?: string
}

export type ObservedRecord = {
  /** Recorded contracts may identify producers without a live inspection API. */
  owner: string
  record: InspectionRecord
}

export type BrowseKind = 'life' | 'conversation' | 'request'

/** A legacy owner can identify a scope without providing its summary. */
export type BrowseScope = Omit<InspectionBrowseScope, 'summary'> & {
  summary?: InspectionBrowseScope['summary']
}

export type BrowsePage = Omit<InspectionBrowsePage, 'items'> & {
  items?: BrowseScope[]
  legacy?: boolean
}

export const PAGE_SIZE = 50

/** Both APIs own their records, authentication and cursor independently. */
export class CognitiveInspectionClient {
  constructor(
    private readonly sophia: SophiaInspectionApi,
    private readonly hermes: HermesInspectionApi
  ) {}

  forecasts(options: GetCognitiveForecastsRequest) {
    return this.sophia.getCognitiveForecasts(options)
  }

  scopes(
    kind: 'life' | 'conversation' | 'request',
    scope: InspectionScope,
    cursor?: string
  ): Promise<InspectionScopePage> {
    return this.sophia.listCognitiveScopes({
      kind,
      lifeId: scope.lifeId,
      conversationId: scope.conversationId,
      cursor,
      limit: PAGE_SIZE,
    })
  }

  async browse(
    kind: BrowseKind,
    scope: InspectionScope,
    cursor?: string,
    legacy = false
  ): Promise<BrowsePage> {
    if (!legacy) {
      try {
        return await this.sophia.browseCognitiveScopes({
          kind,
          lifeId: scope.lifeId,
          conversationId: scope.conversationId,
          requestId: scope.requestId,
          cursor,
          limit: PAGE_SIZE,
        })
      } catch (error) {
        // Transport failures and authorization errors remain visible. Only an
        // older service missing this operation uses the legacy identity index.
        if (
          !(error instanceof ResponseError) ||
          ![404, 405, 501].includes(error.response.status)
        )
          throw error
      }
    }
    const identities = await this.scopes(kind, scope, cursor)
    return {
      items: (identities.scopes ?? []).filter(
        entry =>
          kind !== 'request' || !scope.requestId || entry.id === scope.requestId
      ),
      nextCursor: identities.nextCursor,
      availability: identities.availability,
      reason: identities.reason,
      legacy: true,
    }
  }

  timeline(
    owner: InspectionOwner,
    scope: InspectionScope,
    cursor?: string,
    afterSequence?: number
  ): Promise<InspectionPage> {
    const filters = {
      conversationId: scope.conversationId,
      requestId: scope.requestId,
      cursor,
      limit: PAGE_SIZE,
    }
    if (owner === 'hermes') {
      // Sophia life and sequence belong to a different producer's history.
      return this.hermes.listCognitiveTimeline(filters)
    }
    return this.sophia.listCognitiveTimeline({
      ...filters,
      lifeId: scope.lifeId,
      afterSequence,
    })
  }

  interactions(
    scope: InspectionScope,
    cursor?: string
  ): Promise<InspectionPage> {
    return this.sophia.listCognitiveInteractions({
      lifeId: scope.lifeId,
      conversationId: scope.conversationId,
      requestId: scope.requestId,
      cursor,
      limit: 20,
    })
  }

  vector(
    record: InspectionRecord,
    kind: InspectionVector['kind'],
    index: number
  ): Promise<InspectionVectorReadback> {
    return this.sophia.readCognitiveEventVector({
      recordId: record.recordId,
      lifeId: record.correlation.lifeId ?? undefined,
      kind,
      index,
    })
  }

  event(item: ObservedRecord): Promise<InspectionRecord> {
    if (!isInspectionOwner(item.owner))
      return Promise.reject(
        new Error(`No connected inspection API for ${item.owner}.`)
      )
    return this.eventById(
      item.owner,
      item.record.recordId,
      item.record.correlation.lifeId ?? undefined
    )
  }

  eventById(
    owner: InspectionOwner,
    recordId: string,
    lifeId?: string
  ): Promise<InspectionRecord> {
    return owner === 'hermes'
      ? this.hermes.getCognitiveEvent({ recordId })
      : this.sophia.getCognitiveEvent({ recordId, lifeId })
  }

  readback(record: InspectionRecord): Promise<InspectionReadback> {
    return this.sophia.readCognitiveEventMaterial({
      recordId: record.recordId,
      lifeId: record.correlation.lifeId ?? undefined,
    })
  }
}

export function createCognitiveInspectionClient(): CognitiveInspectionClient {
  const sophia = getSophiaConfig()
  const hermes = getHermesConfig()
  return new CognitiveInspectionClient(
    new SophiaInspectionApi(
      new SophiaConfiguration({
        basePath: sophia.baseUrl.replace(/\/$/, ''),
        accessToken: sophia.apiKey,
        fetchApi: fetchWithTimeout(sophia.timeout),
      })
    ),
    new HermesInspectionApi(
      new HermesConfiguration({
        basePath: hermes.baseUrl.replace(/\/$/, ''),
        accessToken: hermes.apiKey,
        fetchApi: fetchWithTimeout(hermes.timeout),
      })
    )
  )
}

function fetchWithTimeout(timeout: number): typeof fetch {
  return async (input, init) => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeout)
    try {
      return await fetch(input, { ...init, signal: controller.signal })
    } finally {
      clearTimeout(timer)
    }
  }
}

function inspectionIdentityKey(
  owner: string,
  lifeId: string | null | undefined,
  recordId: string,
  runId: string | null | undefined
): string {
  return JSON.stringify([owner, lifeId ?? null, recordId, runId ?? null])
}

export function inspectionRecordKey(item: ObservedRecord): string {
  return inspectionIdentityKey(
    item.owner,
    item.record.correlation.lifeId,
    item.record.recordId,
    item.record.correlation.runId
  )
}

export function recordTime(record: InspectionRecord): {
  value?: Date
  basis: string
} {
  const correlation = record.correlation
  if (
    correlation.observedAt &&
    Number.isFinite(correlation.observedAt.getTime())
  )
    return { value: correlation.observedAt, basis: 'Observed' }
  if (
    correlation.producedAt &&
    Number.isFinite(correlation.producedAt.getTime())
  )
    return { value: correlation.producedAt, basis: 'Produced' }
  if (
    correlation.occurredAt &&
    Number.isFinite(correlation.occurredAt.getTime())
  )
    return { value: correlation.occurredAt, basis: 'Occurred' }
  return { basis: 'Time unavailable' }
}

export function orderedRecords(items: ObservedRecord[]): ObservedRecord[] {
  const unique = new Map(items.map(item => [inspectionRecordKey(item), item]))
  return [...unique.values()].sort((a, b) => {
    const aTime = recordTime(a.record).value?.getTime() ?? Infinity
    const bTime = recordTime(b.record).value?.getTime() ?? Infinity
    if (aTime !== bTime) return aTime - bTime
    if (
      a.owner === b.owner &&
      a.record.correlation.lifeId === b.record.correlation.lifeId
    ) {
      const aSequence = a.record.correlation.sequence ?? Infinity
      const bSequence = b.record.correlation.sequence ?? Infinity
      if (aSequence !== bSequence) return aSequence - bSequence
    }
    return inspectionRecordKey(a).localeCompare(inspectionRecordKey(b))
  })
}

export type RecordedInvestigation = {
  run?: BaselineRun
  runWire?: RecordedBaselineWire
  records: ObservedRecord[]
  readbacks: Map<string, InspectionReadback>
  sourceNames: string[]
  sourceBytes: number
  sourceRunIds: (string | null)[]
  pageStatuses: string[]
  warnings: string[]
}

/** Compare repeated captured identities before retaining the latest observation. */
export function mergeRecordedEvidence(
  records: ObservedRecord[],
  readbacks: InspectionReadback[]
): Pick<RecordedInvestigation, 'records' | 'readbacks' | 'warnings'> {
  const recordMap = new Map<string, ObservedRecord>()
  const readbackMap = new Map<string, InspectionReadback>()
  let recordConflicts = 0
  let readbackConflicts = 0
  for (const item of records) {
    const key = inspectionRecordKey(item)
    const previous = recordMap.get(key)
    if (
      previous &&
      JSON.stringify(previous.record) !== JSON.stringify(item.record)
    )
      recordConflicts++
    recordMap.set(key, item)
  }
  for (const item of readbacks) {
    const key = inspectionIdentityKey(
      'sophia',
      item.correlation.lifeId,
      item.recordId,
      item.correlation.runId
    )
    const previous = readbackMap.get(key)
    if (previous && JSON.stringify(previous) !== JSON.stringify(item))
      readbackConflicts++
    readbackMap.set(key, item)
  }
  const warnings: string[] = []
  if (recordConflicts)
    warnings.push(
      `${recordConflicts} repeated record identities have differing captured details. The latest attached details are displayed.`
    )
  if (readbackConflicts)
    warnings.push(
      `${readbackConflicts} repeated readback identities have differing captured material or availability. The latest attached readback is displayed.`
    )
  return {
    records: orderedRecords([...recordMap.values()]),
    readbacks: readbackMap,
    warnings,
  }
}

type JsonObject = Record<string, unknown>
export type RecordedBaselineWire = { manifest: JsonObject; cases: JsonObject[] }

function object(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isWireRecord(value: unknown): value is JsonObject {
  return (
    object(value) &&
    value.schema_version === 1 &&
    typeof value.record_id === 'string' &&
    typeof value.producer === 'string' &&
    typeof value.outcome === 'string' &&
    object(value.correlation) &&
    object(value.detail) &&
    typeof value.detail.kind === 'string'
  )
}

function isWireReadback(value: unknown): value is JsonObject {
  return (
    object(value) &&
    value.schema_version === 1 &&
    typeof value.record_id === 'string' &&
    object(value.correlation) &&
    typeof value.availability === 'string' &&
    typeof value.source === 'string'
  )
}

const MAX_RECORDED_FILE_BYTES = 32 * 1024 * 1024
export const MAX_RECORDED_BYTES = 128 * 1024 * 1024

function validateRecordedBaseline(run: BaselineRun) {
  const manifest = run.manifest
  if (
    !manifest ||
    ![
      manifest.runId,
      manifest.corpusVersion,
      manifest.protocolVersion,
      manifest.profile,
    ].every(value => typeof value === 'string' && value.length > 0) ||
    !Number.isFinite(manifest.startedAt?.getTime()) ||
    !object(manifest.revisions) ||
    Object.values(manifest.revisions).some(value => typeof value !== 'string')
  ) {
    throw new Error('Baseline manifest has invalid identity or provenance.')
  }
  for (const result of run.cases) {
    if (
      !result ||
      ![
        result.caseId,
        result.familyId,
        result.capabilityId,
        result.intervention,
      ].every(value => typeof value === 'string' && value.length > 0) ||
      !Object.values(CaseResultOutcomeEnum).includes(result.outcome) ||
      (result.reason != null && typeof result.reason !== 'string')
    ) {
      throw new Error(
        'Baseline contains a case with invalid identity, outcome or reason.'
      )
    }
  }
}

/** Read local immutable run artifacts. Recorded data never calls a live owner. */
export async function importRecordedInvestigation(
  files: File[]
): Promise<RecordedInvestigation> {
  const result: RecordedInvestigation = {
    records: [],
    readbacks: new Map(),
    sourceNames: [],
    sourceBytes: files.reduce((size, file) => size + file.size, 0),
    sourceRunIds: [],
    pageStatuses: [],
    warnings: [],
  }
  let readbacks: InspectionReadback[] = []
  if (
    result.sourceBytes > MAX_RECORDED_BYTES ||
    files.some(file => file.size > MAX_RECORDED_FILE_BYTES)
  ) {
    throw new Error(
      'Selected artifacts exceed the local inspection size limit (32 MiB per file, 128 MiB total).'
    )
  }
  for (const file of files) {
    try {
      const wire: unknown = JSON.parse(await readText(file))
      if (object(wire) && 'manifest' in wire && 'cases' in wire) {
        if (result.run) throw new Error('Only one baseline run can be loaded.')
        if (
          wire.schema_version !== 1 ||
          !object(wire.manifest) ||
          !Array.isArray(wire.cases)
        ) {
          throw new Error('Unsupported baseline run schema.')
        }
        const run = BaselineRunFromJSON(wire)
        validateRecordedBaseline(run)
        if (!wire.cases.every(object)) {
          throw new Error('Baseline contains a case that is not an object.')
        }
        result.run = run
        result.runWire = { manifest: wire.manifest, cases: wire.cases }
        result.sourceNames.push(file.name)
        continue
      }
      if (
        object(wire) &&
        wire.schema_version === 1 &&
        Array.isArray(wire.records)
      ) {
        result.pageStatuses.push(
          `${file.name}: ${String(wire.availability ?? 'availability unrecorded')}${wire.reason ? ` · ${String(wire.reason)}` : ''}${wire.next_cursor ? ' · additional pages not loaded' : ''}`
        )
      }
      const records =
        isWireRecord(wire) || isWireReadback(wire)
          ? [wire]
          : object(wire) &&
              wire.schema_version === 1 &&
              Array.isArray(wire.records)
            ? wire.records
            : Array.isArray(wire)
              ? wire
              : []
      let accepted = 0
      for (const item of records) {
        if (isWireRecord(item)) {
          const record = InspectionRecordFromJSON(item)
          result.records.push({ owner: record.producer, record })
          accepted++
        } else if (isWireReadback(item)) {
          const readback = InspectionReadbackFromJSON(item)
          readbacks.push(readback)
          accepted++
        }
      }
      if (accepted > 0) result.sourceNames.push(file.name)
      if (accepted === 0)
        result.warnings.push(
          `${file.name}: no supported inspection records or readbacks.`
        )
      else if (accepted < records.length)
        result.warnings.push(
          `${file.name}: ${records.length - accepted} records could not be read.`
        )
    } catch (error) {
      result.warnings.push(
        `${file.name}: ${error instanceof Error ? error.message : 'could not read valid JSON'}`
      )
    }
  }
  if (!result.run && result.records.length === 0 && readbacks.length === 0)
    throw new Error(
      result.warnings.join(' ') ||
        'No baseline run or inspection records found.'
    )
  if (result.run) {
    const runId = result.run.manifest.runId
    const foreign = result.records.filter(
      item => item.record.correlation.runId !== runId
    )
    if (foreign.length)
      result.warnings.push(
        `${foreign.length} records have a missing or different run ID and were excluded.`
      )
    result.records = result.records.filter(
      item => item.record.correlation.runId === runId
    )
    readbacks = readbacks.filter(readback => {
      if (readback.correlation.runId !== runId) {
        result.warnings.push(
          `Readback ${readback.recordId} has a missing or different run ID and was excluded.`
        )
        return false
      }
      return true
    })
  }
  result.sourceRunIds = [
    ...new Set([
      ...result.records.map(item => item.record.correlation.runId ?? null),
      ...readbacks.map(item => item.correlation.runId ?? null),
    ]),
  ]
  if (!result.run && result.sourceRunIds.length > 1) {
    result.warnings.push(
      'Mixed or unscoped run identities are retained as a separate tab-local capture.'
    )
  }
  const merged = mergeRecordedEvidence(result.records, readbacks)
  return {
    ...result,
    ...merged,
    warnings: [...result.warnings, ...merged.warnings],
  }
}

function readText(file: File): Promise<string> {
  if (typeof file.text === 'function') return file.text()
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsText(file)
  })
}

/** Include the selected case and earlier or later captured events in its conversation. */
export function recordsForCase(records: ObservedRecord[], caseId: string) {
  if (!caseId) return records
  const conversations = new Set(
    records
      .filter(item => item.record.correlation.caseId === caseId)
      .filter(item => item.record.correlation.conversationId)
      .map(item =>
        JSON.stringify([
          item.record.correlation.runId ?? null,
          item.record.correlation.conversationId,
        ])
      )
  )
  return records.filter(
    item =>
      item.record.correlation.caseId === caseId ||
      (item.record.correlation.conversationId &&
        conversations.has(
          JSON.stringify([
            item.record.correlation.runId ?? null,
            item.record.correlation.conversationId,
          ])
        ))
  )
}

export function recordedReadback(
  investigation: RecordedInvestigation,
  item: ObservedRecord
) {
  const receipt =
    item.owner === 'sophia' && item.record.detail.kind === 'receipt'
      ? item
      : investigation.records.find(
          candidate =>
            candidate.owner === 'sophia' &&
            candidate.record.detail.kind === 'receipt' &&
            item.record.correlation.lifeId &&
            candidate.record.correlation.eventId &&
            candidate.record.correlation.eventId ===
              item.record.correlation.eventId &&
            candidate.record.correlation.lifeId ===
              item.record.correlation.lifeId &&
            (candidate.record.correlation.runId ?? null) ===
              (item.record.correlation.runId ?? null)
        )
  return receipt
    ? investigation.readbacks.get(inspectionRecordKey(receipt))
    : undefined
}
