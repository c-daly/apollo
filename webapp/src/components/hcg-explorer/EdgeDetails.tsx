import { useLayoutEffect, useRef } from 'react'
import type { GraphEdge, GraphNode } from './types'

interface EdgeDetailsProps {
  edge: GraphEdge
  nodes: GraphNode[]
  onSelectNode: (id: string | null) => void
}

export function EdgeDetails({ edge, nodes, onSelectNode }: EdgeDetailsProps) {
  const panel = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    panel.current?.scrollIntoView?.({ block: 'nearest' })
  }, [edge.id])

  function endpoint(label: string, id: string) {
    const node = nodes.find(n => n.id === id)
    return (
      <div className="hcg-detail-row">
        <span className="hcg-detail-label">{label}</span>
        <button
          className="hcg-btn hcg-detail-value"
          title={id}
          onClick={() => onSelectNode(id)}
        >
          {node?.label || id}
        </button>
      </div>
    )
  }

  return (
    <section
      ref={panel}
      className="hcg-panel hcg-edge-details"
      aria-label="Edge details"
    >
      <div className="hcg-panel-header">
        <span className="hcg-panel-title">Edge details</span>
        <button className="hcg-btn" onClick={() => onSelectNode(null)}>
          Clear
        </button>
      </div>
      <div className="hcg-panel-content">
        {endpoint('Source', edge.source)}
        <div className="hcg-edge-relation">↓ {edge.label}</div>
        {endpoint('Target', edge.target)}
        <div className="hcg-detail-row">
          <span className="hcg-detail-label">Edge ID</span>
          <span className="hcg-detail-value">{edge.id}</span>
        </div>
        {Object.keys(edge.properties ?? {}).length > 0 && (
          <div className="hcg-properties">
            {JSON.stringify(edge.properties, null, 2)}
          </div>
        )}
      </div>
    </section>
  )
}
