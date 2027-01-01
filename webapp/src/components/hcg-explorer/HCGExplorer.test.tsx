import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { HCGExplorer } from './HCGExplorer'

const refresh = vi.hoisted(() => ({
  types: vi.fn(),
  stats: vi.fn(),
  snapshot: vi.fn(),
  neighborhood: vi.fn(),
}))

vi.mock('./renderers/ThreeRenderer', () => ({
  ThreeRenderer: ({ onEdgeSelect }: { onEdgeSelect: (id: string) => void }) => (
    <button onClick={() => onEdgeSelect('link')}>Pick edge</button>
  ),
}))
vi.mock('./renderers/CytoscapeRenderer', () => ({
  CytoscapeRenderer: () => null,
}))
vi.mock('../../hooks/useHCG', () => ({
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
  useHCGNeighborhood: (id: string | null) => ({
    refetch: refresh.neighborhood,
    data:
      id === 't'
        ? {
            metadata: { root: 't', node_count: 2, edge_count: 1 },
            nodes: [
              { uuid: 't', name: 'clock', type: 'entity', properties: {} },
              {
                uuid: 'n',
                name: 'station clock',
                type: 'entity',
                properties: {},
              },
            ],
            edges: [{ id: 'link', source: 'n', target: 't', relation: 'IS_A' }],
          }
        : undefined,
  }),
}))

describe('Explorer edge selection', () => {
  it('inspects the directed relation, follows endpoints and clears hidden edges', () => {
    render(<HCGExplorer initialNodeId="t" />)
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

describe('Explorer type catalog', () => {
  it('browses types before seeding and keeps global counts for a partial neighborhood', () => {
    render(<HCGExplorer />)
    expect(screen.getByText('1 populated type')).toBeInTheDocument()
    const row = screen.getByTitle('clock')
    expect(row).toHaveTextContent('clock3')
    fireEvent.click(row)
    expect(screen.getByText('2 nodes')).toBeInTheDocument()
    expect(row).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTitle('clock')).toHaveTextContent('clock3')

    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
    expect(refresh.types).toHaveBeenCalledOnce()
    expect(refresh.stats).toHaveBeenCalledOnce()
    expect(refresh.neighborhood).toHaveBeenCalledOnce()
    expect(refresh.snapshot).not.toHaveBeenCalled()
  })
})
