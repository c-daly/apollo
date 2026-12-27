/**
 * Explorer Page - HCG Graph Visualization
 */

import { useSearchParams } from 'react-router-dom'
import { HCGExplorer } from '../components/hcg-explorer'

export default function Explorer() {
  const [params] = useSearchParams()
  const nodeId = params.get('node') ?? undefined
  const inspection = params.get('inspection') === '1'
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <HCGExplorer
        key={nodeId ?? 'default'}
        initialNodeId={nodeId}
        allowMockFallback={!inspection}
        defaultViewMode="3d"
        refreshInterval={15000}
      />
    </div>
  )
}
