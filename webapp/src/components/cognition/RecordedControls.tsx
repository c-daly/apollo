import type {
  ObservedRecord,
  RecordedInvestigation,
} from '../../lib/cognitive-inspection'
import { resolveRecordReference } from '../../lib/investigation-navigation'

export function RecordedControls({
  value,
  caseId,
  setCaseId,
  select,
}: {
  value: RecordedInvestigation
  caseId: string
  setCaseId: (id: string) => void
  select: (item: ObservedRecord) => void
}) {
  const manifest = value.run?.manifest
  const cases = [
    ...new Set([
      ...(value.run?.cases.map(result => result.caseId) ?? []),
      ...value.records.flatMap(item =>
        item.record.correlation.caseId ? [item.record.correlation.caseId] : []
      ),
    ]),
  ]
  const results =
    value.run?.cases.filter(result => result.caseId === caseId) ?? []
  return (
    <div className="ci-recorded-summary">
      <div className="ci-recorded-head">
        <div>
          <strong>{manifest?.profile ?? 'Recorded inspection'}</strong>
          <p className="ci-muted">
            Run {manifest?.runId ?? 'manifest unavailable'}
          </p>
        </div>
        <label>
          Case
          <select
            aria-label="Case"
            value={caseId}
            onChange={e => setCaseId(e.target.value)}
          >
            <option value="">All loaded cases</option>
            {caseId && !cases.includes(caseId) && (
              <option value={caseId}>{caseId} (not loaded)</option>
            )}
            {cases.map(id => (
              <option key={id}>{id}</option>
            ))}
          </select>
        </label>
      </div>
      {manifest && (
        <details>
          <summary>Run provenance</summary>
          <dl className="ci-fields">
            {Object.entries(manifest.revisions ?? {}).map(([name, rev]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>
                  <code>{rev}</code>
                </dd>
              </div>
            ))}
            <div>
              <dt>Corpus</dt>
              <dd>{manifest.corpusVersion}</dd>
            </div>
            <div>
              <dt>Protocol</dt>
              <dd>{manifest.protocolVersion}</dd>
            </div>
          </dl>
          {manifest.settings && (
            <details>
              <summary>Recorded run settings</summary>
              <pre className="ci-material">
                {JSON.stringify(manifest.settings, null, 2)}
              </pre>
            </details>
          )}
          {!!manifest.artifacts?.length && (
            <details>
              <summary>
                Recorded artifact references ({manifest.artifacts.length})
              </summary>
              <pre className="ci-material">
                {JSON.stringify(manifest.artifacts, null, 2)}
              </pre>
            </details>
          )}
        </details>
      )}
      {results.length > 0 && (
        <details open>
          <summary>Case results ({results.length})</summary>
          <div className="ci-case-results">
            {results.map((result, index) => (
              <details key={`${result.capabilityId}-${index}`}>
                <summary>
                  {result.capabilityId} · {result.intervention}{' '}
                  <span className="ci-tag">{result.outcome}</span>
                </summary>
                {result.reason && <p>{result.reason}</p>}
                <h4>Expected result</h4>
                <pre className="ci-material">
                  {JSON.stringify(result.expected, null, 2) ?? 'Not recorded'}
                </pre>
                <h4>Observed result</h4>
                <pre className="ci-material">
                  {JSON.stringify(result.observed, null, 2) ?? 'Not recorded'}
                </pre>
                <h4>Recorded measurements</h4>
                <pre className="ci-material">
                  {result.measurements?.length
                    ? JSON.stringify(result.measurements, null, 2)
                    : 'No measurements recorded.'}
                </pre>
                <h4>Source evidence references</h4>
                {result.evidence?.length ? (
                  <ul className="ci-reference-list">
                    {result.evidence.map((ref, refIndex) => {
                      if (!ref || typeof ref.id !== 'string')
                        return <li key={refIndex}>Invalid reference</li>
                      const item = [
                        'occurrence',
                        'event',
                        'receipt',
                        'inspection_record',
                        'graph_step',
                        'experience',
                      ].includes(ref.kind)
                        ? resolveRecordReference(
                            value.records,
                            ref.id,
                            ref.lifeId ?? undefined
                          )
                        : undefined
                      const target =
                        item?.status === 'found' ? item.item : undefined
                      return (
                        <li key={refIndex}>
                          <span className="ci-tag">{String(ref.kind)}</span>
                          {target ? (
                            <button
                              type="button"
                              className="ci-inline-link"
                              onClick={() => select(target)}
                            >
                              {ref.id}
                            </button>
                          ) : (
                            <code>{ref.id}</code>
                          )}
                          {typeof ref.relation === 'string' && (
                            <small>{ref.relation}</small>
                          )}
                          {typeof ref.digest === 'string' && (
                            <code className="ci-digest">{ref.digest}</code>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                ) : (
                  <p className="ci-muted">No evidence references recorded.</p>
                )}
              </details>
            ))}
          </div>
        </details>
      )}
      <div className="ci-owner-grid">
        {[
          ...new Set([
            'sophia',
            'hermes',
            ...value.records.map(item => item.owner),
          ]),
        ].map(owner => {
          const count = value.records.filter(
            item => item.owner === owner
          ).length
          return (
            <div key={owner} className="ci-owner-status">
              <strong>{owner}</strong>
              <span>
                {count ? `${count} recorded events` : 'No owner records loaded'}
              </span>
            </div>
          )
        })}
      </div>
      {value.pageStatuses.map((status, index) => (
        <p key={index} className="ci-muted">
          {status}
        </p>
      ))}
      <p className="ci-muted">Loaded files: {value.sourceNames.join(', ')}</p>
      {value.warnings.map((warning, index) => (
        <p key={index} className="ci-warning">
          {warning}
        </p>
      ))}
    </div>
  )
}
