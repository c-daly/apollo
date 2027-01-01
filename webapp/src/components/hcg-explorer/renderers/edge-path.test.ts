import { describe, expect, it } from 'vitest'
import { Vector3 } from 'three'
import { edgeLanes, edgePath, HEAD_LENGTH } from './edge-path'

describe('3D edge paths', () => {
  it.each([
    [60, 0, 0, 0],
    [0, -40, 0, 0],
    [0, 0, 40, 0.5],
    [20, 25, -50, -1],
    [2, 0, 0, 0],
    [0, 0, 0, 0],
  ])('aims at the target (%i,%i,%i) on lane %f', (x, y, z, lane) => {
    const target = new Vector3(x, y, z)
    const { points, rotation, tip } = edgePath([0, 0, 0], [x, y, z], lane)
    const normal = new Vector3(0, 1, 0).applyQuaternion(rotation)
    const base = points[points.length - 1]
    const gap = tip.distanceTo(target)
    expect(gap).toBeGreaterThan(7)
    expect(
      tip.clone().addScaledVector(normal, gap).distanceTo(target)
    ).toBeCloseTo(0)
    expect(
      base.clone().addScaledVector(normal, HEAD_LENGTH).distanceTo(tip)
    ).toBeCloseTo(0)
    expect(
      base
        .clone()
        .sub(points[points.length - 2])
        .dot(normal)
    ).toBeGreaterThan(0)
  })

  it('separates parallel and opposite edges independent of input order', () => {
    const edges = [
      { id: 'one', source: 'a', target: 'b' },
      { id: 'two', source: 'b', target: 'a' },
      { id: 'three', source: 'a', target: 'b' },
    ]
    const lanes = edgeLanes(edges)
    expect(edgeLanes([...edges].reverse())).toEqual(lanes)
    const a: [number, number, number] = [0, 0, 0]
    const b: [number, number, number] = [50, 0, 0]
    const heights = edges.map(({ id, source }) => {
      const [from, to] = source === 'a' ? [a, b] : [b, a]
      return edgePath(from, to, lanes.get(id)!).midpoint.y
    })
    expect(new Set(heights).size).toBe(3)
    expect(Math.min(...heights)).toBeLessThan(0)
    expect(Math.max(...heights)).toBeGreaterThan(0)
  })

  it('routes multiple self-loops outside the node at different radii', () => {
    const lanes = edgeLanes(
      ['a', 'b'].map(id => ({ id, source: 'n', target: 'n' }))
    )
    const radii = [...lanes.values()].map(lane =>
      edgePath([0, 0, 0], [0, 0, 0], lane).midpoint.length()
    )
    expect(new Set(radii).size).toBe(2)
    expect(Math.min(...radii)).toBeGreaterThan(7)
  })
})
