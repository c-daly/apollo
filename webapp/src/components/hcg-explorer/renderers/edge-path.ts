import { CubicBezierCurve3, Quaternion, Vector3 } from 'three'
import type { GraphEdge } from '../types'

type Point = [number, number, number]
const UP = new Vector3(0, 1, 0)
const NODE_RADIUS = 5
// Leave room for the 1.4x scale of a selected node.
const TIP_CLEARANCE = NODE_RADIUS * 1.4 + 0.5
export const HEAD_LENGTH = 6

/** Order shared paths by ID so a graph refresh cannot swap parallel edges. */
export function edgeLanes(
  edges: Pick<GraphEdge, 'source' | 'target' | 'id'>[]
): Map<string, number> {
  const groups = new Map<string, typeof edges>()
  for (const edge of edges) {
    const key = JSON.stringify([edge.source, edge.target].sort())
    const group = groups.get(key)
    if (group) group.push(edge)
    else groups.set(key, [edge])
  }
  const lanes = new Map<string, number>()
  for (const group of groups.values()) {
    group.sort((a, b) => a.id.localeCompare(b.id))
    group.forEach(({ id, source, target }, index) => {
      // Reversing an edge also reverses its local perpendicular.
      const offset = index - (group.length - 1) / 2
      lanes.set(
        id,
        source === target ? index : source < target ? offset : -offset
      )
    })
  }
  return lanes
}

/** The cone's local +Y tip is at the origin. Trim the shaft to its base. */
export function edgePath(source: Point, target: Point, lane: number) {
  const from = new Vector3(...source)
  const to = new Vector3(...target)
  const delta = to.clone().sub(from)
  const distance = delta.length()
  let control1: Vector3 | undefined
  let control2: Vector3 | undefined

  if (distance < 0.001) {
    // Loop outside the sphere, returning from a different direction.
    const span = 22 + Math.abs(lane) * 12
    control1 = from.clone().add(new Vector3(span, span, 0))
    control2 = to.clone().add(new Vector3(span, -span, 0))
  } else if (lane || distance < NODE_RADIUS + TIP_CLEARANCE + HEAD_LENGTH + 2) {
    const side = new Vector3(-delta.y, delta.x, 0)
    if (side.lengthSq() < 1e-8) side.set(1, 0, 0)
    // Keep the final control point outside the arrow base even on short links.
    const bend = lane ? Math.sign(lane) * 10 + lane * 16 : 20
    const offset = side.normalize().multiplyScalar(bend)
    control1 = from.clone().lerp(to, 0.3).add(offset)
    control2 = from.clone().lerp(to, 0.7).add(offset)
  }

  const direction = to
    .clone()
    .sub(control2 ?? from)
    .normalize()
  const start = (control1 ?? to)
    .clone()
    .sub(from)
    .setLength(NODE_RADIUS)
    .add(from)
  const tip = to.clone().addScaledVector(direction, -TIP_CLEARANCE)
  const base = tip.clone().addScaledVector(direction, -HEAD_LENGTH)
  const points =
    control1 && control2
      ? new CubicBezierCurve3(start, control1, control2, base).getPoints(16)
      : [start, base]
  const midpoint = points.length === 2 ? from.lerp(to, 0.5) : points[8]
  return {
    points,
    midpoint,
    tip,
    rotation: new Quaternion().setFromUnitVectors(UP, direction),
  }
}
