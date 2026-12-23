import { useEffect, useMemo, useRef, useState } from 'react'
import {
  useBaselineComparison,
  type Side,
} from '../lib/baseline-comparison-context'
import {
  compareRuns,
  comparisonReport,
  fullComparisonReport,
  caseReport,
  countResults,
  countDispositions,
  groupPairs,
  DISPOSITIONS,
  OUTCOMES,
  type CasePair,
  type Counts,
} from '../lib/baseline-comparison'
import { ComparisonCaseEvidence } from '../components/baseline/ComparisonCaseEvidence'
import { ComparisonMeasurements } from '../components/baseline/ComparisonMeasurements'
import './CognitiveInvestigation.css'
import './BaselineComparison.css'

function download(name: string, value: unknown) {
  const blob =
    value instanceof Blob
      ? value
      : new Blob([JSON.stringify(value, null, 2) + '\n'], {
          type: 'application/json',
        })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function display(value: unknown) {
  return value == null
    ? 'Not recorded'
    : typeof value === 'string'
      ? value
      : JSON.stringify(value)
}

function RunSlot({ side }: { side: Side }) {
  const { slots, loadBaseline, attachEvidence, remove } =
    useBaselineComparison()
  const slot = slots[side]
  const value = slot.value
  const manifest = value?.run.manifest
  const title = side === 'reference' ? 'Reference' : 'Candidate'
  return (
    <section className="bc-panel" aria-label={`${title} run`}>
      <div className="ci-panel-title">
        <h2>{title}</h2>
        {value && (
          <button
            type="button"
            disabled={slot.busy}
            onClick={() => remove(side)}
          >
            Remove
          </button>
        )}
      </div>
      <div className="bc-uploads">
        <label>
          {title} baseline.json
          <input
            type="file"
            accept=".json,application/json"
            disabled={slot.busy}
            onChange={event => {
              const file = event.target.files?.[0]
              if (file) void loadBaseline(side, file)
              event.target.value = ''
            }}
          />
        </label>
        <label>
          {title} inspection and readbacks
          <input
            type="file"
            multiple
            accept=".json,application/json"
            disabled={slot.busy || !value}
            onChange={event => {
              const files = Array.from(event.target.files ?? [])
              if (files.length) void attachEvidence(side, files)
              event.target.value = ''
            }}
          />
        </label>
      </div>
      {slot.busy && <p className="ci-muted">Reading artifacts…</p>}
      {slot.error && (
        <p className="ci-warning" role="alert">
          {slot.error}
        </p>
      )}
      {value && manifest ? (
        <>
          <div className="bc-run-overview">
            <strong>{manifest.profile}</strong>
            <span>
              {value.run.cases.length} case results · {value.records.length}{' '}
              inspection records · {value.readbacks.size} readbacks
            </span>
            <code>{manifest.runId}</code>
            {manifest.settings?.run_status && (
              <span className="ci-tag">
                {display(manifest.settings.run_status)}
              </span>
            )}
          </div>
          {manifest.settings?.independence && (
            <p className="ci-muted">
              Experimental scope: {display(manifest.settings.independence)}
            </p>
          )}
          {manifest.settings?.fixture && (
            <p className="ci-warning">{display(manifest.settings.fixture)}</p>
          )}
          <details>
            <summary>Run identity and provenance</summary>
            <dl className="ci-fields">
              <div>
                <dt>Corpus</dt>
                <dd>{manifest.corpusVersion}</dd>
              </div>
              <div>
                <dt>Protocol</dt>
                <dd>{manifest.protocolVersion}</dd>
              </div>
              <div>
                <dt>Started</dt>
                <dd>{manifest.startedAt.toISOString()}</dd>
              </div>
              <div>
                <dt>Completed</dt>
                <dd>{manifest.completedAt?.toISOString() ?? 'Not recorded'}</dd>
              </div>
              {Object.entries(manifest.revisions ?? {}).map(([repo, rev]) => (
                <div key={repo}>
                  <dt>{repo}</dt>
                  <dd>
                    <code>{rev}</code>
                  </dd>
                </div>
              ))}
              {Object.entries(manifest.settings ?? {}).map(([key, setting]) => (
                <div key={key}>
                  <dt>{key}</dt>
                  <dd>{display(setting)}</dd>
                </div>
              ))}
            </dl>
          </details>
          <p className="ci-muted">
            Loaded: {value.sourceNames.join(', ')} · local artifacts displayed
            as supplied.
          </p>
          {value.pageStatuses.map((status, index) => (
            <p key={index} className="ci-muted">
              {status}
            </p>
          ))}
          {value.warnings.map((warning, index) => (
            <p key={index} className="ci-warning">
              {warning}
            </p>
          ))}
          <button
            type="button"
            onClick={() =>
              download(
                `${side}-${manifest.runId}-baseline.json`,
                value.baselineFile
              )
            }
          >
            Export run JSON
          </button>
        </>
      ) : (
        <p className="ci-muted">
          Choose the baseline manifest to begin. Recorded evidence can be
          attached separately.
        </p>
      )}
    </section>
  )
}

const outcomeLabels: Record<(typeof OUTCOMES)[number], string> = {
  passed: 'Passed',
  abstained: 'Correct abstention',
  failed: 'Failed',
  error: 'Error',
  integrity_violation: 'Integrity violation',
  unmeasured: 'Unmeasured',
}

function OutcomeCounts({ counts }: { counts: Counts }) {
  return (
    <div className="bc-counts">
      <strong>
        {counts.graded}/{counts.total} graded
      </strong>
      <div className="bc-outcome-bar" aria-label="Outcome counts">
        {OUTCOMES.map(
          outcome =>
            counts[outcome] > 0 && (
              <span
                key={outcome}
                className={`bc-bar-${outcome}`}
                title={`${outcomeLabels[outcome]}: ${counts[outcome]}`}
                style={{ flexGrow: counts[outcome] }}
              />
            )
        )}
      </div>
      <div className="bc-count-labels">
        {OUTCOMES.map(outcome => (
          <span key={outcome}>
            {outcomeLabels[outcome]} <strong>{counts[outcome]}</strong>
          </span>
        ))}
      </div>
      <small>
        {counts.cases} case IDs · {counts.families} families
      </small>
    </div>
  )
}

function CapabilityMatrix({
  pairs,
  byFamily,
}: {
  pairs: CasePair[]
  byFamily: boolean
}) {
  const groups = groupPairs(pairs, byFamily)
  return (
    <div className="bc-table-scroll bc-matrix-scroll">
      <table className="bc-table bc-matrix">
        <thead>
          <tr>
            <th>Capability / condition</th>
            <th>Reference</th>
            <th>Candidate</th>
            <th>Paired dispositions</th>
          </tr>
        </thead>
        <tbody>
          {groups.map(group => {
            const ref = countResults(
              group.pairs.flatMap(pair =>
                pair.reference ? [pair.reference] : []
              )
            )
            const cand = countResults(
              group.pairs.flatMap(pair =>
                pair.candidate ? [pair.candidate] : []
              )
            )
            const dispositions = countDispositions(group.pairs)
            return (
              <tr
                key={`${group.capabilityId}:${group.intervention}:${group.familyId ?? ''}`}
              >
                <th scope="row">
                  {group.capabilityId}
                  <small>
                    {group.intervention}
                    {group.familyId && ` · ${group.familyId}`}
                  </small>
                </th>
                <td>
                  <OutcomeCounts counts={ref} />
                </td>
                <td>
                  <OutcomeCounts counts={cand} />
                </td>
                <td>
                  <div className="bc-pair-counts">
                    {DISPOSITIONS.filter(
                      disposition => dispositions[disposition] > 0
                    ).map(disposition => (
                      <span
                        className={`bc-disposition bc-disposition-${disposition}`}
                        key={disposition}
                      >
                        {disposition.replace(/-/g, ' ')}{' '}
                        {dispositions[disposition]}
                      </span>
                    ))}
                    <small>{group.pairs.length} identities</small>
                  </div>
                </td>
              </tr>
            )
          })}
          {!groups.length && (
            <tr>
              <td colSpan={4}>No results in the selected scope.</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}

function Outcome({ outcome }: { outcome?: (typeof OUTCOMES)[number] }) {
  return outcome ? (
    <span className={`bc-outcome bc-outcome-${outcome}`}>
      {outcomeLabels[outcome]}
    </span>
  ) : (
    <span className="ci-muted">Missing</span>
  )
}

const FILTERS = ['all', ...DISPOSITIONS] as const

export default function BaselineComparison() {
  const { slots } = useBaselineComparison()
  const ref = slots.reference.value
  const cand = slots.candidate.value
  const comparison = useMemo(
    () =>
      ref && cand
        ? compareRuns(ref.run, cand.run, ref.runWire, cand.runWire)
        : undefined,
    [ref, cand]
  )
  const [family, setFamily] = useState('')
  const [capability, setCapability] = useState('')
  const [intervention, setIntervention] = useState('')
  const [disposition, setDisposition] =
    useState<(typeof FILTERS)[number]>('all')
  const [byFamily, setByFamily] = useState(false)
  const [selectedKey, setSelectedKey] = useState('')
  const pairs = comparison?.pairs ?? []
  const activeFamily = pairs.some(pair => pair.familyId === family)
    ? family
    : ''
  const activeCapability = pairs.some(pair => pair.capabilityId === capability)
    ? capability
    : ''
  const activeIntervention = pairs.some(
    pair => pair.intervention === intervention
  )
    ? intervention
    : ''
  const scope = pairs.filter(
    pair =>
      (!activeFamily || pair.familyId === activeFamily) &&
      (!activeCapability || pair.capabilityId === activeCapability) &&
      (!activeIntervention || pair.intervention === activeIntervention)
  )
  const shown = scope
    .filter(pair => disposition === 'all' || pair.disposition === disposition)
    .sort(
      (left, right) =>
        DISPOSITIONS.indexOf(left.disposition) -
        DISPOSITIONS.indexOf(right.disposition)
    )
  const selected = pairs.find(pair => pair.key === selectedKey)
  const panelRef = useRef<HTMLElement>(null)
  useEffect(() => {
    if (selectedKey)
      panelRef.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' })
  }, [selectedKey])
  const totals = countDispositions(scope)
  function select(key: string) {
    setSelectedKey(key)
  }
  return (
    <div className="ci-page bc-page">
      <header className="ci-header">
        <div>
          <h1>Functional baseline comparison</h1>
          <p>
            Review paired capability outcomes, conditions and captured cognitive
            evidence.
          </p>
        </div>
        {comparison && (
          <div className="bc-export-actions">
            <button
              type="button"
              onClick={() =>
                download(
                  `comparison-${comparison.reference.manifest.runId}-${comparison.candidate.manifest.runId}.json`,
                  comparisonReport(comparison)
                )
              }
            >
              Export comparison JSON
            </button>
            <button
              type="button"
              onClick={() =>
                download(
                  `report-${comparison.reference.manifest.runId}-${comparison.candidate.manifest.runId}.json`,
                  fullComparisonReport(comparison)
                )
              }
            >
              Export report with manifests
            </button>
          </div>
        )}
      </header>
      <div className="bc-two-column">
        <RunSlot side="reference" />
        <RunSlot side="candidate" />
      </div>
      {comparison && ref && cand ? (
        <>
          <section className="bc-panel" aria-label="Comparison compatibility">
            <div className="ci-panel-title">
              <h2>Comparison compatibility</h2>
              <span
                className={`bc-disposition bc-disposition-${comparison.compatible ? 'improved' : 'incomparable'}`}
              >
                {comparison.compatible
                  ? 'Protocol matched'
                  : 'Incomparable protocols'}
              </span>
            </div>
            <div className="bc-compatibility">
              {Object.entries(comparison.compatibility).map(([key, value]) => (
                <div key={key}>
                  <strong>{key.replace(/_/g, ' ')}</strong>
                  <span
                    className={
                      value ? 'ci-status-available' : 'ci-status-unavailable'
                    }
                  >
                    {value ? 'Match' : 'Mismatch or unavailable'}
                  </span>
                </div>
              ))}
            </div>
            {ref.run.manifest.runId === cand.run.manifest.runId && (
              <p className="ci-warning">
                Both slots contain the same run identity. This is a comparison
                of the supplied files.
              </p>
            )}
            {comparison.compatible ? (
              <p className="ci-muted">
                The corpus, protocol, profile and corpus hash match. Case
                expectations must also match. Gains and losses use the recorded
                grader outcomes.
              </p>
            ) : (
              <p className="ci-warning">
                Pairs are marked incomparable. Individual recorded outcomes and
                measurements remain visible.
              </p>
            )}
            <details>
              <summary>
                Changed settings ({comparison.changedSettings.length})
              </summary>
              <div className="bc-table-scroll">
                <table className="bc-table">
                  <thead>
                    <tr>
                      <th>Setting</th>
                      <th>Reference</th>
                      <th>Candidate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {comparison.changedSettings.map(change => (
                      <tr key={change.label}>
                        <th>{change.label}</th>
                        <td>{display(change.reference)}</td>
                        <td>{display(change.candidate)}</td>
                      </tr>
                    ))}
                    {!comparison.changedSettings.length && (
                      <tr>
                        <td colSpan={3}>No recorded setting changes.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </details>
          </section>
          <section className="bc-panel">
            <div className="ci-panel-title">
              <h2>Capability matrix</h2>
              <label className="bc-checkbox">
                <input
                  type="checkbox"
                  checked={byFamily}
                  onChange={e => setByFamily(e.target.checked)}
                />{' '}
                Split by family
              </label>
            </div>
            <div className="bc-filter-row">
              {(
                [
                  [
                    'Family',
                    activeFamily,
                    setFamily,
                    pairs.map(pair => pair.familyId),
                  ],
                  [
                    'Capability',
                    activeCapability,
                    setCapability,
                    pairs.map(pair => pair.capabilityId),
                  ],
                  [
                    'Condition',
                    activeIntervention,
                    setIntervention,
                    pairs.map(pair => pair.intervention),
                  ],
                ] as const
              ).map(([label, value, setter, values]) => (
                <label key={label}>
                  {label}
                  <select
                    aria-label={label}
                    value={value}
                    onChange={e => setter(e.target.value)}
                  >
                    <option value="">All</option>
                    {[...new Set(values)].sort().map(item => (
                      <option key={item}>{item}</option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            <p className="ci-muted">
              Denominators are recorded case results. Graded outcomes are
              passed, correctly abstained and failed; errors, integrity
              violations and unmeasured checks are reported separately. Family
              counts identify recorded history groups. Check the run's
              independence setting for experimental scope.
            </p>
            <CapabilityMatrix pairs={scope} byFamily={byFamily} />
          </section>
          <section className="bc-panel">
            <div className="ci-panel-title">
              <h2>Paired case changes</h2>
              <label>
                Disposition
                <select
                  aria-label="Disposition"
                  value={disposition}
                  onChange={e =>
                    setDisposition(e.target.value as (typeof FILTERS)[number])
                  }
                >
                  {FILTERS.map(filter => (
                    <option key={filter} value={filter}>
                      {filter === 'all'
                        ? 'All results'
                        : filter.replace(/-/g, ' ')}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="bc-totals">
              {DISPOSITIONS.map(status => (
                <button
                  key={status}
                  type="button"
                  aria-pressed={disposition === status}
                  onClick={() =>
                    setDisposition(current =>
                      current === status ? 'all' : status
                    )
                  }
                >
                  <span>{status.replace(/-/g, ' ')}</span>
                  <strong>{totals[status]}</strong>
                </button>
              ))}
            </div>
            <p className="ci-muted">
              {shown.length} of {scope.length} case identities shown.
              Failed-to-passed or correctly abstained pairs count as
              improvements; the reverse counts as regressions. Changed
              expectations or incompatible protocols remain incomparable.
            </p>
            <div className="bc-table-scroll bc-pair-scroll">
              <table className="bc-table">
                <thead>
                  <tr>
                    <th>Family / case</th>
                    <th>Capability / condition</th>
                    <th>Reference</th>
                    <th>Candidate</th>
                    <th>Change</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map(pair => (
                    <tr
                      key={pair.key}
                      className={
                        selectedKey === pair.key ? 'bc-selected-row' : ''
                      }
                    >
                      <th>
                        <button
                          type="button"
                          className="ci-inline-link"
                          onClick={() => select(pair.key)}
                          aria-pressed={selectedKey === pair.key}
                        >
                          {pair.caseId}
                        </button>
                        <small>{pair.familyId}</small>
                      </th>
                      <td>
                        {pair.capabilityId}
                        <small>{pair.intervention}</small>
                      </td>
                      <td>
                        <Outcome outcome={pair.reference?.outcome} />
                      </td>
                      <td>
                        <Outcome outcome={pair.candidate?.outcome} />
                      </td>
                      <td>
                        <span
                          className={`bc-disposition bc-disposition-${pair.disposition}`}
                        >
                          {pair.disposition.replace(/-/g, ' ')}
                        </span>
                        {pair.expectedChanged && (
                          <small>Expected result changed</small>
                        )}
                      </td>
                    </tr>
                  ))}
                  {!shown.length && (
                    <tr>
                      <td colSpan={5}>No matching case identities.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
          {selected ? (
            <section
              className="bc-panel"
              ref={panelRef}
              aria-label="Selected paired case"
            >
              <div className="ci-panel-title">
                <div>
                  <h2>{selected.caseId}</h2>
                  <p className="ci-muted">
                    {selected.capabilityId} · {selected.intervention} ·{' '}
                    {selected.disposition.replace(/-/g, ' ')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    download(
                      `${selected.caseId}-case-comparison.json`,
                      caseReport(comparison, selected)
                    )
                  }
                >
                  Export selected case JSON
                </button>
              </div>
              <div className="bc-two-column">
                <ComparisonCaseEvidence
                  key={`ref:${ref.run.manifest.runId}:${selected.key}`}
                  title="Reference"
                  run={ref}
                  result={selected.reference}
                  caseId={selected.caseId}
                />
                <ComparisonCaseEvidence
                  key={`cand:${cand.run.manifest.runId}:${selected.key}`}
                  title="Candidate"
                  run={cand}
                  result={selected.candidate}
                  caseId={selected.caseId}
                />
              </div>
            </section>
          ) : (
            <p className="ci-empty">
              Select a paired case to inspect both recorded histories.
            </p>
          )}
          <ComparisonMeasurements
            pairs={scope}
            select={select}
            referenceIdentity={`${ref.run.manifest.runId}${ref.run.manifest.settings?.fixture ? ` · ${display(ref.run.manifest.settings.fixture)}` : ''}`}
            candidateIdentity={`${cand.run.manifest.runId}${cand.run.manifest.settings?.fixture ? ` · ${display(cand.run.manifest.settings.fixture)}` : ''}`}
          />
        </>
      ) : (
        <section className="bc-panel">
          <p className="ci-empty">
            Load both baseline runs to compare the recorded cases. A single run
            may be exported from its slot.
          </p>
        </section>
      )}
    </div>
  )
}
