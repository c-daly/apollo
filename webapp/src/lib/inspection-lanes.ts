import type { InspectionRecord } from '@logos/sophia-sdk'

export const INSPECTION_LANES = [
  { id: 'delivery', label: 'Delivery' },
  { id: 'experience', label: 'Experience' },
  { id: 'graph', label: 'HCG / bindings' },
  { id: 'association', label: 'Association' },
  { id: 'context', label: 'Context' },
  { id: 'checkpoint', label: 'Checkpoint' },
  { id: 'maintenance', label: 'Maintenance' },
  { id: 'body', label: 'Body' },
] as const

export type InspectionLane = (typeof INSPECTION_LANES)[number]['id']

export function inspectionLane(record: InspectionRecord): InspectionLane {
  switch (record.detail.kind) {
    case 'delivery':
    case 'association':
    case 'context':
    case 'checkpoint':
    case 'maintenance':
    case 'body':
      return record.detail.kind
    case 'graph':
    case 'binding':
      return 'graph'
    case 'receipt':
      if (
        ['graph_annotation', 'graph_bound_annotation'].includes(
          record.detail.role ?? ''
        )
      )
        return 'graph'
      if (record.detail.role === 'association_query') return 'association'
      return 'experience'
    default:
      return 'experience'
  }
}

export function inspectionLaneIndex(record: InspectionRecord) {
  return INSPECTION_LANES.findIndex(item => item.id === inspectionLane(record))
}

export function recordedContextGeneration(record: InspectionRecord) {
  if (record.detail.kind === 'context') return record.detail.generation
  if (record.detail.kind === 'delivery') return record.detail.contextGeneration
  return undefined
}
