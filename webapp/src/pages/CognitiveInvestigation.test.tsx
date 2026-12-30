import {
  render,
  act,
  screen,
  fireEvent,
  waitFor,
  within,
} from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  Link,
  MemoryRouter,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import {
  CognitiveInspectionApi as SophiaApi,
  Configuration as SophiaConfig,
  type InspectionRecord,
  type InspectionScopeSummary,
} from '@logos/sophia-sdk'
import {
  CognitiveInspectionApi as HermesApi,
  Configuration as HermesConfig,
} from '@logos/hermes-sdk'
import {
  CognitiveInspectionClient,
  importRecordedInvestigation,
  MAX_RECORDED_BYTES,
  orderedRecords,
  type BrowseKind,
  type BrowsePage,
  type InspectionScope,
} from '../lib/cognitive-inspection'
import {
  combineRecorded,
  resolveRecordReference,
  recordedIdentity,
} from '../lib/investigation-navigation'
import CognitiveInvestigation from './CognitiveInvestigation'
import { InvestigationNavLink } from '../components/cognition/InvestigationNavLink'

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
    browse: vi.fn<
      (
        kind: BrowseKind,
        scope: InspectionScope,
        cursor?: string,
        legacy?: boolean
      ) => Promise<BrowsePage>
    >(async () => ({ items: [], availability: 'available' })),
    interactions: vi.fn(async () => ({
      records: [],
      availability: 'available',
    })),
    vector: vi.fn(),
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

const wholeSummary: InspectionScopeSummary = {
  throughSequence: 100,
  occurrenceCount: 100,
  completedCount: 99,
  indexedCount: 94,
  firstSequence: 1,
  lastSequence: 100,
  firstOccurredAt: new Date('2026-01-01T12:00:00Z'),
  lastOccurredAt: new Date('2026-01-01T15:00:00Z'),
  conversationCount: 4,
  requestCount: 20,
  roleCounts: { observation: 40, association_query: 3 },
  experienceKindCounts: { proposal: 40 },
  sourceCounts: { hermes: 40 },
  associationQueryCount: 3,
  associationStatusCounts: { accepted: 1, ambiguous: 1 },
  graphAnnotationCount: 5,
  graphResultCount: 2,
  graphStoredNodeCount: 6,
  graphStoredEdgeCount: 3,
}

function LocationDisplay() {
  const location = useLocation()
  return (
    <output data-testid="location">
      {location.pathname}
      {location.search}
    </output>
  )
}

function mount(
  client: ReturnType<typeof ownerClient>,
  entry = '/investigate?conversation_id=conv-1&request_id=req-1'
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[entry]}>
        <LocationDisplay />
        <InvestigationNavLink />
        <Link to="/">Dashboard</Link>
        <Routes>
          <Route path="/" element={<h1>Dashboard page</h1>} />
          <Route
            path="/investigate"
            element={
              <CognitiveInvestigation
                inspectionClient={
                  client as unknown as CognitiveInspectionClient
                }
              />
            }
          />
        </Routes>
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
  it('browses paginated life and conversation summaries, then drills into one turn and its event', async () => {
    const client = ownerClient()
    client.browse.mockImplementation(async (kind, scope, cursor) => {
      if (kind === 'life')
        return {
          items: [
            { kind, id: 'life-1', lifeId: 'life-1', summary: wholeSummary },
          ],
          availability: 'available',
        }
      if (kind === 'conversation') {
        const item = {
          kind,
          id: 'conv-1',
          lifeId: 'life-1',
          summary: {
            ...wholeSummary,
            firstSequence: 4,
            lastSequence: 30,
            occurrenceCount: 20,
            completedCount: 20,
            indexedCount: 20,
            conversationCount: 1,
            requestCount: 2,
          },
        }
        if (scope.conversationId)
          return { items: [item], availability: 'available' }
        if (cursor === 'next-conversation')
          return {
            items: [{ ...item, id: 'conv-2' }],
            availability: 'available',
          }
        return {
          items: [item],
          nextCursor: 'next-conversation',
          availability: 'partial',
          reason: 'Legacy identities are unindexed',
          highWatermark: 90,
        }
      }
      return {
        items: [
          {
            kind,
            id: 'req-1',
            lifeId: 'life-1',
            conversationId: 'conv-1',
            summary: {
              ...wholeSummary,
              occurrenceCount: 4,
              completedCount: 4,
              indexedCount: 4,
              firstSequence: 4,
              lastSequence: 7,
              requestCount: 1,
            },
          },
        ],
        availability: 'available',
      }
    })
    mount(client, '/investigate')
    const browser = screen.getByRole('region', { name: 'Lifetime browser' })
    fireEvent.click(
      await within(browser).findByRole('button', { name: 'Browse life life-1' })
    )
    expect(await within(browser).findByText('Lifetime overview')).toBeTruthy()
    expect(
      await within(browser).findByText('2 with indexed outcome')
    ).toBeTruthy()
    expect(
      await within(browser).findByText(/Legacy identities are unindexed/)
    ).toBeTruthy()
    expect(await within(browser).findByText('Requests')).toBeTruthy()
    expect(
      await within(browser).findByText(/use different journal snapshots/)
    ).toBeTruthy()
    expect(browser.querySelector('.ci-sequence-track')).toBeNull()
    expect(client.timeline).not.toHaveBeenCalled()
    fireEvent.click(
      await within(browser).findByRole('button', {
        name: 'Load next conversations',
      })
    )
    expect(
      await within(browser).findByRole('button', {
        name: 'Browse conversation conv-2',
      })
    ).toBeTruthy()
    expect(client.browse).toHaveBeenCalledWith(
      'conversation',
      { lifeId: 'life-1', conversationId: undefined },
      'next-conversation',
      undefined
    )
    fireEvent.click(
      within(browser).getByRole('button', {
        name: 'Browse conversation conv-1',
      })
    )
    expect(
      await within(browser).findByText('Conversation overview')
    ).toBeTruthy()
    fireEvent.click(
      await within(browser).findByRole('button', { name: 'Inspect turn req-1' })
    )
    await within(browser).findByText('Selected turn · req-1')
    const params = new URL(
      screen.getByTestId('location').textContent!,
      'https://example.test'
    ).searchParams
    expect(params.get('life_id')).toBe('life-1')
    expect(params.get('conversation_id')).toBe('conv-1')
    expect(params.get('request_id')).toBe('req-1')
    fireEvent.click(
      await screen.findByRole('button', { name: /association query committed/ })
    )
    await screen.findByText('Association decision')
    fireEvent.click(within(browser).getByRole('button', { name: 'conv-1' }))
    expect(
      new URL(
        screen.getByTestId('location').textContent!,
        'https://example.test'
      ).searchParams.has('request_id')
    ).toBe(false)
  })

  it('browses exact captured life and turn groups without contacting live owners', async () => {
    const client = ownerClient()
    mount(client, '/investigate?source=recorded')
    const other = {
      ...wire,
      correlation: {
        ...wire.correlation,
        run_id: 'run-2',
        request_id: 'req-2',
      },
      outcome: 'other-run-record',
    }
    fireEvent.change(screen.getByLabelText(/Load baseline.json/), {
      target: { files: [file('inspection.json', [wire, other])] },
    })
    const browser = await screen.findByRole('region', {
      name: 'Captured lifetime browser',
    })
    expect(within(browser).getByText('Requests')).toBeTruthy()
    expect(
      within(browser).getByText(
        /Sequence ranges are scoped to each captured run/
      )
    ).toBeTruthy()
    expect(browser.querySelector('.ci-sequence-track')).toBeNull()
    fireEvent.click(
      within(browser).getByRole('button', {
        name: 'Browse captured life life-1 (run-2)',
      })
    )
    fireEvent.click(
      within(browser).getByRole('button', {
        name: 'Browse captured conversation conv-1',
      })
    )
    fireEvent.click(
      within(browser).getByRole('button', {
        name: 'Inspect captured turn req-2',
      })
    )
    expect(
      screen.queryByRole('button', { name: /association query committed/ })
    ).toBeNull()
    expect(
      screen.getByRole('button', { name: /association query other-run-record/ })
    ).toBeTruthy()
    const params = new URL(
      screen.getByTestId('location').textContent!,
      'https://example.test'
    ).searchParams
    expect(params.get('recorded_scope_run')).toBe('run-2')
    expect(params.get('recorded_scope_request')).toBe('req-2')
    expect(client.browse).not.toHaveBeenCalled()
    expect(client.interactions).not.toHaveBeenCalled()
    expect(client.timeline).not.toHaveBeenCalled()
    expect(client.vector).not.toHaveBeenCalled()
  })

  it('falls back to the older scope API only when the browse endpoint is absent', async () => {
    const fetchApi = vi.fn<typeof fetch>(async input =>
      String(input).includes('/browse')
        ? new Response('', { status: 404 })
        : new Response(
            JSON.stringify({
              scopes: [{ kind: 'life', id: 'old-life' }],
              availability: 'available',
            })
          )
    )
    const client = new CognitiveInspectionClient(
      new SophiaApi(
        new SophiaConfig({ basePath: 'http://sophia.invalid', fetchApi })
      ),
      new HermesApi(new HermesConfig())
    )
    const page = await client.browse('life', {})
    expect(page.legacy).toBe(true)
    expect(page.items?.[0]).toMatchObject({ id: 'old-life' })
    expect(page.items?.[0].summary).toBeUndefined()
    expect(fetchApi).toHaveBeenCalledTimes(2)
  })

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

  it('opens a recalled cue outside the loaded turn from Sophia', async () => {
    const client = ownerClient()
    const context: InspectionRecord = {
      ...receipt,
      producer: 'hermes',
      outcome: 'prepared',
      detail: {
        kind: 'context',
        disposition: 'prepared',
        status: 'hit',
        associationReferences: [
          { kind: 'experience', id: 'prior-cue', relation: 'cached_cue' },
        ],
      },
    }
    client.timeline.mockImplementation(async owner => ({
      records: owner === 'hermes' ? [context] : [],
      availability: 'available',
      highWatermark: 2,
    }))
    client.event.mockResolvedValue(context)
    client.eventById.mockResolvedValue({
      ...receipt,
      recordId: 'prior-cue',
      correlation: { ...correlation, eventId: 'prior-cue', requestId: 'req-0' },
      detail: { kind: 'receipt', status: 'committed' },
    })
    mount(
      client,
      '/investigate?life_id=life-1&conversation_id=conv-1&request_id=req-1'
    )
    fireEvent.click(
      await screen.findByRole('button', { name: /context prepared/ })
    )
    const panel = screen.getByRole('complementary', {
      name: 'Selected event evidence',
    })
    fireEvent.click(
      await within(panel).findByRole('button', { name: 'prior-cue' })
    )
    await waitFor(() =>
      expect(client.eventById).toHaveBeenCalledWith(
        'sophia',
        'prior-cue',
        'life-1'
      )
    )
    expect(await within(panel).findByText('req-0')).toBeTruthy()
  })

  it('never fetches a guessed owner for an ambiguous or unqualified missing live link', async () => {
    const client = ownerClient()
    const collision: InspectionRecord = {
      ...receipt,
      recordId: 'collision',
      correlation: { ...correlation, eventId: 'collision' },
      detail: { kind: 'receipt', status: 'committed', role: 'processing' },
    }
    client.timeline.mockImplementation(async owner => ({
      records:
        owner === 'sophia'
          ? [receipt, collision]
          : [{ ...collision, producer: 'hermes' }],
      availability: 'available',
      highWatermark: 2,
    }))
    client.event.mockImplementation(async () => ({
      ...association,
      references: [
        { kind: 'event', id: 'collision' },
        { kind: 'event', id: 'unqualified-missing' },
      ],
    }))
    mount(client)
    await waitFor(() =>
      expect(
        screen.getAllByRole('button', { name: /processing committed/ })
      ).toHaveLength(2)
    )
    fireEvent.click(
      screen.getByRole('button', { name: /association query committed/ })
    )
    const panel = screen.getByRole('complementary', {
      name: 'Selected event evidence',
    })
    await within(panel).findByText('Association decision')
    fireEvent.click(within(panel).getByRole('button', { name: 'collision' }))
    expect(
      within(panel).getByText(/could not be resolved uniquely/)
    ).toBeTruthy()
    fireEvent.click(
      within(panel).getByRole('button', {
        name: 'unqualified-missing',
      })
    )
    expect(
      within(panel).getAllByText(/could not be resolved uniquely/)
    ).toHaveLength(2)
    expect(client.eventById).not.toHaveBeenCalled()
    expect(
      new URL(
        screen.getByTestId('location').textContent!,
        'https://example.test'
      ).searchParams.get('live_record')
    ).toBe('e1')
  })

  it('shows observed rejected candidate dispositions and opens a retained occurrence without guessing a score', async () => {
    const client = ownerClient()
    client.event.mockResolvedValue({
      ...association,
      detail: {
        kind: 'association',
        status: 'ambiguous',
        recallMinimum: 0.99,
        scoreAvailability: 'unavailable',
        candidatesTruncated: true,
        candidatesOmittedCount: 2,
        candidates: [
          {
            eventId: 'excluded-occurrence',
            sequence: 1,
            wholeDigest: 'whole-digest',
            conversationId: 'other-conversation',
            source: 'sophia',
            role: 'graph_bound_annotation',
            disposition: 'cross_conversation',
            reason: 'Conversation did not match',
          },
        ],
      },
    })
    mount(client)
    fireEvent.click(
      await screen.findByRole('button', { name: /association query committed/ })
    )
    const panel = screen.getByRole('complementary', {
      name: 'Selected event evidence',
    })
    expect(await within(panel).findByText('cross conversation')).toBeTruthy()
    expect(within(panel).getByText('Conversation did not match')).toBeTruthy()
    expect(
      within(panel).getByText(
        '2 observed candidates omitted by the capture bound.'
      )
    ).toBeTruthy()
    expect(within(panel).getByText('Score').nextSibling?.textContent).toBe(
      'Not recorded'
    )
    fireEvent.click(
      within(panel).getByRole('button', { name: 'excluded-occurrence' })
    )
    await waitFor(() =>
      expect(client.eventById).toHaveBeenCalledWith(
        'sophia',
        'excluded-occurrence',
        'life-1'
      )
    )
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

  it('preserves recorded artifacts, a selected case and occurrence through dashboard navigation', async () => {
    const client = ownerClient()
    mount(client)
    await screen.findByText(/Hermes not reachable/)
    fireEvent.click(screen.getByRole('button', { name: 'Recorded' }))
    client.timeline.mockClear()
    const upload = screen.getByLabelText(/Load baseline.json/)
    fireEvent.change(upload, {
      target: {
        files: [
          file('baseline.json', baseline),
          file('inspection.json', { schema_version: 1, records: [wire] }),
        ],
      },
    })
    await screen.findByText('Run run-1')
    fireEvent.change(screen.getByLabelText('Case', { exact: true }), {
      target: { value: 'unique.probe' },
    })
    fireEvent.click(
      await screen.findByRole('button', { name: /association query committed/ })
    )
    fireEvent.change(upload, {
      target: { files: [file('readbacks.json', [readback])] },
    })
    await screen.findByText('offline material')
    const url = screen.getByTestId('location').textContent!
    expect(url).toContain('source=recorded')
    expect(url).toContain('run_id=run-1')
    expect(url).toContain('case_id=unique.probe')
    expect(
      new URL(url, 'https://example.test').searchParams.get('recorded_record')
    ).toBe('e1:receipt')
    fireEvent.click(screen.getByRole('link', { name: 'Dashboard' }))
    await screen.findByText('Dashboard page')
    fireEvent.click(screen.getByRole('link', { name: 'Investigation' }))
    expect(await screen.findByText('offline material')).toBeTruthy()
    expect(screen.getByTestId('location').textContent).toBe(url)
    expect(client.timeline).not.toHaveBeenCalled()
  })

  it('reattaches the selected recorded run and never substitutes a different run for a saved link', async () => {
    const client = ownerClient()
    mount(
      client,
      '/investigate?source=recorded&run_id=run-1&case_id=unique.probe&recorded_owner=sophia&recorded_record=e1%3Areceipt&recorded_record_life=life-1'
    )
    expect(
      await screen.findByText(/Linked run run-1 is not loaded/)
    ).toBeTruthy()
    const upload = screen.getByLabelText(/Load baseline.json/)
    fireEvent.change(upload, {
      target: {
        files: [
          file('baseline.json', {
            ...baseline,
            manifest: { ...baseline.manifest, run_id: 'other-run' },
          }),
        ],
      },
    })
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'selected artifacts identify other-run'
    )
    expect(screen.getByTestId('location').textContent).toContain('run_id=run-1')
    fireEvent.change(upload, {
      target: {
        files: [
          file('baseline.json', baseline),
          file('inspection.json', { schema_version: 1, records: [wire] }),
          file('readbacks.json', [readback]),
        ],
      },
    })
    expect(await screen.findByText('offline material')).toBeTruthy()
    expect(client.timeline).not.toHaveBeenCalled()
    expect(client.event).not.toHaveBeenCalled()
  })

  it('finishes an import after navigation without replacing the current route', async () => {
    const client = ownerClient()
    mount(client, '/investigate?source=recorded')
    const pending = file('baseline.json', baseline)
    let finish: (value: string) => void = () => undefined
    Object.defineProperty(pending, 'text', {
      value: () =>
        new Promise<string>(resolve => {
          finish = resolve
        }),
    })
    fireEvent.change(screen.getByLabelText(/Load baseline.json/), {
      target: { files: [pending] },
    })
    fireEvent.click(screen.getByRole('link', { name: 'Dashboard' }))
    await act(async () => finish(JSON.stringify(baseline)))
    expect(screen.getByTestId('location').textContent).toBe('/')
    fireEvent.click(screen.getByRole('link', { name: 'Investigation' }))
    expect(screen.getByTestId('location').textContent).toBe(
      '/investigate?source=recorded'
    )
    fireEvent.change(await screen.findByLabelText('Loaded run'), {
      target: { value: 'run-1' },
    })
    expect(await screen.findByText('Run run-1')).toBeTruthy()
    expect(client.timeline).not.toHaveBeenCalled()
  })

  it('retains live follow/pause and selected record across routes without polling paused history', async () => {
    const client = ownerClient()
    mount(client)
    fireEvent.click(
      await screen.findByRole('button', { name: /association query committed/ })
    )
    await screen.findByText('Association decision')
    const follow = screen.getByRole('checkbox', { name: 'Follow live' })
    fireEvent.click(follow)
    expect(screen.getByTestId('location').textContent).toContain('follow=1')
    fireEvent.click(follow)
    expect(screen.getByTestId('location').textContent).not.toContain('follow=1')
    const url = screen.getByTestId('location').textContent
    client.timeline.mockClear()
    fireEvent.click(screen.getByRole('link', { name: 'Dashboard' }))
    fireEvent.click(screen.getByRole('link', { name: 'Investigation' }))
    expect(await screen.findByText('Association decision')).toBeTruthy()
    expect(screen.getByTestId('location').textContent).toBe(url)
    expect(
      screen.getByRole('checkbox', { name: 'Follow live' })
    ).not.toBeChecked()
    expect(
      client.timeline.mock.calls.some(([owner]) => owner === 'sophia')
    ).toBe(false)
  })

  it('shows typed recorded producers and exact matching context generations without connecting to them', async () => {
    const client = ownerClient()
    mount(client, '/investigate?source=recorded')
    const context = {
      ...wire,
      producer: 'hermes',
      record_id: 'context-1',
      outcome: 'hit',
      detail: {
        kind: 'context',
        disposition: 'consumed',
        status: 'hit',
        generation: 'gen-1',
      },
    }
    const delivery = {
      ...wire,
      record_id: 'delivery-1',
      outcome: 'published',
      detail: {
        kind: 'delivery',
        status: 'published',
        context_generation: 'gen-1',
      },
    }
    const checkpoint = {
      ...wire,
      record_id: 'checkpoint-1',
      outcome: 'verified',
      detail: { kind: 'checkpoint', status: 'verified', operation: 'restore' },
    }
    const body = {
      ...wire,
      producer: 'talos',
      record_id: 'body-1',
      outcome: 'observed',
      detail: {
        kind: 'body',
        status: 'observed',
        operation: 'action',
        measured_effect: 0.08,
        effect_unit: 'm',
      },
    }
    fireEvent.change(screen.getByLabelText(/Load baseline.json/), {
      target: {
        files: [
          file('baseline.json', baseline),
          file('inspection.json', {
            schema_version: 1,
            records: [context, delivery, checkpoint, body],
          }),
        ],
      },
    })
    fireEvent.click(await screen.findByRole('button', { name: /context hit/ }))
    await screen.findByText('Other records with the same context generation')
    fireEvent.click(
      screen.getByRole('button', { name: 'sophia · delivery · published' })
    )
    expect(
      screen.getByText('Context generation').nextSibling?.textContent
    ).toBe('gen-1')
    fireEvent.change(screen.getByLabelText('Stage', { exact: true }), {
      target: { value: 'checkpoint' },
    })
    fireEvent.click(screen.getByRole('button', { name: /checkpoint verified/ }))
    expect(screen.getByText('Operation').nextSibling?.textContent).toBe(
      'restore'
    )
    fireEvent.change(screen.getByLabelText('Stage', { exact: true }), {
      target: { value: 'body' },
    })
    fireEvent.change(screen.getByLabelText('Producer', { exact: true }), {
      target: { value: 'talos' },
    })
    fireEvent.click(screen.getByRole('button', { name: /body observed/ }))
    expect(screen.getByText('Measured effect').nextSibling?.textContent).toBe(
      '0.08'
    )
    expect(client.timeline).not.toHaveBeenCalled()
    expect(client.event).not.toHaveBeenCalled()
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

  it('keeps ambiguous inspection-only captures separate and reports replaced record detail', async () => {
    const known = await importRecordedInvestigation([
      file('inspection.json', [wire]),
    ])
    const mixed = await importRecordedInvestigation([
      file('inspection.json', [
        wire,
        {
          ...wire,
          record_id: 'unscoped',
          correlation: { ...wire.correlation, run_id: null },
        },
      ]),
    ])
    expect(recordedIdentity(known)).toBe('run-1')
    expect(recordedIdentity(mixed)).toMatch(/^capture-/)
    const collision = await importRecordedInvestigation([
      file('inspection.json', [
        wire,
        { ...wire, correlation: { ...wire.correlation, run_id: 'run-2' } },
      ]),
      file('readbacks.json', [
        readback,
        {
          ...readback,
          correlation: { ...readback.correlation, run_id: 'run-2' },
        },
      ]),
    ])
    expect(collision.sourceRunIds).toEqual(['run-1', 'run-2'])
    expect(collision.records).toHaveLength(2)
    expect(collision.readbacks.size).toBe(2)
    expect(recordedIdentity(collision)).toMatch(/^capture-/)
    expect(resolveRecordReference(collision.records, wire.record_id)).toEqual({
      status: 'ambiguous',
    })
    const updated = await importRecordedInvestigation([
      file('inspection.json', [{ ...wire, outcome: 'updated' }]),
    ])
    const combined = combineRecorded(known, updated)
    expect(known.records[0].record.outcome).toBe('committed')
    expect(combined.records[0].record.outcome).toBe('updated')
    expect(combined.warnings[0]).toMatch(/differing captured details/)
    expect(() =>
      combineRecorded({ ...known, sourceBytes: MAX_RECORDED_BYTES }, updated)
    ).toThrow(/128 MiB/)
    expect(
      resolveRecordReference(
        [
          known.records[0],
          {
            owner: 'hermes',
            record: {
              ...known.records[0].record,
              producer: 'hermes',
              recordId: 'hermes-record',
              correlation: {
                ...known.records[0].record.correlation,
                eventId: 'e1:receipt',
              },
            },
          },
        ],
        'e1:receipt'
      )
    ).toEqual({ status: 'ambiguous' })
    expect(resolveRecordReference(known.records, 'missing')).toEqual({
      status: 'missing',
    })
  })

  it('opens both scoped and unscoped occurrences with the same record identity', async () => {
    const client = ownerClient()
    mount(client, '/investigate?source=recorded')
    const unscoped = { ...wire.correlation, run_id: null }
    fireEvent.change(screen.getByLabelText(/Load baseline.json/), {
      target: {
        files: [
          file('inspection.json', [
            wire,
            { ...wire, outcome: 'updated', correlation: unscoped },
          ]),
          file('readbacks.json', [
            readback,
            {
              ...readback,
              correlation: unscoped,
              content: 'unscoped material',
            },
          ]),
        ],
      },
    })
    fireEvent.click(
      await screen.findByRole('button', { name: /association query updated/ })
    )
    expect(await screen.findByText('unscoped material')).toBeTruthy()
    const url = screen.getByTestId('location').textContent!
    expect(
      new URL(url, 'https://example.test').searchParams.get(
        'recorded_record_run'
      )
    ).toBe('')
    fireEvent.click(screen.getByRole('link', { name: 'Dashboard' }))
    fireEvent.click(screen.getByRole('link', { name: 'Investigation' }))
    expect(await screen.findByText('unscoped material')).toBeTruthy()
    expect(screen.getByTestId('location').textContent).toBe(url)
    fireEvent.click(
      screen.getByRole('button', { name: /association query committed/ })
    )
    expect(await screen.findByText('offline material')).toBeTruthy()
    const scopedUrl = new URL(
      screen.getByTestId('location').textContent!,
      'https://example.test'
    )
    expect(scopedUrl.searchParams.get('recorded_record_run')).toBe('run-1')
    expect(client.event).not.toHaveBeenCalled()
    expect(client.timeline).not.toHaveBeenCalled()
  })

  it('reports same-selection capture conflicts and does not overwrite valid readback with a foreign run', async () => {
    const result = await importRecordedInvestigation([
      file('baseline.json', baseline),
      file('inspection.json', [wire, { ...wire, outcome: 'updated' }]),
      file('readbacks.json', [
        readback,
        { ...readback, content: 'later material' },
        {
          ...readback,
          content: 'foreign',
          correlation: { ...readback.correlation, run_id: 'foreign-run' },
        },
      ]),
    ])
    expect(result.records).toHaveLength(1)
    expect(result.records[0].record.outcome).toBe('updated')
    expect([...result.readbacks.values()][0].content).toBe('later material')
    expect(result.warnings.join(' ')).toMatch(/repeated record identities/)
    expect(result.warnings.join(' ')).toMatch(/repeated readback identities/)
    expect(result.warnings.join(' ')).toMatch(/different run ID/)
    const prior = await importRecordedInvestigation([
      file('baseline.json', {
        ...baseline,
        cases: [
          {
            case_id: 'old',
            family_id: 'family',
            capability_id: 'history',
            intervention: 'actual',
            outcome: 'passed',
          },
        ],
      }),
      file('inspection.json', [wire]),
    ])
    const next = await importRecordedInvestigation([
      file('baseline.json', baseline),
    ])
    const merged = combineRecorded(prior, next)
    expect(prior.run?.cases).toHaveLength(1)
    expect(merged.run?.cases).toHaveLength(0)
    expect(merged.records).toHaveLength(1)
    expect(merged.warnings.join(' ')).toMatch(/different baseline for this run/)
  })
})
