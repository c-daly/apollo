import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import type {
  CognitiveInspectionClient,
  ObservedRecord,
} from '../../lib/cognitive-inspection'
import { InteractionGraph } from './InteractionGraph'

vi.mock('cytoscape', () => ({
  default: Object.assign(
    () => ({
      on: vi.fn(),
      destroy: vi.fn(),
      fit: vi.fn(),
      zoom: () => 1,
      center: vi.fn(),
      nodes: () => ({ unselect: vi.fn() }),
      edges: () => ({ removeClass: vi.fn() }),
      elements: () => ({
        removeClass: vi.fn(),
        difference: () => ({ addClass: vi.fn() }),
      }),
      getElementById: () => ({
        select: vi.fn(),
        closedNeighborhood: vi.fn(),
        connectedEdges: () => ({ addClass: vi.fn() }),
      }),
    }),
    { use: vi.fn() }
  ),
}))

const recorded: ObservedRecord[] = [
  {
    owner: 'sophia',
    record: {
      recordId: 'query',
      producer: 'sophia',
      correlation: { lifeId: 'life', runId: 'run', eventId: 'query' },
      outcome: 'miss',
      detail: { kind: 'association', status: 'miss' },
    },
  },
]

function browser(
  client: CognitiveInspectionClient,
  live: boolean,
  onEvent: () => boolean = () => true
) {
  return render(
    <MemoryRouter>
      <QueryClientProvider client={new QueryClient()}>
        <InteractionGraph
          client={client}
          scope={{ lifeId: 'life', conversationId: 'conversation' }}
          live={live}
          records={recorded}
          follow={false}
          onEvent={onEvent}
        />
      </QueryClientProvider>
    </MemoryRouter>
  )
}

describe('interaction graph browsing', () => {
  it('uses scoped capture only and exposes exact occurrence drilldown', () => {
    const client = {
      interactions: vi.fn(),
    } as unknown as CognitiveInspectionClient
    const onEvent = vi.fn(() => true)
    browser(client, false, onEvent)
    fireEvent.click(screen.getByRole('button', { name: 'Open graph' }))
    expect(
      screen.getByText(/Attached capture only · 1 interaction records/)
    ).toBeInTheDocument()
    expect(client.interactions).not.toHaveBeenCalled()
    const selector = screen.getByRole('combobox', {
      name: 'Inspect a graph identity',
    }) as HTMLSelectElement
    fireEvent.change(selector, { target: { value: selector.options[1].value } })
    fireEvent.click(screen.getByRole('button', { name: 'Inspect occurrence' }))
    expect(onEvent).toHaveBeenCalledWith('query', 'life', 'run')
  })

  it('loads one scope page lazily without automatically following the cursor', async () => {
    const interactions = vi
      .fn()
      .mockResolvedValueOnce({
        records: recorded.map(item => item.record),
        nextCursor: 'next-page',
        availability: 'partial',
        reason: 'instrumentation incomplete',
      })
      .mockResolvedValueOnce({ records: [], availability: 'available' })
    const client = { interactions } as unknown as CognitiveInspectionClient
    browser(client, true)
    expect(interactions).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Open graph' }))
    await waitFor(() => expect(interactions).toHaveBeenCalledTimes(1))
    expect(interactions).toHaveBeenNthCalledWith(
      1,
      { lifeId: 'life', conversationId: 'conversation' },
      undefined
    )
    const more = await screen.findByRole('button', {
      name: 'Load more interactions',
    })
    expect(screen.getByText('instrumentation incomplete')).toBeInTheDocument()
    fireEvent.click(more)
    await waitFor(() => expect(interactions).toHaveBeenCalledTimes(2))
    expect(interactions).toHaveBeenNthCalledWith(
      2,
      { lifeId: 'life', conversationId: 'conversation' },
      'next-page'
    )
  })
})
