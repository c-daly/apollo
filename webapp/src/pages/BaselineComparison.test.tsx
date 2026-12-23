import {
  render,
  screen,
  fireEvent,
  within,
  waitFor,
} from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { BaselineComparisonProvider } from '../lib/baseline-comparison-store'
import BaselineComparison from './BaselineComparison'

function artifact(name: string, content: unknown) {
  return new File([JSON.stringify(content)], name, { type: 'application/json' })
}
function baseline(runId: string, outcome: string) {
  return {
    schema_version: 1,
    manifest: {
      schema_version: 1,
      run_id: runId,
      corpus_version: 'fixture',
      protocol_version: 'fixture',
      profile: 'ordinary-controlled',
      started_at: '2026-01-01T00:00:00Z',
      revisions: { sophia: 'ui-only-fixture' },
      settings: {
        corpus_sha256: 'fixture-hash',
        fixture: 'UI-only synthetic fixture',
      },
    },
    cases: [
      {
        case_id: 'unique.probe',
        family_id: 'unique',
        capability_id: 'association.shared_mention',
        intervention: 'actual-selection',
        outcome,
        expected: { status: 'accepted' },
        observed: { status: outcome === 'failed' ? 'miss' : 'accepted' },
        measurements: [
          {
            name: 'roundtrip',
            unit: 'seconds',
            value: outcome === 'failed' ? 2 : 1,
          },
        ],
        evidence: [
          {
            kind: 'occurrence',
            id: `${runId}-event`,
            relation: 'recorded_decision',
            life_id: `${runId}-life`,
          },
        ],
      },
    ],
  }
}
function inspection(runId: string, role: string, suffix = '') {
  const eventId = `${runId}-event${suffix}`
  const correlation = {
    run_id: runId,
    case_id: 'unique.probe',
    life_id: `${runId}-life`,
    event_id: eventId,
    conversation_id: `${runId}-conversation`,
    sequence: 1,
    observed_at: '2026-01-01T00:00:00Z',
  }
  const receipt = {
    schema_version: 1,
    producer: 'sophia',
    record_id: `${eventId}:receipt`,
    correlation,
    outcome: 'committed',
    availability: 'available',
    detail: {
      kind: 'receipt',
      role: 'association_query',
      status: 'committed',
      experience_kind: 'proposal',
    },
  }
  const decision = {
    ...receipt,
    record_id: `${eventId}:decision`,
    outcome: role,
    detail: {
      kind: 'association',
      status: role,
      candidate_count: role === 'accepted' ? 1 : 0,
    },
  }
  return [
    {
      schema_version: 1,
      availability: 'available',
      records: [receipt, decision],
    },
    [
      {
        schema_version: 1,
        record_id: receipt.record_id,
        correlation,
        availability: 'available',
        source: 'verified_retained',
        content: `${runId} retained content`,
      },
    ],
  ]
}
function load(label: string, files: File[]) {
  fireEvent.change(screen.getByLabelText(label), { target: { files } })
}

it('compares independent run files, attaches evidence separately, drills into both timelines, and exports a case', async () => {
  render(
    <MemoryRouter>
      <BaselineComparisonProvider>
        <BaselineComparison />
      </BaselineComparisonProvider>
    </MemoryRouter>
  )
  load('Reference baseline.json', [
    artifact('baseline.json', baseline('reference', 'passed')),
  ])
  load('Candidate baseline.json', [
    artifact('baseline.json', baseline('candidate', 'failed')),
  ])
  await screen.findByText('Protocol matched')
  const [refInspection, refReadbacks] = inspection('reference', 'accepted')
  const [candInspection, candReadbacks] = inspection('candidate', 'miss')
  load('Reference inspection and readbacks', [
    artifact('inspection.json', refInspection),
  ])
  await waitFor(() =>
    expect(
      within(screen.getByRole('region', { name: 'Reference run' })).getByText(
        /2 inspection records/
      )
    ).toBeTruthy()
  )
  const [additionalInspection] = inspection('reference', 'accepted', '-later')
  load('Reference inspection and readbacks', [
    artifact('inspection.json', additionalInspection),
  ])
  await waitFor(() =>
    expect(
      within(screen.getByRole('region', { name: 'Reference run' })).getByText(
        /4 inspection records/
      )
    ).toBeTruthy()
  )
  load('Reference inspection and readbacks', [
    artifact('readbacks.json', refReadbacks),
  ])
  load('Candidate inspection and readbacks', [
    artifact('inspection.json', candInspection),
    artifact('readbacks.json', candReadbacks),
  ])
  await waitFor(() =>
    expect(
      within(screen.getByRole('region', { name: 'Candidate run' })).getByText(
        /1 readbacks/
      )
    ).toBeTruthy()
  )
  const caseButton = screen.getAllByRole('button', { name: 'unique.probe' })[0]
  fireEvent.click(caseButton)
  const refPanel = screen.getByRole('region', {
    name: 'Reference case evidence',
  })
  const candPanel = screen.getByRole('region', {
    name: 'Candidate case evidence',
  })
  expect(
    await within(refPanel).findByText('reference retained content')
  ).toBeTruthy()
  expect(
    await within(candPanel).findByText('candidate retained content')
  ).toBeTruthy()
  expect(within(refPanel).getByText('Association decision')).toBeTruthy()
  expect(within(candPanel).getByText('Association decision')).toBeTruthy()
  expect(screen.getByText(/1 of 1 case identities/)).toBeTruthy()
  expect(screen.getByText('Protocol matched')).toBeTruthy()
  expect(
    screen.getByLabelText('Per-case recorded measurement plot')
  ).toBeTruthy()
  const create = vi.fn(() => 'blob:test')
  const revoke = vi.fn()
  const RealURL = URL
  vi.stubGlobal(
    'URL',
    class extends RealURL {
      static createObjectURL = create
      static revokeObjectURL = revoke
    }
  )
  vi.useFakeTimers()
  const click = vi
    .spyOn(HTMLAnchorElement.prototype, 'click')
    .mockImplementation(() => undefined)
  fireEvent.click(
    screen.getByRole('button', { name: 'Export selected case JSON' })
  )
  expect(create).toHaveBeenCalledTimes(1)
  expect(click).toHaveBeenCalledTimes(1)
  fireEvent.click(
    screen.getByRole('button', { name: 'Export report with manifests' })
  )
  expect(create).toHaveBeenCalledTimes(2)
  expect(click).toHaveBeenCalledTimes(2)
  vi.runAllTimers()
  vi.useRealTimers()
  click.mockRestore()
  vi.unstubAllGlobals()
})
