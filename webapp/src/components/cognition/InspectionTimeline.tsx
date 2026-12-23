import type { InspectionRecord } from '@logos/sophia-sdk'
import {
  inspectionRecordKey,
  recordTime,
  type ObservedRecord,
} from '../../lib/cognitive-inspection'
import {
  INSPECTION_LANES,
  inspectionLaneIndex,
} from '../../lib/inspection-lanes'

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
  const mixedRuns =
    new Set(records.map(item => item.record.correlation.runId ?? null)).size > 1
  return (
    <div
      className={`ci-timeline ${compact ? 'ci-timeline-compact' : ''}`}
      aria-label="Cognitive events timeline"
    >
      <div className="ci-lane-head">
        <span>Time / sequence</span>
        {INSPECTION_LANES.map(lane => (
          <span key={lane.id}>{lane.label}</span>
        ))}
      </div>
      {records.length === 0 && (
        <p className="ci-empty">No recorded events in the loaded scope.</p>
      )}
      {records.map(item => {
        const record = item.record
        const key = inspectionRecordKey(item)
        const time = recordTime(record)
        const lane = inspectionLaneIndex(record)
        return (
          <div
            key={key}
            className={`ci-timeline-row ${caseId && record.correlation.caseId === caseId ? 'ci-case-row' : ''}`}
          >
            <div className="ci-time">
              <time>{time.value?.toISOString().slice(11, 23) ?? '—'}</time>
              {time.value && (
                <small>{time.value.toISOString().slice(0, 10)}</small>
              )}
              <small>{time.basis}</small>
              <small>
                {record.correlation.sequence != null &&
                  `#${record.correlation.sequence} · `}
                {item.owner}
              </small>
              {mixedRuns && (
                <small>
                  {record.correlation.runId ?? 'Run identity unavailable'}
                </small>
              )}
            </div>
            <button
              style={{ gridColumn: lane + 2 }}
              type="button"
              className={`ci-event ci-lane-${lane} ${key === selected ? 'ci-event-selected' : ''}`}
              aria-pressed={key === selected}
              onClick={() => select(item)}
            >
              <strong>{displayKind(record).replace(/_/g, ' ')}</strong>
              <span>{record.outcome}</span>
              <small>
                {record.producer} · {INSPECTION_LANES[lane].label}
              </small>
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
