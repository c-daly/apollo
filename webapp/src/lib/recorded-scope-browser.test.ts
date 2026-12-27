import { describe, expect, it } from 'vitest'
import {
  groupCapturedScopes,
  inRecordedScope,
  readRecordedScope,
  recordedScopeParams,
  summarizeCapture,
} from './recorded-scope-browser'
import type { ObservedRecord } from './cognitive-inspection'

function occurrence(
  runId: string | null,
  lifeId: string | null
): ObservedRecord {
  return {
    owner: 'sophia',
    record: {
      producer: 'sophia',
      recordId: 'record',
      correlation: {
        conversationId: 'conversation',
        requestId: 'request',
        eventId: 'event',
        runId,
        lifeId,
        sequence: 2,
        occurredAt: new Date('2026-01-01T00:00:00Z'),
      },
      outcome: 'committed',
      detail: {
        kind: 'receipt',
        status: 'committed',
        role: 'association_query',
      },
    },
  }
}

describe('recorded scope browser', () => {
  it('keeps different runs and missing life identities separate and deduplicates exact captures', () => {
    const first = occurrence('run-a', 'life')
    const second = occurrence('run-b', 'life')
    const third = occurrence('run-a', null)
    const records = [first, first, second, third]
    expect(groupCapturedScopes(records, {})).toHaveLength(3)
    expect(groupCapturedScopes(records, { lifeId: 'life' })).toHaveLength(2)
    const summary = summarizeCapture(records, {
      runId: 'run-a',
      lifeId: 'life',
    })
    expect(summary).toMatchObject({
      records: 1,
      receipts: 1,
      associationRecords: 0,
      requestCount: 1,
      firstSequence: 2,
    })
    expect(summary.associationStatuses).toEqual({})
    expect(summarizeCapture(records, {}).firstSequence).toBeUndefined()
    expect(
      summarizeCapture(records, { lifeId: 'life' }).firstSequence
    ).toBeUndefined()
    expect(
      summarizeCapture(records, { runId: 'run-a', lifeId: null }).firstSequence
    ).toBeUndefined()
  })

  it('round trips explicit unavailable run and life identity without broadening the scope', () => {
    const scope = { runId: null, lifeId: null, conversationId: 'conversation' }
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(recordedScopeParams(scope))) {
      if (value !== undefined) params.set(key, value)
    }
    expect(readRecordedScope(params)).toEqual(scope)
    expect(inRecordedScope(occurrence(null, null), scope)).toBe(true)
    expect(inRecordedScope(occurrence('run-a', null), scope)).toBe(false)
    expect(inRecordedScope(occurrence(null, 'life'), scope)).toBe(false)
  })
})
