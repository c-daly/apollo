import { CaseResultToJSON, RunManifestToJSON } from '@logos/sophia-sdk'
import type { BaselineRun, CaseResult, Measurement } from '@logos/sophia-sdk'
import type { RecordedBaselineWire } from './cognitive-inspection'

export const OUTCOMES = [
  'passed',
  'abstained',
  'failed',
  'error',
  'integrity_violation',
  'unmeasured',
] as const
export type Outcome = (typeof OUTCOMES)[number]
export type Disposition =
  | 'improved'
  | 'regressed'
  | 'outcome-changed'
  | 'observations-changed'
  | 'unchanged'
  | 'unpaired'
  | 'incomparable'
export type CasePair = {
  key: string
  caseId: string
  capabilityId: string
  intervention: string
  familyId: string
  disposition: Disposition
  reference?: CaseResult
  candidate?: CaseResult
  referenceWire?: Record<string, unknown>
  candidateWire?: Record<string, unknown>
  expectedChanged: boolean
}
export type SettingChange = {
  label: string
  reference: unknown
  candidate: unknown
}
export type Comparison = {
  reference: BaselineRun
  candidate: BaselineRun
  referenceWire?: RecordedBaselineWire
  candidateWire?: RecordedBaselineWire
  compatibility: Record<
    'corpus_version' | 'protocol_version' | 'profile' | 'corpus_sha256',
    boolean
  >
  compatible: boolean
  changedSettings: SettingChange[]
  pairs: CasePair[]
}

/** JSON equality with object key order ignored, as in the runner's Python comparison. */
function comparableJson(value: unknown): unknown {
  if (value == null) return null
  if (Array.isArray(value)) return value.map(comparableJson)
  if (typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, item]) => [key, comparableJson(item)])
    )
  }
  return value
}

function equals(left: unknown, right: unknown) {
  return (
    JSON.stringify(comparableJson(left)) ===
    JSON.stringify(comparableJson(right))
  )
}

function caseKey(result: CaseResult) {
  return JSON.stringify([
    result.caseId,
    result.capabilityId,
    result.intervention,
  ])
}

function compareKeys(a: string, b: string) {
  return a < b ? -1 : a > b ? 1 : 0
}

function wireIndex(wire?: RecordedBaselineWire) {
  return new Map(
    wire?.cases.map(result => [
      JSON.stringify([
        result.case_id,
        result.capability_id,
        result.intervention,
      ]),
      result,
    ])
  )
}

export function validateRun(run: BaselineRun) {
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
    (manifest.completedAt != null &&
      !Number.isFinite(manifest.completedAt.getTime()))
  ) {
    throw new Error(
      'Baseline manifest is missing required identity or start time.'
    )
  }
  if (
    !manifest.revisions ||
    Array.isArray(manifest.revisions) ||
    typeof manifest.revisions !== 'object' ||
    Object.values(manifest.revisions).some(
      revision => typeof revision !== 'string'
    )
  ) {
    throw new Error('Baseline manifest has invalid deployment revisions.')
  }
  if (
    manifest.settings != null &&
    (typeof manifest.settings !== 'object' || Array.isArray(manifest.settings))
  ) {
    throw new Error('Baseline manifest has invalid settings.')
  }
  if (!Array.isArray(run.cases))
    throw new Error('Baseline has no case results array.')
  const index = new Map<string, CaseResult>()
  for (const result of run.cases) {
    if (
      !result ||
      ![
        result.caseId,
        result.familyId,
        result.capabilityId,
        result.intervention,
      ].every(value => typeof value === 'string' && value.length > 0) ||
      !OUTCOMES.includes(result.outcome)
    ) {
      throw new Error(
        'Baseline contains a case with an invalid identity or outcome.'
      )
    }
    if (
      result.measurements?.some(
        measurement => !validMeasurement(measurement)
      ) ||
      result.evidence?.some(
        reference =>
          !reference ||
          typeof reference.kind !== 'string' ||
          typeof reference.id !== 'string'
      )
    ) {
      throw new Error(
        `Case ${result.caseId} has malformed measurement or evidence references.`
      )
    }
    if (index.has(caseKey(result)))
      throw new Error(
        `Duplicate case identity: ${result.caseId} / ${result.capabilityId} / ${result.intervention}`
      )
    index.set(caseKey(result), result)
  }
  return index
}

/** Keep the pairing and disposition rules identical to Foundry functional_baseline.compare_runs. */
export function compareRuns(
  reference: BaselineRun,
  candidate: BaselineRun,
  referenceWire?: RecordedBaselineWire,
  candidateWire?: RecordedBaselineWire
): Comparison {
  const old = validateRun(reference)
  const next = validateRun(candidate)
  const oldWire = wireIndex(referenceWire)
  const nextWire = wireIndex(candidateWire)
  const a = reference.manifest
  const b = candidate.manifest
  const oldSettings = a.settings ?? {}
  const newSettings = b.settings ?? {}
  const compatibility = {
    corpus_version: a.corpusVersion === b.corpusVersion,
    protocol_version: a.protocolVersion === b.protocolVersion,
    profile: a.profile === b.profile,
    corpus_sha256:
      typeof oldSettings.corpus_sha256 === 'string' &&
      !!oldSettings.corpus_sha256 &&
      oldSettings.corpus_sha256 === newSettings.corpus_sha256,
  }
  const compatible = Object.values(compatibility).every(Boolean)
  const identityFor = (key: string) => old.get(key) ?? next.get(key)!
  const keys = [...new Set([...old.keys(), ...next.keys()])].sort((a, b) => {
    const left = identityFor(a)
    const right = identityFor(b)
    return (
      compareKeys(left.caseId, right.caseId) ||
      compareKeys(left.capabilityId, right.capabilityId) ||
      compareKeys(left.intervention, right.intervention)
    )
  })
  const correct = new Set<Outcome>(['passed', 'abstained'])
  const pairs: CasePair[] = keys.map(key => {
    const before = old.get(key)
    const after = next.get(key)
    const identity = before ?? after!
    const expectedChanged = !!(
      before &&
      after &&
      !equals(before.expected, after.expected)
    )
    let disposition: Disposition = 'unchanged'
    if (!compatible) disposition = 'incomparable'
    else if (!before || !after) disposition = 'unpaired'
    else if (expectedChanged) disposition = 'incomparable'
    else if (before.outcome !== after.outcome) {
      if (before.outcome === 'failed' && correct.has(after.outcome))
        disposition = 'improved'
      else if (correct.has(before.outcome) && after.outcome === 'failed')
        disposition = 'regressed'
      else disposition = 'outcome-changed'
    } else if (!equals(before.observed, after.observed))
      disposition = 'observations-changed'
    return {
      key,
      caseId: identity.caseId,
      capabilityId: identity.capabilityId,
      intervention: identity.intervention,
      familyId:
        before && after && before.familyId !== after.familyId
          ? `${before.familyId} ↔ ${after.familyId}`
          : identity.familyId,
      disposition,
      reference: before,
      candidate: after,
      referenceWire: oldWire.get(key),
      candidateWire: nextWire.get(key),
      expectedChanged,
    }
  })
  const changedSettings = [
    ...new Set([...Object.keys(oldSettings), ...Object.keys(newSettings)]),
  ]
    .sort(compareKeys)
    .filter(key => !equals(oldSettings[key], newSettings[key]))
    .map(key => ({
      label: key,
      reference: oldSettings[key] ?? null,
      candidate: newSettings[key] ?? null,
    }))
  return {
    reference,
    candidate,
    referenceWire,
    candidateWire,
    compatibility,
    compatible,
    changedSettings,
    pairs,
  }
}

export type Counts = Record<Outcome, number> & {
  total: number
  graded: number
  families: number
  cases: number
}

export function countResults(results: CaseResult[]): Counts {
  const counts: Counts = {
    passed: 0,
    abstained: 0,
    failed: 0,
    error: 0,
    integrity_violation: 0,
    unmeasured: 0,
    total: results.length,
    graded: 0,
    families: 0,
    cases: 0,
  }
  for (const result of results) counts[result.outcome]++
  counts.graded = counts.passed + counts.abstained + counts.failed
  counts.families = new Set(results.map(result => result.familyId)).size
  counts.cases = new Set(results.map(result => result.caseId)).size
  return counts
}

export const DISPOSITIONS: Disposition[] = [
  'improved',
  'regressed',
  'outcome-changed',
  'observations-changed',
  'unpaired',
  'incomparable',
  'unchanged',
]

export function countDispositions(pairs: CasePair[]) {
  const counts = Object.fromEntries(
    DISPOSITIONS.map(key => [key, 0])
  ) as Record<Disposition, number>
  for (const pair of pairs) counts[pair.disposition]++
  return counts
}

export function groupPairs(pairs: CasePair[], byFamily: boolean) {
  const groups = new Map<
    string,
    {
      capabilityId: string
      intervention: string
      familyId?: string
      pairs: CasePair[]
    }
  >()
  for (const pair of pairs) {
    const key = JSON.stringify([
      pair.capabilityId,
      pair.intervention,
      byFamily ? pair.familyId : '',
    ])
    const group = groups.get(key) ?? {
      capabilityId: pair.capabilityId,
      intervention: pair.intervention,
      familyId: byFamily ? pair.familyId : undefined,
      pairs: [],
    }
    group.pairs.push(pair)
    groups.set(key, group)
  }
  return [...groups.values()].sort((a, b) =>
    compareKeys(
      `${a.capabilityId}:${a.intervention}:${a.familyId ?? ''}`,
      `${b.capabilityId}:${b.intervention}:${b.familyId ?? ''}`
    )
  )
}

export type Metric = {
  key: string
  name: string
  unit: string
  capabilityId: string
  intervention: string
}
export type MetricRow = {
  pair: CasePair
  reference: number[]
  candidate: number[]
  delta?: number
}
function metricKey(measurement: Measurement, pair: CasePair) {
  return JSON.stringify([
    measurement.name,
    measurement.unit,
    pair.capabilityId,
    pair.intervention,
  ])
}
function validMeasurement(value: Measurement) {
  return (
    value != null &&
    typeof value.name === 'string' &&
    typeof value.unit === 'string' &&
    Number.isFinite(value.value)
  )
}

export function availableMetrics(pairs: CasePair[]): Metric[] {
  const metrics = new Map<string, Metric>()
  for (const pair of pairs)
    for (const result of [pair.reference, pair.candidate])
      for (const measure of result?.measurements ?? []) {
        if (!validMeasurement(measure)) continue
        const key = metricKey(measure, pair)
        metrics.set(key, {
          key,
          name: measure.name,
          unit: measure.unit,
          capabilityId: pair.capabilityId,
          intervention: pair.intervention,
        })
      }
  return [...metrics.values()].sort((a, b) => compareKeys(a.key, b.key))
}

export function metricRows(pairs: CasePair[], metric: Metric): MetricRow[] {
  function samples(pair: CasePair, result?: CaseResult) {
    return (result?.measurements ?? [])
      .filter(
        value =>
          validMeasurement(value) && metricKey(value, pair) === metric.key
      )
      .map(value => value.value)
  }
  return pairs.flatMap(pair => {
    const reference = samples(pair, pair.reference)
    const candidate = samples(pair, pair.candidate)
    if (!reference.length && !candidate.length) return []
    const delta =
      pair.disposition !== 'incomparable' &&
      pair.disposition !== 'unpaired' &&
      reference.length === 1 &&
      candidate.length === 1
        ? candidate[0] - reference[0]
        : undefined
    return [{ pair, reference, candidate, delta }]
  })
}

export function describeSamples(samples: number[]) {
  if (!samples.length) return { count: 0 }
  const sorted = [...samples].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return {
    count: sorted.length,
    min: sorted[0],
    median:
      sorted.length % 2
        ? sorted[middle]
        : (sorted[middle - 1] + sorted[middle]) / 2,
    max: sorted[sorted.length - 1],
  }
}

function wireCase(result?: CaseResult) {
  if (!result) return null
  const wire = CaseResultToJSON(result)
  return {
    ...wire,
    expected: result.expected ?? null,
    observed: result.observed ?? null,
    reason: result.reason ?? null,
    measurements: wire.measurements ?? [],
    evidence: wire.evidence ?? [],
  }
}

export function wirePair(pair: CasePair) {
  return {
    case_id: pair.caseId,
    capability_id: pair.capabilityId,
    intervention: pair.intervention,
    disposition: pair.disposition,
    reference: pair.referenceWire ?? wireCase(pair.reference),
    candidate: pair.candidateWire ?? wireCase(pair.candidate),
  }
}

/** Foundry comparison JSON preserves the matching rules and per-case source records. */
export function comparisonReport(comparison: Comparison) {
  return {
    schema_version: 1,
    reference_run_id: comparison.reference.manifest.runId,
    candidate_run_id: comparison.candidate.manifest.runId,
    compatibility: comparison.compatibility,
    changed_settings: Object.fromEntries(
      comparison.changedSettings.map(item => [
        item.label,
        { reference: item.reference, candidate: item.candidate },
      ])
    ),
    pairs: comparison.pairs.map(wirePair),
  }
}

function reportManifests(comparison: Comparison) {
  return {
    reference_manifest:
      comparison.referenceWire?.manifest ??
      RunManifestToJSON(comparison.reference.manifest),
    candidate_manifest:
      comparison.candidateWire?.manifest ??
      RunManifestToJSON(comparison.candidate.manifest),
  }
}

/** Self-contained report with source manifests and the canonical comparison. */
export function fullComparisonReport(comparison: Comparison) {
  return {
    schema_version: 1,
    ...reportManifests(comparison),
    comparison: comparisonReport(comparison),
  }
}

export function caseReport(comparison: Comparison, pair: CasePair) {
  return {
    schema_version: 1,
    ...reportManifests(comparison),
    compatibility: comparison.compatibility,
    pair: wirePair(pair),
  }
}
