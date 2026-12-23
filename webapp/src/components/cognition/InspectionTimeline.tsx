import type { InspectionRecord } from '@logos/sophia-sdk'
import {
  inspectionRecordKey,
  recordTime,
  type ObservedRecord,
} from '../../lib/cognitive-inspection'

const LANES = [
  'Delivery',
  'Experience',
  'HCG / bindings',
  'Association',
  'Context',
  'Body / maintenance',
]

function lane(record: InspectionRecord) {
  switch (record.detail.kind) {
    case 'delivery':
      return 0
    case 'graph':
    case 'binding':
      return 2
    case 'association':
      return 3
    case 'context':
      return 4
    case 'body':
    case 'maintenance':
      return 5
    case 'receipt':
      if (
        ['graph_annotation', 'graph_bound_annotation'].includes(
          record.detail.role ?? ''
        )
      )
        return 2
      if (record.detail.role === 'association_query') return 3
      return 1
    default:
      return 1
  }
}

function displayKind(record: InspectionRecord) {
  return record.detail.kind === 'receipt'
    ? record.detail.role || 'receipt'
    : record.detail.kind
}

export function InspectionTimeline({
  records,
  selected,
  select,
  caseId,
  compact = false,
}: {
  records: ObservedRecord[]
  selected: string | null
  select: (item: ObservedRecord) => void
  caseId: string
  compact?: boolean
}) {
  return (
    <div
      className={`ci-timeline ${compact ? 'ci-timeline-compact' : ''}`}
      aria-label="Cognitive events timeline"
    >
      <div className="ci-lane-head">
        <span>Time / sequence</span>
        {LANES.map(name => (
          <span key={name}>{name}</span>
        ))}
      </div>
      {records.length === 0 && (
        <p className="ci-empty">No recorded events in the loaded scope.</p>
      )}
      {records.map(item => {
        const record = item.record
        const key = inspectionRecordKey(item)
        const time = recordTime(record)
        return (
          <div
            key={key}
            className={`ci-timeline-row ${caseId && record.correlation.caseId === caseId ? 'ci-case-row' : ''}`}
          >
            <div className="ci-time">
              <time>{time.value?.toISOString().slice(11, 23) ?? '—'}</time>
              <small>{time.basis}</small>
              <small>
                {record.correlation.sequence != null &&
                  `#${record.correlation.sequence} · `}
                {item.owner}
              </small>
            </div>
            <button
              style={{ gridColumn: lane(record) + 2 }}
              type="button"
              className={`ci-event ci-lane-${lane(record)} ${key === selected ? 'ci-event-selected' : ''}`}
              aria-pressed={key === selected}
              onClick={() => select(item)}
            >
              <strong>{displayKind(record).replace(/_/g, ' ')}</strong>
              <span>{record.outcome}</span>
              {compact && <small>{LANES[lane(record)]}</small>}
              {record.availability && record.availability !== 'available' && (
                <small>{record.availability}</small>
              )}
              {record.correlation.caseId && (
                <small>{record.correlation.caseId}</small>
              )}
            </button>
          </div>
        )
      })}
    </div>
  )
}
