import { useMemo, useState } from 'react'
import {
  availableMetrics,
  describeSamples,
  metricRows,
  type CasePair,
} from '../../lib/baseline-comparison'

const format = (value: number | undefined) =>
  value == null
    ? '—'
    : new Intl.NumberFormat(undefined, { maximumSignificantDigits: 6 }).format(
        value
      )

export function ComparisonMeasurements({
  pairs,
  select,
  referenceIdentity,
  candidateIdentity,
}: {
  pairs: CasePair[]
  select: (key: string) => void
  referenceIdentity: string
  candidateIdentity: string
}) {
  const metrics = useMemo(() => availableMetrics(pairs), [pairs])
  const [metricKey, setMetricKey] = useState('')
  const metric = metrics.find(item => item.key === metricKey) ?? metrics[0]
  const rows = metric ? metricRows(pairs, metric) : []
  const reference = describeSamples(rows.flatMap(row => row.reference))
  const candidate = describeSamples(rows.flatMap(row => row.candidate))
  const deltas = describeSamples(
    rows.flatMap(row => (row.delta == null ? [] : [row.delta]))
  )
  const min = Math.min(reference.min ?? Infinity, candidate.min ?? Infinity)
  const max = Math.max(reference.max ?? -Infinity, candidate.max ?? -Infinity)
  const position = (value: number) =>
    min === max ? 50 : 5 + (90 * (value - min)) / (max - min)
  return (
    <section className="bc-panel">
      <div className="ci-panel-title">
        <h2>Recorded measurements</h2>
        {metric && (
          <label>
            Measure
            <select
              aria-label="Measurement"
              value={metric.key}
              onChange={e => setMetricKey(e.target.value)}
            >
              {metrics.map(item => (
                <option key={item.key} value={item.key}>
                  {item.name} ({item.unit}) · {item.capabilityId} /{' '}
                  {item.intervention}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {!metric ? (
        <p className="ci-empty">
          No numeric measurements recorded for the selected conditions.
        </p>
      ) : (
        <>
          <div className="bc-measure-summary">
            {(
              [
                ['Reference', reference, referenceIdentity],
                ['Candidate', candidate, candidateIdentity],
                ['Matched delta', deltas, null],
              ] as const
            ).map(([label, summary, identity]) => (
              <div key={label}>
                <strong>{label}</strong>
                {identity && <small className="ci-muted">{identity}</small>}
                <span>{summary.count} samples</span>
                <span>
                  Min {format(summary.min)} · median {format(summary.median)} ·
                  max {format(summary.max)} {metric.unit}
                </span>
              </div>
            ))}
          </div>
          <p className="ci-muted">
            Dots represent recorded case samples. A line joins one measurement
            on each side of a matched case. Delta = candidate − reference.
            Missing samples remain blank.
          </p>
          <div className="bc-measure-legend">
            <span>
              <i className="bc-dot bc-dot-ref" /> Reference
            </span>
            <span>
              <i className="bc-dot bc-dot-candidate" /> Candidate
            </span>
          </div>
          <div className="bc-measure-axis">
            <span>Case</span>
            <span className="bc-axis-range">
              <span>
                {format(min)} {metric.unit}
              </span>
              <span>
                {format(max)} {metric.unit}
              </span>
            </span>
            <span>Reference</span>
            <span>Candidate</span>
            <span>Δ</span>
          </div>
          <div
            className="bc-measure-chart"
            aria-label="Per-case recorded measurement plot"
          >
            {rows.map(row => (
              <div className="bc-measure-row" key={row.pair.key}>
                <button
                  type="button"
                  className="ci-inline-link"
                  onClick={() => select(row.pair.key)}
                  title={`${row.pair.caseId} · ${row.pair.capabilityId} · ${row.pair.intervention}`}
                >
                  {row.pair.caseId}
                  <small>{row.pair.intervention}</small>
                </button>
                <div className="bc-measure-track">
                  {row.delta != null && (
                    <span
                      className="bc-measure-line"
                      style={{
                        left: `${Math.min(position(row.reference[0]), position(row.candidate[0]))}%`,
                        width: `${Math.abs(position(row.reference[0]) - position(row.candidate[0]))}%`,
                      }}
                    />
                  )}
                  {row.reference.map((value, index) => (
                    <span
                      key={`r${index}`}
                      className="bc-dot bc-dot-ref"
                      style={{ left: `${position(value)}%` }}
                      title={`Reference ${value} ${metric.unit}`}
                    />
                  ))}
                  {row.candidate.map((value, index) => (
                    <span
                      key={`c${index}`}
                      className="bc-dot bc-dot-candidate"
                      style={{ left: `${position(value)}%` }}
                      title={`Candidate ${value} ${metric.unit}`}
                    />
                  ))}
                </div>
                <span className="bc-numeric">
                  {row.reference.length
                    ? row.reference.map(format).join(', ')
                    : '—'}
                </span>
                <span className="bc-numeric">
                  {row.candidate.length
                    ? row.candidate.map(format).join(', ')
                    : '—'}
                </span>
                <span className="bc-numeric">{format(row.delta)}</span>
              </div>
            ))}
          </div>
          <p className="ci-muted">
            The case measurement schema records values and units. Time-indexed
            resource or storage growth series require captured sample
            timestamps.
          </p>
        </>
      )}
    </section>
  )
}
