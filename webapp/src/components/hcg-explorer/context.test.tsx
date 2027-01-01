/**
 * Tests for the HCG Explorer state context, focused on the lazy-load
 * (seed + expand) working-set reducer behaviour.
 */

import { describe, it, expect } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { HCGExplorerProvider, useHCGExplorer } from './context'
import { NEIGHBORHOOD_LIMIT, type NeighborhoodPayload } from './types'

const wrapper = ({ children }: { children: ReactNode }) => (
  <HCGExplorerProvider>{children}</HCGExplorerProvider>
)

const neighborhood = (
  nodes: NeighborhoodPayload['nodes'],
  edges: NeighborhoodPayload['edges']
): NeighborhoodPayload => ({ nodes, edges })

describe('HCGExplorer context — lazy-load reducer', () => {
  it('starts in lazy mode with an empty working set', () => {
    const { result } = renderHook(() => useHCGExplorer(), { wrapper })
    expect(result.current.state.dataMode).toBe('lazy')
    expect(result.current.state.workingSet.entities).toHaveLength(0)
    expect(result.current.state.workingSet.edges).toHaveLength(0)
    expect(result.current.state.expandedNodeIds).toHaveLength(0)
  })

  it('seeds the working set and marks the root expanded', () => {
    const { result } = renderHook(() => useHCGExplorer(), { wrapper })

    act(() => {
      result.current.mergeNeighborhood(
        neighborhood(
          [
            { uuid: 'a', name: 'A', type: 'entity', properties: {} },
            { uuid: 'b', name: 'B', type: 'concept', properties: {} },
          ],
          [{ id: 'e1', source: 'a', target: 'b', relation: 'IS_A' }]
        ),
        'a'
      )
    })

    expect(result.current.state.dataMode).toBe('lazy')
    expect(result.current.state.workingSet.entities).toHaveLength(2)
    expect(result.current.state.workingSet.edges).toHaveLength(1)
    expect(result.current.state.expandedNodeIds).toEqual(['a'])
  })

  it('merges a second neighborhood with dedupe and accumulates expanded ids', () => {
    const { result } = renderHook(() => useHCGExplorer(), { wrapper })

    act(() => {
      result.current.mergeNeighborhood(
        neighborhood([{ uuid: 'a', name: 'A', type: 'entity', properties: {} }], []),
        'a'
      )
    })
    act(() => {
      result.current.mergeNeighborhood(
        neighborhood(
          [
            { uuid: 'a', name: 'A', type: 'entity', properties: {} },
            { uuid: 'c', name: 'C', type: 'entity', properties: {} },
          ],
          [{ id: 'e2', source: 'a', target: 'c', relation: 'RELATED_TO' }]
        ),
        'c'
      )
    })

    expect(
      result.current.state.workingSet.entities.map(e => e.id).sort()
    ).toEqual(['a', 'c'])
    expect(result.current.state.workingSet.edges).toHaveLength(1)
    expect(result.current.state.expandedNodeIds).toEqual(['a', 'c'])
  })

  it('replaces a refreshed one-hop neighborhood while keeping other explored branches', () => {
    const { result } = renderHook(() => useHCGExplorer(), { wrapper })
    const node = (uuid: string, name = uuid) => ({ uuid, name, type: 'entity', properties: {} })
    const edge = (id: string, source: string, target: string, relation = 'IS_A') => ({
      id, source, target, relation,
    })
    const shared = edge('shared', 'b', 'a')
    const stable = edge('stable', 'b', 'c')
    act(() => {
      result.current.mergeNeighborhood(
        neighborhood([node('b'), node('c'), node('a')], [stable, shared]), 'b'
      )
      result.current.mergeNeighborhood(
        neighborhood([node('a'), node('b'), node('d'), node('e')], [
          shared, edge('old', 'a', 'd'), edge('edited', 'e', 'a'),
        ]), 'a'
      )
      result.current.mergeNeighborhood(
        neighborhood([node('a', 'renamed'), node('e'), node('f')], [
          edge('edited', 'e', 'a', 'HAS'), edge('new', 'f', 'a'),
        ]), 'a'
      )
    })
    const { workingSet, expandedNodeIds } = result.current.state
    expect(workingSet.entities.map(n => n.name).sort()).toEqual(['b', 'c', 'e', 'f', 'renamed'])
    expect(workingSet.edges.map(e => e.id).sort()).toEqual(['edited', 'new', 'stable'])
    expect(workingSet.edges.find(e => e.id === 'edited')?.edge_type).toBe('HAS')
    expect(workingSet.metadata).toMatchObject({ entity_count: 5, edge_count: 3 })
    expect(expandedNodeIds).toEqual(['b', 'a'])
  })

  it('retains omitted members at the limit and reconciles covered endpoints', () => {
    const { result } = renderHook(() => useHCGExplorer(), { wrapper })
    const node = (uuid: string) => ({ uuid, name: uuid, type: 'entity', properties: {} })
    const edge = (id: string) => ({ id, source: id, target: 'root', relation: 'IS_A' })
    const others = Array.from({ length: NEIGHBORHOOD_LIMIT - 1 }, (_, i) => String(i))
    act(() => {
      result.current.mergeNeighborhood(
        neighborhood([node('branch'), node('root')], [edge('branch')]), 'branch'
      )
      // Only branch and root have been expanded. Member is an ordinary leaf.
      result.current.mergeNeighborhood(
        neighborhood(
          [node('root'), node('branch'), node('member'), node('0')],
          [edge('branch'), edge('member'), edge('0'), { ...edge('0'), id: 'old-link' }]
        ), 'root'
      )
      result.current.mergeNeighborhood(
        neighborhood([node('root'), ...others.map(node)], others.map(edge)), 'root'
      )
    })
    const capped = result.current.state.workingSet
    expect(capped.entities.map(n => n.id)).toContain('member')
    expect(capped.edges.map(e => e.id).sort()).toEqual(['branch', 'member', ...others].sort())

    // An uncapped response establishes that the omitted links really are gone.
    act(() => {
      result.current.mergeNeighborhood(neighborhood([node('root')], []), 'root')
    })
    expect(result.current.state.workingSet.edges).toHaveLength(0)
    expect(result.current.state.workingSet.entities.map(n => n.id).sort()).toEqual(['branch', 'root'])
    act(() => {
      result.current.selectNode('root')
      result.current.mergeNeighborhood(neighborhood([], []), 'root')
    })
    expect(result.current.state.workingSet.edges).toHaveLength(0)
    expect(result.current.state.workingSet.entities.map(n => n.id)).toEqual(['branch'])
    expect(result.current.state.expandedNodeIds).toEqual(['branch'])
    expect(result.current.state.selectedNodeId).toBeNull()
  })

  it('does not duplicate an expanded id when the same root is re-expanded', () => {
    const { result } = renderHook(() => useHCGExplorer(), { wrapper })

    act(() => {
      result.current.mergeNeighborhood(
        neighborhood([{ uuid: 'a', name: 'A', type: 'entity', properties: {} }], []),
        'a'
      )
    })
    act(() => {
      result.current.mergeNeighborhood(
        neighborhood([{ uuid: 'a', name: 'A', type: 'entity', properties: {} }], []),
        'a'
      )
    })

    expect(result.current.state.expandedNodeIds).toEqual(['a'])
  })

  it('resets the working set back to empty', () => {
    const { result } = renderHook(() => useHCGExplorer(), { wrapper })

    act(() => {
      result.current.mergeNeighborhood(
        neighborhood([{ uuid: 'a', name: 'A', type: 'entity', properties: {} }], []),
        'a'
      )
      result.current.selectNode('a')
    })
    expect(result.current.state.workingSet.entities).toHaveLength(1)

    act(() => {
      result.current.resetWorkingSet()
    })

    expect(result.current.state.workingSet.entities).toHaveLength(0)
    expect(result.current.state.expandedNodeIds).toHaveLength(0)
    expect(result.current.state.selectedNodeId).toBeNull()
  })

  it('shows members in lazy neighborhoods and starts full snapshots on the skeleton', () => {
    const { result } = renderHook(() => useHCGExplorer(), { wrapper })
    expect(result.current.state.filterConfig.skeletonOnly).toBe(false)
    act(() => result.current.setFilter({ selectedTypeId: 'clock' }))
    act(() => result.current.resetWorkingSet())
    expect(result.current.state.filterConfig.selectedTypeId).toBeNull()
    act(() => result.current.setDataMode('full'))
    expect(result.current.state.filterConfig.skeletonOnly).toBe(true)
    act(() => result.current.setDataMode('lazy'))
    expect(result.current.state.filterConfig.skeletonOnly).toBe(false)
    act(() => result.current.setFilter({ skeletonOnly: true }))
    act(() => result.current.setDataMode('lazy'))
    expect(result.current.state.filterConfig.skeletonOnly).toBe(true)
    act(() => result.current.resetFilters())
    expect(result.current.state.filterConfig.skeletonOnly).toBe(false)
  })

  it('switches data mode without touching the working set', () => {
    const { result } = renderHook(() => useHCGExplorer(), { wrapper })

    act(() => {
      result.current.mergeNeighborhood(
        neighborhood([{ uuid: 'a', name: 'A', type: 'entity', properties: {} }], []),
        'a'
      )
    })
    act(() => {
      result.current.setDataMode('full')
    })

    expect(result.current.state.dataMode).toBe('full')
    expect(result.current.state.workingSet.entities).toHaveLength(1)
  })

  it('merging does NOT silently flip dataMode away from full (greptile P1)', () => {
    // Regression guard: a user in full mode whose seed/expand merges a
    // neighborhood must not have their dataMode silently changed by the
    // reducer. The component owns the lazy transition (via setDataMode) so the
    // switch is explicit; the reducer itself never flips the mode.
    const { result } = renderHook(() => useHCGExplorer(), { wrapper })

    act(() => {
      result.current.setDataMode('full')
    })
    expect(result.current.state.dataMode).toBe('full')

    act(() => {
      result.current.mergeNeighborhood(
        neighborhood([{ uuid: 'a', name: 'A', type: 'entity', properties: {} }], []),
        'a'
      )
    })

    // Mode is unchanged by the merge; only the working set + expanded ids grew.
    expect(result.current.state.dataMode).toBe('full')
    expect(result.current.state.workingSet.entities).toHaveLength(1)
    expect(result.current.state.expandedNodeIds).toEqual(['a'])
  })
})
