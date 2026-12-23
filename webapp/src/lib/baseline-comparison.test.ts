import { describe, it, expect } from 'vitest'
import { BaselineRunFromJSON } from '@logos/sophia-sdk'
import type { BaselineRun, CaseResult } from '@logos/sophia-sdk'
import {
  compareRuns,
  comparisonReport,
  fullComparisonReport,
  countResults,
  groupPairs,
  availableMetrics,
  metricRows,
  describeSamples,
} from './baseline-comparison'

function result(
  caseId: string,
  outcome: CaseResult['outcome'],
  observed: unknown = null,
  expected: unknown = { answer: 'X', controls: [1, 2] }
): CaseResult {
  return {
    caseId,
    familyId: caseId.split('.')[0],
    capabilityId: 'association.shared_mention',
    intervention: 'actual-selection',
    outcome,
    expected,
    observed,
    reason: null,
    measurements: [],
    evidence: [],
  }
}
function run(id: string, cases: CaseResult[]): BaselineRun {
  return {
    schemaVersion: 1,
    manifest: {
      schemaVersion: 1,
      runId: id,
      corpusVersion: 'fixture-1',
      protocolVersion: 'fixture-1',
      profile: 'ordinary-controlled',
      startedAt: new Date('2026-01-01T00:00:00Z'),
      revisions: {},
      settings: { corpus_sha256: 'fixture-sha', seed: 42 },
    },
    cases,
  }
}

function freeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    for (const child of Object.values(value)) freeze(child)
    Object.freeze(value)
  }
  return value
}

describe('paired baseline comparison', () => {
  it('matches grader expectations and reports gains, losses, unmeasured, observations and unpaired records independently', () => {
    const reference = freeze(
      run('reference', [
        result('f.a', 'failed'),
        result('f.b', 'passed'),
        result('f.c', 'unmeasured'),
        result('f.d', 'passed', { answer: 'A' }),
        result('f.e', 'passed'),
        result('f.f', 'passed'),
      ])
    )
    const candidate = freeze(
      run('candidate', [
        result('f.a', 'abstained'),
        result('f.b', 'failed'),
        result('f.c', 'passed'),
        result(
          'f.d',
          'passed',
          { answer: 'B' },
          { controls: [1, 2], answer: 'X' }
        ),
        result('f.e', 'failed', null, { answer: 'Y' }),
        result('f.g', 'passed'),
      ])
    )
    const comparison = compareRuns(reference, candidate)
    expect(comparison.compatible).toBe(true)
    expect(
      comparison.pairs.map(pair => [pair.caseId, pair.disposition])
    ).toEqual([
      ['f.a', 'improved'],
      ['f.b', 'regressed'],
      ['f.c', 'outcome-changed'],
      ['f.d', 'observations-changed'],
      ['f.e', 'incomparable'],
      ['f.f', 'unpaired'],
      ['f.g', 'unpaired'],
    ])
    expect(comparison.pairs[4].expectedChanged).toBe(true)
    expect(countResults(reference.cases)).toMatchObject({
      total: 6,
      graded: 5,
      passed: 4,
      failed: 1,
      unmeasured: 1,
      families: 1,
      cases: 6,
    })
    expect(groupPairs(comparison.pairs, true)).toHaveLength(1)
    expect(reference.cases[0].outcome).toBe('failed')
    expect(candidate.cases[0].outcome).toBe('abstained')
  })
  it('blocks optional/ordinary protocol comparisons, missing fingerprints and duplicate identities', () => {
    const a = run('a', [result('f.a', 'failed')])
    const b = run('b', [result('f.b', 'passed')])
    b.manifest.profile = 'optional-connected-model'
    expect(compareRuns(a, b).pairs.map(pair => pair.disposition)).toEqual([
      'incomparable',
      'incomparable',
    ])
    expect(compareRuns(a, b).compatibility.profile).toBe(false)
    b.manifest.profile = a.manifest.profile
    b.manifest.settings = {}
    expect(compareRuns(a, b).compatibility.corpus_sha256).toBe(false)
    expect(() =>
      compareRuns(
        a,
        run('duplicate', [result('f.a', 'passed'), result('f.a', 'failed')])
      )
    ).toThrow(/Duplicate case identity/)
  })
  it('uses exact matching metric names, units and conditions, and never imputes samples or ambiguous deltas', () => {
    const a = result('f.a', 'passed'),
      b = result('f.a', 'passed'),
      c = result('f.b', 'unmeasured'),
      d = result('f.b', 'passed')
    a.measurements = [
      { name: 'duration', unit: 'seconds', value: 0 },
      { name: 'size', unit: 'bytes', value: 42 },
    ]
    b.measurements = [
      { name: 'duration', unit: 'seconds', value: 3 },
      { name: 'size', unit: 'KiB', value: 1 },
    ]
    d.measurements = [
      { name: 'duration', unit: 'seconds', value: 5 },
      { name: 'duration', unit: 'seconds', value: 6 },
    ]
    const extra = { ...a, intervention: 'different-condition' }
    const comparison = compareRuns(run('a', [a, c, extra]), run('b', [b, d]))
    const metrics = availableMetrics(comparison.pairs)
    expect(metrics).toHaveLength(5)
    const rows = metricRows(
      comparison.pairs,
      metrics.find(
        metric =>
          metric.name === 'duration' &&
          metric.intervention === 'actual-selection'
      )!
    )
    expect(rows.map(row => [row.reference, row.candidate, row.delta])).toEqual([
      [[0], [3], 3],
      [[], [5, 6], undefined],
    ])
    expect(describeSamples([0, 3, 5, 6])).toEqual({
      count: 4,
      min: 0,
      median: 4,
      max: 6,
    })
    expect(describeSamples([])).toEqual({ count: 0 })
  })
  it('exports the canonical runner comparison fields and case evidence', () => {
    const wire = (id: string, outcome: string) => ({
      schema_version: 1,
      manifest: {
        schema_version: 1,
        run_id: id,
        corpus_version: '1',
        protocol_version: '1',
        profile: 'ordinary-controlled',
        started_at: '2026-01-01T00:00:00Z',
        revisions: {},
        settings: { corpus_sha256: 'hash', mode: id },
      },
      cases: [
        {
          case_id: 'f.a',
          family_id: 'f',
          capability_id: 'association',
          intervention: 'actual',
          outcome,
          expected: null,
          observed: null,
          reason: null,
          measurements: [],
          evidence: [
            {
              kind: 'artifact',
              id: 'case.json',
              digest: 'sha',
              ...(id === 'a'
                ? { life_id: null, label: null, relation: null }
                : {}),
            },
          ],
        },
      ],
    })
    const reference = wire('a', 'passed'),
      candidate = wire('b', 'failed')
    const comparison = compareRuns(
      BaselineRunFromJSON(reference),
      BaselineRunFromJSON(candidate),
      reference,
      candidate
    )
    const report = comparisonReport(comparison)
    expect(JSON.parse(JSON.stringify(report))).toEqual({
      schema_version: 1,
      reference_run_id: 'a',
      candidate_run_id: 'b',
      compatibility: {
        corpus_version: true,
        protocol_version: true,
        profile: true,
        corpus_sha256: true,
      },
      changed_settings: { mode: { reference: 'a', candidate: 'b' } },
      pairs: [
        {
          case_id: 'f.a',
          capability_id: 'association',
          intervention: 'actual',
          disposition: 'regressed',
          reference: reference.cases[0],
          candidate: candidate.cases[0],
        },
      ],
    })
    expect(fullComparisonReport(comparison)).toEqual({
      schema_version: 1,
      reference_manifest: reference.manifest,
      candidate_manifest: candidate.manifest,
      comparison: report,
    })
  })
})
