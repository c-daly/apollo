import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import {
  CognitiveInspectionApi as SophiaApi,
  Configuration as SophiaConfig,
  type InspectionRecord,
} from '@logos/sophia-sdk'
import {
  CognitiveInspectionApi as HermesApi,
  Configuration as HermesConfig,
} from '@logos/hermes-sdk'
import {
  CognitiveInspectionClient,
  importRecordedInvestigation,
  orderedRecords,
} from '../lib/cognitive-inspection'
import CognitiveInvestigation from './CognitiveInvestigation'

const correlation = {
  lifeId: 'life-1',
  conversationId: 'conv-1',
  requestId: 'req-1',
  eventId: 'e1',
  sequence: 2,
  observedAt: new Date('2026-01-01T12:00:00Z'),
}
const receipt: InspectionRecord = {
  producer: 'sophia',
  recordId: 'e1',
  correlation,
  availability: 'available',
  outcome: 'committed',
  detail: {
    kind: 'receipt',
    role: 'association_query',
    status: 'committed',
    experienceKind: 'proposal',
  },
}
const association: InspectionRecord = {
  ...receipt,
  outcome: 'abstained',
  detail: {
    kind: 'association',
    status: 'ambiguous',
    candidateCount: 3,
    distinctExtraCount: 2,
  },
  references: [
    { kind: 'inspection_record', id: 'delivery-stage:abc', lifeId: 'life-1' },
  ],
}

function ownerClient() {
  return {
    scopes: vi.fn(async () => ({ scopes: [], availability: 'available' })),
    timeline: vi.fn(async (owner: string) => {
      if (owner === 'hermes') throw new Error('Hermes not reachable')
      return { records: [receipt], availability: 'available', highWatermark: 2 }
    }),
    event: vi.fn(async () => association),
    eventById: vi.fn(async () => ({
      ...receipt,
      recordId: 'delivery-stage:abc',
      detail: { kind: 'delivery', status: 'queued' },
    })),
    readback: vi.fn(async () => ({
      recordId: 'e1',
      correlation,
      availability: 'available',
      source: 'verified_retained',
      content: 'retained prompt',
    })),
  }
}

function mount(client: ReturnType<typeof ownerClient>) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter
        initialEntries={[
          '/investigate?conversation_id=conv-1&request_id=req-1',
        ]}
      >
        <CognitiveInvestigation
          inspectionClient={client as unknown as CognitiveInspectionClient}
        />
      </MemoryRouter>
    </QueryClientProvider>
  )
}

const wire = {
  schema_version: 1,
  producer: 'sophia',
  record_id: 'e1:receipt',
  outcome: 'committed',
  availability: 'available',
  correlation: {
    life_id: 'life-1',
    conversation_id: 'conv-1',
    request_id: 'req-1',
    event_id: 'e1',
    sequence: 2,
    run_id: 'run-1',
    case_id: 'unique.probe',
    observed_at: '2026-01-01T12:00:00Z',
  },
  detail: {
    kind: 'receipt',
    status: 'committed',
    experience_kind: 'proposal',
    role: 'association_query',
  },
  references: [{ kind: 'graph_node', id: 'node-1' }],
}
const baseline = {
  schema_version: 1,
  manifest: {
    run_id: 'run-1',
    corpus_version: '1',
    protocol_version: '1',
    profile: 'ordinary',
    started_at: '2026-01-01T12:00:00Z',
    revisions: { sophia: 'abc' },
  },
  cases: [],
}
const readback = {
  schema_version: 1,
  record_id: 'e1:receipt',
  correlation: wire.correlation,
  source: 'verified_retained',
  availability: 'available',
  content: 'offline material',
}
function file(name: string, value: unknown) {
  return new File([JSON.stringify(value)], name, { type: 'application/json' })
}

describe('cognitive investigation', () => {
  it('uses owner-specific authenticated canonical SDK filters and decodes wire records', async () => {
    const fetchApi = vi.fn<typeof fetch>(
      async () =>
        new Response(
          JSON.stringify({
            schema_version: 1,
            records: [wire],
            availability: 'available',
          })
        )
    )
    const client = new CognitiveInspectionClient(
      new SophiaApi(
        new SophiaConfig({
          basePath: 'http://sophia.invalid',
          accessToken: 's-token',
          fetchApi,
        })
      ),
      new HermesApi(
        new HermesConfig({
          basePath: 'http://hermes.invalid',
          accessToken: 'h-token',
          fetchApi,
        })
      )
    )
    const scope = {
      lifeId: 'life-1',
      conversationId: 'conv-1',
      requestId: 'req-1',
    }
    const page = await client.timeline('sophia', scope, 'cursor1', 17)
    await client.timeline('hermes', scope, 'cursor2', 17)
    const [sophiaCall, hermesCall] = fetchApi.mock.calls
    const sUrl = new URL(String(sophiaCall[0]))
    const hUrl = new URL(String(hermesCall[0]))
    expect(sUrl.pathname).toBe('/diagnostics/cognition/timeline')
    expect(sUrl.searchParams.get('life_id')).toBe('life-1')
    expect(sUrl.searchParams.get('after_sequence')).toBe('17')
    expect(sUrl.searchParams.get('cursor')).toBe('cursor1')
    expect(hUrl.searchParams.has('life_id')).toBe(false)
    expect(hUrl.searchParams.has('after_sequence')).toBe(false)
    expect(hUrl.searchParams.get('conversation_id')).toBe('conv-1')
    expect(hUrl.searchParams.get('request_id')).toBe('req-1')
    expect(new Headers(sophiaCall[1]?.headers).get('Authorization')).toBe(
      'Bearer s-token'
    )
    expect(new Headers(hermesCall[1]?.headers).get('Authorization')).toBe(
      'Bearer h-token'
    )
    expect(page.records?.[0].correlation.eventId).toBe('e1')
  })

  it('renders real owner status, scoped detail, retained material, and linked delivery stages', async () => {
    const client = ownerClient()
    mount(client)
    expect(await screen.findByText(/Hermes not reachable/)).toBeTruthy()
    fireEvent.click(
      await screen.findByRole('button', { name: /association query committed/ })
    )
    const panel = screen.getByRole('complementary', {
      name: 'Selected event evidence',
    })
    await within(panel).findByText('Association decision')
    expect(within(panel).getByText('ambiguous')).toBeTruthy()
    expect(
      within(panel).getByText('Distinct extras').nextSibling?.textContent
    ).toBe('2')
    fireEvent.click(
      within(panel).getByRole('button', { name: 'Read retained material' })
    )
    expect(await within(panel).findByText('retained prompt')).toBeTruthy()
    fireEvent.click(
      within(panel).getByRole('button', { name: 'delivery-stage:abc' })
    )
    await waitFor(() =>
      expect(client.eventById).toHaveBeenCalledWith(
        'sophia',
        'delivery-stage:abc',
        'life-1'
      )
    )
    expect(await within(panel).findByText('queued')).toBeTruthy()
  })

  it('loads recorded events and retained material without querying their live owners', async () => {
    const client = ownerClient()
    mount(client)
    await screen.findByText(/Hermes not reachable/)
    fireEvent.click(screen.getByRole('button', { name: 'Recorded' }))
    client.timeline.mockClear()
    fireEvent.change(screen.getByLabelText(/Load baseline.json/), {
      target: {
        files: [
          file('baseline.json', baseline),
          file('inspection.json', { schema_version: 1, records: [wire] }),
          file('readbacks.json', [readback]),
        ],
      },
    })
    fireEvent.click(
      await screen.findByRole('button', { name: /association query committed/ })
    )
    expect(await screen.findByText('offline material')).toBeTruthy()
    const graphLink = screen.getByRole('link', { name: 'node-1' })
    expect(graphLink.getAttribute('href')).toBe(
      '/explorer?node=node-1&inspection=1'
    )
    expect(graphLink.getAttribute('target')).toBe('_blank')
    expect(graphLink.getAttribute('rel')).toBe('noopener noreferrer')
    expect(client.event).not.toHaveBeenCalled()
    expect(client.readback).not.toHaveBeenCalled()
    expect(client.timeline).not.toHaveBeenCalled()
  })

  it('rejects malformed baseline cases without discarding valid inspection records', async () => {
    const client = ownerClient()
    mount(client)
    await screen.findByText(/Hermes not reachable/)
    fireEvent.click(screen.getByRole('button', { name: 'Recorded' }))
    const upload = screen.getByLabelText(/Load baseline.json/)
    const malformed = file('baseline.json', { ...baseline, cases: [null] })
    fireEvent.change(upload, { target: { files: [malformed] } })
    expect((await screen.findByRole('alert')).textContent).toMatch(
      /baseline.json: Baseline contains a case/
    )
    fireEvent.change(upload, {
      target: {
        files: [
          malformed,
          file('inspection.json', { schema_version: 1, records: [wire] }),
        ],
      },
    })
    expect(
      await screen.findByText(/baseline.json: Baseline contains a case/)
    ).toBeTruthy()
    expect(
      await screen.findByRole('button', { name: /association query committed/ })
    ).toBeTruthy()
  })

  it('rejects cross-run evidence and preserves recorded chronology', async () => {
    const result = await importRecordedInvestigation([
      file('baseline.json', baseline),
      file('inspection.json', {
        schema_version: 1,
        records: [
          wire,
          {
            ...wire,
            record_id: 'foreign',
            correlation: { ...wire.correlation, run_id: 'run-2' },
          },
        ],
      }),
      file('readbacks.json', [readback]),
    ])
    expect(result.records).toHaveLength(1)
    expect(result.readbacks.size).toBe(1)
    expect(result.warnings[0]).toMatch(/different run ID/)
    expect(
      orderedRecords([
        { owner: 'sophia', record: receipt },
        { owner: 'sophia', record: receipt },
      ])
    ).toHaveLength(1)
  })
})
