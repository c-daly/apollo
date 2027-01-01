/**
 * Three.js 3D Renderer for HCG Explorer
 *
 * Uses @react-three/fiber for React integration and
 * d3-force-3d for force-directed layout simulation.
 */

import { useRef, useState, useEffect, useMemo, memo } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Billboard, OrbitControls, Text, Line, useCursor } from '@react-three/drei'
import { edgeLanes, edgePath, HEAD_LENGTH } from './edge-path'
import * as THREE from 'three'
import {
  forceSimulation,
  forceManyBody,
  forceLink,
  forceCenter,
  forceCollide,
  forceX,
  forceY,
  forceZ,
} from 'd3-force-3d'
import type { RendererProps, GraphNode, GraphEdge, LayoutType } from '../types'
import { NODE_COLORS, STATUS_COLORS } from '../types'
import { projectNodesTo3D } from '../clustering/embedding-service'
import {
  DEFAULT_DENSITY,
  densityToForce3D,
  type DensityParams,
} from '../utils/layout-density'

/* ── Shared geometry & material singletons (allocated once) ── */
const SHARED_SPHERE_GEO = new THREE.SphereGeometry(5, 16, 16)
const SHARED_TORUS_GEO = new THREE.TorusGeometry(6, 0.8, 8, 32)
const SHARED_SELECTION_TORUS_GEO = new THREE.TorusGeometry(8, 0.5, 8, 32)
const SHARED_ARROW_GEO = new THREE.ConeGeometry(2.3, HEAD_LENGTH, 12)
  .translate(0, -HEAD_LENGTH / 2, 0)
const SHARED_SELECTION_MAT = new THREE.MeshBasicMaterial({ color: '#ffffff' })
const TORUS_ROTATION: [number, number, number] = [Math.PI / 2, 0, 0]

// Reused inside NodeSphere's per-frame scale animation so it never allocates.
const _scaleScratch = new THREE.Vector3()

/** Node sphere component */
interface NodeSphereProps {
  node: GraphNode
  position: [number, number, number]
  isSelected: boolean
  isHovered: boolean
  dimmed: boolean
  onSelect: (id: string) => void
  onHover: (id: string | null) => void
}

const NodeSphere = memo(function NodeSphere({
  node,
  position,
  isSelected,
  isHovered,
  dimmed,
  onSelect,
  onHover,
}: NodeSphereProps) {
  const meshRef = useRef<THREE.Mesh>(null)

  // Get color based on type and status
  const baseColor = NODE_COLORS[node.type] || NODE_COLORS.default
  const statusColor = node.status
    ? STATUS_COLORS[node.status] || STATUS_COLORS.default
    : null

  // Animate scale on hover/select. Reuse a module-level scratch vector and skip
  // the lerp once we've settled at the target, so this per-node per-frame
  // callback stops allocating a Vector3 (3,880 nodes x 60fps) and stops doing a
  // no-op lerp for the overwhelming majority that are neither hovered nor
  // selected.
  useFrame(() => {
    if (!meshRef.current) return
    const targetScale = isSelected ? 1.4 : isHovered ? 1.2 : 1.0
    const scale = meshRef.current.scale
    if (Math.abs(scale.x - targetScale) > 0.001) {
      _scaleScratch.set(targetScale, targetScale, targetScale)
      scale.lerp(_scaleScratch, 0.1)
    }
  })

  return (
    <group position={position}>
      {/* Main sphere */}
      <mesh
        ref={meshRef}
        onClick={e => {
          e.stopPropagation()
          if (e.delta <= 3) onSelect(node.id)
        }}
        onPointerOver={e => {
          e.stopPropagation()
          onHover(node.id)
          document.body.style.cursor = 'pointer'
        }}
        onPointerOut={() => {
          onHover(null)
          document.body.style.cursor = 'auto'
        }}
        geometry={SHARED_SPHERE_GEO}
      >
        <meshStandardMaterial
          color={baseColor}
          emissive={isSelected ? baseColor : '#000000'}
          emissiveIntensity={isSelected ? 0.3 : 0}
          transparent
          depthWrite={!dimmed}
          opacity={dimmed ? 0.12 : 1}
        />
      </mesh>

      {/* Status ring (if applicable) */}
      {statusColor && (
        <mesh rotation={TORUS_ROTATION} geometry={SHARED_TORUS_GEO}>
          <meshStandardMaterial color={statusColor} />
        </mesh>
      )}

      {/* Selection ring */}
      {isSelected && (
        <mesh rotation={TORUS_ROTATION} geometry={SHARED_SELECTION_TORUS_GEO} material={SHARED_SELECTION_MAT} />
      )}

      {/* Label */}
      <Text
        position={[0, 8, 0]}
        fontSize={3}
        fillOpacity={dimmed ? 0.1 : 1}
        outlineOpacity={dimmed ? 0.1 : 1}
        color="#ffffff"
        anchorX="center"
        anchorY="bottom"
        outlineWidth={0.2}
        outlineColor="#000000"
      >
        {node.label.length > 15 ? node.label.slice(0, 15) + '...' : node.label}
      </Text>
    </group>
  )
}, nodeSpherePropsEqual)

// position is a fresh [x,y,z] array every simulation tick, so default shallow
// memo never matches and every NodeSphere re-renders each tick. Compare by value
// so a node only re-renders when it actually moves or its state changes -- a
// no-op once the layout settles.
function nodeSpherePropsEqual(
  prev: NodeSphereProps,
  next: NodeSphereProps
): boolean {
  return (
    prev.isSelected === next.isSelected &&
    prev.isHovered === next.isHovered &&
    prev.dimmed === next.dimmed &&
    prev.node === next.node &&
    prev.onSelect === next.onSelect &&
    prev.onHover === next.onHover &&
    prev.position[0] === next.position[0] &&
    prev.position[1] === next.position[1] &&
    prev.position[2] === next.position[2]
  )
}

interface EdgeSelection {
  selectedEdgeId: string | null
  onEdgeSelect?: (id: string) => void
}

interface EdgeLineProps {
  sourcePos: [number, number, number]
  targetPos: [number, number, number]
  edge: GraphEdge
  lane: number
  dimmed: boolean
  selected: boolean
  onSelect?: (id: string) => void
}

const EdgeLine = memo(function EdgeLine({
  sourcePos, targetPos, edge, lane, dimmed, selected, onSelect,
}: EdgeLineProps) {
  const [hovered, setHovered] = useState(false)
  useCursor(hovered)
  const { points, midpoint, tip, rotation } = useMemo(
    () => edgePath(sourcePos, targetPos, lane),
    [sourcePos, targetPos, lane]
  )
  const muted = dimmed && !hovered && !selected
  const color = selected ? '#fbbf24' : hovered ? '#67e8f9' : '#94a3b8'

  return (
    <group
      onClick={e => {
        e.stopPropagation()
        if (e.delta <= 3) onSelect?.(edge.id)
      }}
      onPointerOver={e => {
        if (!onSelect) return
        e.stopPropagation()
        setHovered(true)
      }}
      onPointerOut={() => setHovered(false)}
    >
      <Line
        points={points}
        color={color}
        lineWidth={selected ? 3.5 : hovered ? 2.5 : 1.4}
        opacity={muted ? 0.08 : 1}
        transparent
      />
      <mesh geometry={SHARED_ARROW_GEO} position={tip} quaternion={rotation}>
        <meshBasicMaterial color={color} transparent depthWrite={!muted} opacity={muted ? 0.1 : 1} />
      </mesh>
      {edge.label && !muted && (
        <Billboard position={midpoint}>
          <Text
            position={[0, 3.5, 0]}
            fontSize={hovered || selected ? 3 : 2.4}
            color={hovered || selected ? color : '#e2e8f0'}
            anchorX="center"
            anchorY="middle"
            outlineWidth={0.2}
            outlineColor="#0f172a"
          >
            {edge.label}
          </Text>
        </Billboard>
      )}
    </group>
  )
}, edgeLinePropsEqual)

// sourcePos/targetPos are fresh arrays on every simulation tick, so the default
// shallow memo comparison never matches and EdgeLine re-renders every frame.
// Compare coordinate values instead, so an edge only re-renders when it actually
// moved (or its label/dimmed state changed) — a no-op once the layout settles.
function edgeLinePropsEqual(prev: EdgeLineProps, next: EdgeLineProps): boolean {
  return (
    prev.dimmed === next.dimmed &&
    prev.edge === next.edge &&
    prev.lane === next.lane &&
    prev.selected === next.selected &&
    prev.onSelect === next.onSelect &&
    prev.sourcePos[0] === next.sourcePos[0] &&
    prev.sourcePos[1] === next.sourcePos[1] &&
    prev.sourcePos[2] === next.sourcePos[2] &&
    prev.targetPos[0] === next.targetPos[0] &&
    prev.targetPos[1] === next.targetPos[1] &&
    prev.targetPos[2] === next.targetPos[2]
  )
}

/** Scene content with nodes and edges */
interface SceneContentProps extends EdgeSelection {
  nodes: GraphNode[]
  edges: GraphEdge[]
  selectedNodeId: string | null
  hoveredNodeId: string | null
  onNodeSelect: (id: string | null) => void
  onNodeHover: (id: string | null) => void
  highlightedNodeIds?: Set<string> | null
  focusNodeIds?: Set<string> | null
  layout: LayoutType
  densityParams: DensityParams
}

function SceneContent({
  nodes,
  edges,
  selectedNodeId,
  selectedEdgeId,
  onEdgeSelect,
  hoveredNodeId,
  onNodeSelect,
  onNodeHover,
  highlightedNodeIds,
  focusNodeIds,
  layout,
  densityParams,
}: SceneContentProps) {
  const [positions, setPositions] = useState<Map<string, [number, number, number]>>(
    new Map()
  )
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const simulationRef = useRef<any>(null)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const simNodesRef = useRef<Map<string, any>>(new Map())

  // Incrementally update simulation when graph changes
  useEffect(() => {
    if (nodes.length === 0) {
      if (simulationRef.current) {
        simulationRef.current.stop()
        simulationRef.current = null
        simNodesRef.current.clear()
      }
      setPositions(new Map())
      return
    }

    // Semantic layout: place nodes at their embedding projection instead of
    // running the force simulation, so 'semantic' is visibly distinct from
    // 'force-3d'. Falls back to force when too few nodes carry embeddings.
    if (layout === 'semantic') {
      const { positions: semanticPositions, embeddedCount } =
        projectNodesTo3D(nodes)
      if (embeddedCount >= 2) {
        if (simulationRef.current) {
          simulationRef.current.stop()
          simulationRef.current = null
        }
        setPositions(semanticPositions)
        return
      }
      // No usable embeddings in this snapshot — fall through to force layout.
    }

    const currentNodeMap = simNodesRef.current
    const newNodeIds = new Set(nodes.map(n => n.id))

    // Remove nodes no longer in graph
    for (const [id] of currentNodeMap) {
      if (!newNodeIds.has(id)) {
        currentNodeMap.delete(id)
      }
    }

    // Add new nodes near the centroid of connected neighbors (or random if none)
    for (const node of nodes) {
      if (!currentNodeMap.has(node.id)) {
        // Find ALL connected neighbors already in the layout
        const connectedNeighbors = edges
          .filter(
            e => (e.source === node.id && currentNodeMap.has(e.target)) ||
                 (e.target === node.id && currentNodeMap.has(e.source))
          )
          .map(e => currentNodeMap.get(e.source === node.id ? e.target : e.source)!)

        if (connectedNeighbors.length > 0) {
          // Place near the centroid of all connected neighbors
          const cx = connectedNeighbors.reduce((s, n) => s + (n.x || 0), 0) / connectedNeighbors.length
          const cy = connectedNeighbors.reduce((s, n) => s + (n.y || 0), 0) / connectedNeighbors.length
          const cz = connectedNeighbors.reduce((s, n) => s + (n.z || 0), 0) / connectedNeighbors.length
          currentNodeMap.set(node.id, {
            id: node.id,
            x: cx + (Math.random() - 0.5) * 40,
            y: cy + (Math.random() - 0.5) * 40,
            z: cz + (Math.random() - 0.5) * 40,
          })
        } else {
          currentNodeMap.set(node.id, {
            id: node.id,
            x: (Math.random() - 0.5) * 200,
            y: (Math.random() - 0.5) * 200,
            z: (Math.random() - 0.5) * 200,
          })
        }
      }
    }

    const simNodes = Array.from(currentNodeMap.values())

    // Build links
    const nodeIdSet = new Set(simNodes.map(n => n.id))
    const simLinks = edges
      .filter(e => nodeIdSet.has(e.source) && nodeIdSet.has(e.target))
      .map(e => ({ source: e.source, target: e.target }))

    // Stop previous simulation
    if (simulationRef.current) {
      simulationRef.current.stop()
    }

    const force = densityToForce3D(densityParams)

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const linkForce = forceLink(simLinks).id((d: any) => d.id) as any
    if (linkForce.distance) linkForce.distance(force.linkDistance)

    const simulation = forceSimulation(simNodes, 3)
      .force('charge', forceManyBody().strength(force.chargeStrength))
      .force('link', linkForce)
      .force('center', forceCenter(0, 0, 0))
      .force('collide', forceCollide(10))
      .force('x', forceX(0).strength(force.gravity))
      .force('y', forceY(0).strength(force.gravity))
      .force('z', forceZ(0).strength(force.gravity))
      .alphaDecay(0.02)

    simulationRef.current = simulation

    simulation.on('tick', () => {
      const newPositions = new Map<string, [number, number, number]>()
      for (const node of simNodes) {
        newPositions.set(node.id, [node.x || 0, node.y || 0, node.z || 0])
      }
      setPositions(newPositions)
    })

    // Gentle reheat — not full restart
    simulation.alpha(0.3).restart()

    return () => {
      simulation.stop()
    }
  }, [nodes, edges, layout, densityParams])

  const lanes = useMemo(() => edgeLanes(edges), [edges])

  // Derive focus position: the centroid of the focus set (a selected type plus
  // its members, so picking a type frames that subgraph), falling back to the
  // single selected node. CameraControls lerps the orbit target toward it.
  let focusPosition: [number, number, number] | null = null
  if (focusNodeIds && focusNodeIds.size > 0) {
    let x = 0
    let y = 0
    let z = 0
    let n = 0
    for (const id of focusNodeIds) {
      const p = positions.get(id)
      if (p) {
        x += p[0]
        y += p[1]
        z += p[2]
        n++
      }
    }
    if (n > 0) focusPosition = [x / n, y / n, z / n]
  }
  if (!focusPosition && selectedNodeId) {
    focusPosition = positions.get(selectedNodeId) || null
  }

  return (
    <>
      {/* Camera controls with focus-on-select */}
      <CameraControls focusPosition={focusPosition} />

      {/* Edges */}
      {edges.map(edge => {
        const sourcePos = positions.get(edge.source)
        const targetPos = positions.get(edge.target)
        if (!sourcePos || !targetPos) return null

        return (
          <EdgeLine
            key={edge.id}
            sourcePos={sourcePos}
            targetPos={targetPos}
            edge={edge}
            lane={lanes.get(edge.id) ?? 0}
            selected={edge.id === selectedEdgeId}
            onSelect={onEdgeSelect}
            dimmed={selectedEdgeId !== null
              ? edge.id !== selectedEdgeId
              : !!highlightedNodeIds && !(
                  highlightedNodeIds.has(edge.source) && highlightedNodeIds.has(edge.target)
                )
            }
          />
        )
      })}

      {/* Nodes */}
      {nodes.map(node => {
        const position = positions.get(node.id)
        if (!position) return null

        return (
          <NodeSphere
            key={node.id}
            node={node}
            position={position}
            isSelected={selectedNodeId === node.id}
            isHovered={hoveredNodeId === node.id}
            onSelect={onNodeSelect}
            onHover={onNodeHover}
            dimmed={!!highlightedNodeIds && !highlightedNodeIds.has(node.id)}
          />
        )
      })}
    </>
  )
}

/** Camera controls wrapper — persists position/target across re-renders */
function CameraControls({ focusPosition }: { focusPosition: [number, number, number] | null }) {
  const { camera, gl } = useThree()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const controlsRef = useRef<any>(null)

  // Store camera state so it survives React re-renders
  const savedState = useRef<{ position: THREE.Vector3; target: THREE.Vector3 } | null>(null)

  useEffect(() => {
    const controls = controlsRef.current
    if (controls && savedState.current) {
      camera.position.copy(savedState.current.position)
      controls.target.copy(savedState.current.target)
      controls.update()
    }

    return () => {
      if (controls) {
        savedState.current = {
          position: camera.position.clone(),
          target: controls.target.clone(),
        }
      }
    }
  }, [camera])

  // Smoothly animate toward selected node
  const targetVec = useRef(new THREE.Vector3())

  useFrame(() => {
    if (!controlsRef.current || !focusPosition) return
    targetVec.current.set(focusPosition[0], focusPosition[1], focusPosition[2])
    if (controlsRef.current.target.distanceTo(targetVec.current) > 0.1) {
      controlsRef.current.target.lerp(targetVec.current, 0.05)
      controlsRef.current.update()
    }
  })

  return (
    <OrbitControls
      ref={controlsRef}
      args={[camera, gl.domElement]}
      enableDamping
      dampingFactor={0.15}
      rotateSpeed={1}
      zoomSpeed={1.2}
      panSpeed={0.8}
      minDistance={20}
      maxDistance={6000}
    />
  )
}

/** Main Three.js renderer component */
export function ThreeRenderer({
  graph,
  selectedEdgeId = null,
  onEdgeSelect,
  selectedNodeId,
  hoveredNodeId,
  onNodeSelect,
  onNodeHover,
  highlightedNodeIds,
  focusNodeIds,
  layout,
  densityParams = DEFAULT_DENSITY,
}: RendererProps & Partial<EdgeSelection>) {
  return (
    <Canvas
      camera={{ position: [0, 0, 300], fov: 60, near: 1, far: 20000 }}
      onPointerMissed={() => onNodeSelect(null)}
      onCreated={({ raycaster }) => {
        // Widen Line2 picking in screen pixels without thickening the visible shafts.
        raycaster.params.Line2 = { threshold: 9 }
      }}
      style={{ width: '100%', height: '100%' }}
    >
      {/* Lighting */}
      <ambientLight intensity={0.5} />
      <pointLight position={[100, 100, 100]} intensity={1} />
      <pointLight position={[-100, -100, -100]} intensity={0.5} />

      {/* Scene content (includes controls so it can pass focus position) */}
      <SceneContent
        nodes={graph.nodes}
        edges={graph.edges}
        selectedEdgeId={selectedEdgeId}
        onEdgeSelect={onEdgeSelect}
        selectedNodeId={selectedNodeId}
        hoveredNodeId={hoveredNodeId}
        onNodeSelect={onNodeSelect}
        onNodeHover={onNodeHover}
        highlightedNodeIds={highlightedNodeIds}
        focusNodeIds={focusNodeIds}
        layout={layout}
        densityParams={densityParams}
      />

      {/* Grid helper for orientation */}
      <gridHelper args={[400, 20, '#333333', '#222222']} rotation={[Math.PI / 2, 0, 0]} />
    </Canvas>
  )
}
