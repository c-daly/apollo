import { useState } from 'react'
import type { CaseResult } from '@logos/sophia-sdk'
import {
  InspectionEvidence,
  ReadbackEvidence,
} from '../cognition/InspectionEvidence'
import { InspectionTimeline } from '../cognition/InspectionTimeline'
import {
  inspectionRecordKey,
  recordsForCase,
  recordedReadback,
  type ObservedRecord,
} from '../../lib/cognitive-inspection'
import type { ComparisonRun } from '../../lib/baseline-comparison-context'

function JsonValue({ value }: { value: unknown }) {
  return value == null ? (
    <p className="ci-muted">Not recorded</p>
  ) : (
    <pre className="ci-material">
      {typeof value === 'string' ? value : JSON.stringify(value, null, 2)}
    </pre>
  )
}

export function ComparisonCaseEvidence({
  title,
  run,
  result,
  caseId,
}: {
  title: string
  run: ComparisonRun
  result?: CaseResult
  caseId: string
}) {
  const records = recordsForCase(run.records, caseId)
  const initial =
    records.find(
      item =>
        result?.evidence?.some(
          ref =>
            ref.relation === 'recorded_decision' &&
            ref.id === item.record.correlation.eventId
        ) && item.record.detail.kind !== 'receipt'
    ) ?? records.find(item => item.record.correlation.caseId === caseId)
  const [selectedKey, setSelectedKey] = useState<string>()
  const selected =
    run.records.find(item => inspectionRecordKey(item) === selectedKey) ??
    initial
  const activeKey = selected && inspectionRecordKey(selected)
  const readback = selected && recordedReadback(run, selected)

  function select(item: ObservedRecord) {
    setSelectedKey(inspectionRecordKey(item))
  }
  function findReference(
    id: string,
    lifeId?: string,
    owner?: 'sophia' | 'hermes'
  ) {
    const targets = run.records.filter(
      item =>
        (!lifeId || item.record.correlation.lifeId === lifeId) &&
        (!owner || item.owner === owner)
    )
    return (
      targets.find(item => item.record.recordId === id) ??
      targets.find(
        item =>
          item.record.correlation.eventId === id &&
          item.record.detail.kind !== 'receipt'
      ) ??
      targets.find(item => item.record.correlation.eventId === id)
    )
  }
  function follow(id: string, lifeId?: string, owner?: 'sophia' | 'hermes') {
    const item = findReference(id, lifeId, owner)
    if (!item) return false
    select(item)
    return true
  }

  return (
    <section className="bc-case-side" aria-label={`${title} case evidence`}>
      <div className="ci-panel-title">
        <h3>{title}</h3>
        <span>{run.run.manifest.runId}</span>
      </div>
      {result ? (
        <>
          <p>
            <span className={`bc-outcome bc-outcome-${result.outcome}`}>
              {result.outcome.replace(/_/g, ' ')}
            </span>{' '}
            <span className="ci-muted">{result.intervention}</span>
          </p>
          {result.reason && <p className="bc-reason">{result.reason}</p>}
          <details open>
            <summary>Expected result</summary>
            <JsonValue value={result.expected} />
          </details>
          <details open>
            <summary>Observed result</summary>
            <JsonValue value={result.observed} />
          </details>
          <details>
            <summary>Measurements ({result.measurements?.length ?? 0})</summary>
            {result.measurements?.length ? (
              <dl className="ci-fields">
                {result.measurements.map((measure, index) => (
                  <div key={index}>
                    <dt>{measure.name}</dt>
                    <dd>
                      {measure.value} {measure.unit}
                    </dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="ci-muted">No measurements recorded.</p>
            )}
          </details>
          <h4>Evidence references</h4>
          {result.evidence?.length ? (
            <ul className="ci-reference-list">
              {result.evidence.map((reference, index) => {
                const target = findReference(
                  reference.id,
                  reference.lifeId ?? undefined
                )
                return (
                  <li key={`${reference.id}:${index}`}>
                    <span className="ci-tag">{reference.kind}</span>
                    {target ? (
                      <button
                        type="button"
                        className="ci-inline-link"
                        onClick={() => select(target)}
                      >
                        {reference.id}
                      </button>
                    ) : (
                      <code>{reference.id}</code>
                    )}
                    {reference.relation && (
                      <span className="ci-muted">{reference.relation}</span>
                    )}
                    {reference.digest && (
                      <code className="ci-digest">{reference.digest}</code>
                    )}
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="ci-muted">No case evidence references recorded.</p>
          )}
        </>
      ) : (
        <p className="ci-warning">No corresponding case result in this run.</p>
      )}
      <section className="bc-case-timeline">
        <div className="ci-panel-title">
          <h4>Captured case timeline</h4>
          <span>{records.length} records</span>
        </div>
        <p className="ci-muted">
          Captured events for this case include related events in the same
          conversation. The intervention result is shown above.
        </p>
        {run.records.length === 0 ? (
          <p className="ci-empty">
            Attach this run's inspection.json and optional readbacks.json to
            inspect recorded evidence.
          </p>
        ) : (
          <div className="bc-timeline-scroll">
            <InspectionTimeline
              records={records}
              selected={activeKey ?? null}
              select={select}
              caseId={caseId}
              compact
            />
          </div>
        )}
      </section>
      {selected && (
        <section className="bc-selected-evidence">
          <InspectionEvidence
            key={activeKey}
            record={selected.record}
            onEvent={follow}
          />
          {readback ? (
            <ReadbackEvidence readback={readback} />
          ) : (
            <p className="ci-muted">
              No retained material readback loaded for this event.
            </p>
          )}
        </section>
      )}
    </section>
  )
}
