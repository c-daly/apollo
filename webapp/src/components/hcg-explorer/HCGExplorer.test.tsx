import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import type { ProcessedGraph } from './types'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { sophiaClient } from '../../lib/sophia-client'
import { HCGExplorer } from './HCGExplorer'

const refresh = vi.hoisted(() => ({
  types: vi.fn(),
  stats: vi.fn(),
  snapshot: vi.fn(),
}))

vi.mock('./renderers/ThreeRenderer', () => ({
  ThreeRenderer: ({
    graph,
    onEdgeSelect,
  }: {
    graph: ProcessedGraph
    onEdgeSelect: (id: string) => void
  }) =>
    graph.edges.map(edge => (
      <button key={edge.id} onClick={() => onEdgeSelect(edge.id)}>
        Pick edge
      </button>
    )),
}))
vi.mock('./renderers/CytoscapeRenderer', () => ({
  CytoscapeRenderer: () => null,
}))
vi.mock('../../hooks/useHCG', async importOriginal => ({
  ...(await importOriginal<typeof import('../../hooks/useHCG')>()),
  useHCGStats: () => ({
    data: { type_definitions: 16 },
    refetch: refresh.stats,
  }),
  useHCGTypes: () => ({
    data: [{ uuid: 't', name: 'clock', member_count: 3 }],
    refetch: refresh.types,
  }),
  useHCGSearch: () => ({}),
  useHCGSnapshot: () => ({ refetch: refresh.snapshot }),
}))

const neighborhood = vi.spyOn(sophiaClient, 'getHCGNeighborhood')
const first = {
  metadata: {
    root: 't',
    depth: 1,
    reified: false,
    node_count: 2,
    edge_count: 1,
  },
  nodes: [
    { uuid: 't', name: 'clock', type: 'entity', properties: {} },
    { uuid: 'n', name: 'station clock', type: 'entity', properties: {} },
  ],
  edges: [{ id: 'link', source: 'n', target: 't', relation: 'IS_A' }],
}

beforeEach(() => {
  neighborhood.mockReset().mockResolvedValue({ success: true, data: first })
})

function renderExplorer(initialNodeId?: string) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <HCGExplorer initialNodeId={initialNodeId} />
    </QueryClientProvider>
  )
}

describe('Explorer edge selection', () => {
  it('inspects the directed relation, follows endpoints and clears hidden edges', async () => {
    renderExplorer('t')
    await screen.findByText('2 nodes')
    const pick = () => fireEvent.click(screen.getByText('Pick edge'))
    const details = () => screen.queryByRole('region', { name: 'Edge details' })

    pick()
    expect(details()?.parentElement).toHaveClass('hcg-sidebar--open')
    const panel = within(details()!)
    expect(panel.getByText('Source').parentElement).toHaveTextContent(
      'station clock'
    )
    expect(panel.getByText('Target').parentElement).toHaveTextContent('clock')
    expect(panel.getByText(/IS_A/)).toBeInTheDocument()
    expect(panel.getByText('link')).toBeInTheDocument()
    fireEvent.click(panel.getByRole('button', { name: 'station clock' }))
    expect(details()).toBeNull()
    const sidebar = screen.getByText('Label').closest('.hcg-sidebar')
    expect(sidebar).toHaveClass('hcg-sidebar--open')
    expect(screen.getByText('Label').parentElement).toHaveTextContent(
      'station clock'
    )
    fireEvent.click(screen.getByRole('button', { name: 'Close node details' }))
    expect(sidebar).not.toHaveClass('hcg-sidebar--open')
    expect(screen.getByText('Label').parentElement).toHaveTextContent(
      'station clock'
    )

    pick()
    fireEvent.click(screen.getByRole('button', { name: 'Semantic' }))
    expect(details()).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Both' }))
    expect(details()).toBeNull()
    pick()
    fireEvent.click(screen.getByRole('button', { name: '2D' }))
    expect(details()).toBeNull()
  })
})

describe('Explorer refresh', () => {
  it('applies same-size replacements and clears the deleted edge selection', async () => {
    renderExplorer('t')
    fireEvent.click(await screen.findByText('Pick edge'))
    expect(
      screen.getByRole('region', { name: 'Edge details' })
    ).toHaveTextContent('station clock')
    neighborhood.mockResolvedValueOnce({
      success: true,
      data: {
        ...first,
        nodes: [first.nodes[0], { ...first.nodes[1], name: 'updated clock' }],
        edges: [{ ...first.edges[0], id: 'replacement' }],
      },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Edge details' })).toBeNull()
    )
    fireEvent.click(screen.getByText('Pick edge'))
    const updated = screen.getByRole('region', { name: 'Edge details' })
    expect(updated).toHaveTextContent('replacement')
    expect(updated).toHaveTextContent('updated clock')
    expect(screen.getByText('1 edges')).toBeInTheDocument()
    expect(refresh.snapshot).not.toHaveBeenCalled()
  })

  it('keeps the last good neighborhood on a failed refetch', async () => {
    renderExplorer('t')
    fireEvent.click(await screen.findByText('Pick edge'))
    neighborhood.mockResolvedValueOnce({ success: false, error: 'offline' })
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
    await screen.findByText(/offline/)
    expect(
      screen.getByRole('region', { name: 'Edge details' })
    ).toHaveTextContent('station clock')
    expect(screen.getByText('1 edges')).toBeInTheDocument()
  })
})

describe('Explorer type catalog', () => {
  it('browses types before seeding and keeps global counts for a partial neighborhood', async () => {
    renderExplorer()
    expect(screen.getByText('1 populated type')).toBeInTheDocument()
    const row = screen.getByTitle('clock')
    expect(row).toHaveTextContent('clock3')
    fireEvent.click(row)
    await screen.findByText('2 nodes')
    expect(row).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTitle('clock')).toHaveTextContent('clock3')

    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
    expect(refresh.types).toHaveBeenCalledOnce()
    expect(refresh.stats).toHaveBeenCalledOnce()
    expect(neighborhood).toHaveBeenCalledTimes(2)
    expect(refresh.snapshot).not.toHaveBeenCalled()
  })
})
