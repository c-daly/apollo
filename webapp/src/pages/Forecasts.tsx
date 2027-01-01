import { useMemo, useState, type FormEvent } from 'react'
import {
  ResponseError,
  type ForecastReport,
  type ForecastReview,
} from '@logos/sophia-sdk'
import { createCognitiveInspectionClient } from '../lib/cognitive-inspection'
import './CognitiveInvestigation.css'
import './Forecasts.css'

type Query = { life: string; first: string; last: string }
type Snapshot = { query: Query; report: ForecastReport }
const initial = { life: '', first: '', last: '' }
const statuses = {
  correct: 'Correct',
  wrong: 'Wrong',
  abstained: 'Abstained',
  unresolved: 'Unresolved',
  oracle: 'Oracle',
  without_shadow: 'No forecast',
  history_mismatch: 'History mismatch',
}
const kinds = { action: 'Action', adoption: 'Prerequisite' }
const sources = {
  recorded: 'Recorded',
  replayed: 'Replayed',
  none: 'Unavailable',
}
const filters = {
  kind: '',
  status: '',
  source: '',
  critic: '',
  from: '',
  through: '',
}
const perPage = 25
const direction = (value?: boolean) =>
  value == null ? '—' : value ? 'Yes' : 'No'
const dateFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
})
function localDay(date: Date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-')
}

function reportError(error: unknown) {
  if (error instanceof ResponseError) {
    switch (error.response.status) {
      case 401:
      case 403:
        return 'Sophia denied access. Check the configured API key.'
      case 404:
        return 'Memory life or forecast endpoint not found. Check the life ID and Sophia version.'
      case 422:
        return 'Choose an ordered range containing at most 5,000 reviews.'
    }
  }
  return 'Could not read the report. Check the Sophia connection and try again.'
}

const baselines = [
  ['criticPositive', 'Critic'],
  ['actorPositive', 'Actor sign'],
  ['sameSignalPositive', 'Same signal'],
  ['contextPositive', 'Whole context'],
] as const

function Comparisons({ rows }: { rows: ForecastReview[] }) {
  return (
    <section className="fc-card fc-comparisons">
      <h2>Paired comparisons</h2>
      <p>
        Each row counts only resolved cases where both sides made a prediction.
      </p>
      <div className="fc-scroll">
        <table aria-label="Paired comparisons">
          <thead>
            <tr>
              <th>Baseline</th>
              <th>Paired</th>
              <th>Forecast only right</th>
              <th>Baseline only right</th>
              <th>Both right</th>
              <th>Both wrong</th>
            </tr>
          </thead>
          <tbody>
            {baselines.map(([key, label]) => {
              const pairs = rows.filter(
                r => r[key] != null && r.prediction != null && r.actual != null
              )
              const count = (ours: boolean, other: boolean) =>
                pairs.filter(
                  r =>
                    (r.prediction === r.actual) === ours &&
                    (r[key] === r.actual) === other
                ).length
              return (
                <tr key={key}>
                  <th scope="row">{label}</th>
                  <td>{pairs.length}</td>
                  <td>{count(true, false)}</td>
                  <td>{count(false, true)}</td>
                  <td>{count(true, true)}</td>
                  <td>{count(false, false)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function Select({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: Record<string, string>
  value: string
  onChange: (value: string) => void
}) {
  return (
    <label>
      {label}
      <select value={value} onChange={e => onChange(e.target.value)}>
        <option value="">All</option>
        {Object.entries(options).map(([key, name]) => (
          <option value={key} key={key}>
            {name}
          </option>
        ))}
      </select>
    </label>
  )
}

function Reviews({ rows }: { rows: ForecastReview[] }) {
  const [page, setPage] = useState(0)
  const start = page * perPage
  const pageRows = rows.slice(start, start + perPage)
  return (
    <section className="fc-card">
      <div className="fc-heading">
        <h2>Reviewed decisions</h2>
        <div className="fc-pages">
          <span>
            {start + 1}–{start + pageRows.length} of {rows.length}
          </span>
          <button disabled={!page} onClick={() => setPage(page - 1)}>
            Previous
          </button>
          <button
            disabled={start + perPage >= rows.length}
            onClick={() => setPage(page + 1)}
          >
            Next
          </button>
        </div>
      </div>
      <div className="fc-scroll">
        <table aria-label="Reviewed decisions">
          <thead>
            <tr>
              <th>Sequence</th>
              <th>Reviewed · local time</th>
              <th>Choice</th>
              <th>Critic</th>
              <th>Forecast</th>
              <th>P(success)</th>
              <th>Support</th>
              <th>Actual</th>
              <th>Result</th>
              <th>Source</th>
            </tr>
          </thead>
          <tbody>
            {pageRows.map(row => (
              <tr key={row.sequence}>
                <th scope="row">#{row.sequence}</th>
                <td>{dateFormat.format(row.occurredAt)}</td>
                <td>{kinds[row.kind]}</td>
                <td>{direction(row.criticPositive)}</td>
                <td>{direction(row.prediction)}</td>
                <td>
                  {row.probability == null
                    ? '—'
                    : (row.probability * 100).toFixed(1) + '%'}
                </td>
                <td>{row.support ?? '—'}</td>
                <td>{direction(row.actual)}</td>
                <td>
                  <span className={'fc-badge fc-' + row.status}>
                    {statuses[row.status]}
                  </span>
                </td>
                <td>{sources[row.source]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        Support counts earlier resolved outcomes with the same critic reply in
        the same context. A dash means no value was available.
      </p>
    </section>
  )
}

function Summary({ rows }: { rows: ForecastReview[] }) {
  const right = rows.filter(r => r.status === 'correct').length
  const wrong = rows.filter(r => r.status === 'wrong').length
  const scored = right + wrong
  const abstained = rows.filter(r => r.status === 'abstained').length
  const other = rows.length - scored - abstained
  return (
    <section className="fc-card fc-summary" aria-label="Forecast summary">
      <div>
        <span>Accuracy</span>
        <strong>
          {scored ? ((100 * right) / scored).toFixed(1) + '%' : '—'}
        </strong>
        <p>
          {scored} scored · {rows.length} reviewed
        </p>
      </div>
      <div className="fc-distribution">
        <div className="fc-bar" aria-hidden="true">
          {[right, wrong, abstained, other].map((n, i) => (
            <span key={i} style={{ flex: n }} />
          ))}
        </div>
        <div className="fc-legend">
          {['Correct', 'Wrong', 'Abstained', 'Other unscored'].map(
            (label, i) => (
              <span key={label}>
                {label} <b>{[right, wrong, abstained, other][i]}</b>
              </span>
            )
          )}
        </div>
      </div>
    </section>
  )
}

export default function Forecasts() {
  const client = useMemo(createCognitiveInspectionClient, [])
  const [query, setQuery] = useState(initial)
  const [filter, setFilter] = useState(filters)
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const [lives, setLives] = useState<string[]>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const report = snapshot?.report
  const first = query.first === '' ? 1 : Number(query.first)
  const last = query.last === '' ? Infinity : Number(query.last)
  const invalid =
    first > last ||
    first < 1 ||
    !Number.isSafeInteger(first) ||
    (last !== Infinity && !Number.isSafeInteger(last))
  const badDates = !!(
    filter.from &&
    filter.through &&
    filter.from > filter.through
  )
  const inside =
    snapshot &&
    query.life.trim() === snapshot.query.life.trim() &&
    first >= (Number(snapshot.query.first) || 1) &&
    last <= (Number(snapshot.query.last) || Infinity)
  const rows = useMemo(
    () =>
      report?.reviews
        .filter(
          r =>
            r.sequence >= first &&
            r.sequence <= last &&
            (!filter.kind || r.kind === filter.kind) &&
            (!filter.source || r.source === filter.source) &&
            (!filter.status || r.status === filter.status) &&
            (!filter.critic || direction(r.criticPositive) === filter.critic) &&
            (!filter.from || localDay(r.occurredAt) >= filter.from) &&
            (!filter.through || localDay(r.occurredAt) <= filter.through)
        )
        .reverse() ?? [],
    [report, filter, first, last]
  )

  async function run(event: FormEvent) {
    event.preventDefault()
    if (invalid || busy) return
    setBusy(true)
    setSnapshot(undefined)
    setError('')
    try {
      const result = await client.forecasts({
        lifeId: query.life.trim() || undefined,
        startSequence: first,
        endSequence: query.last ? last : undefined,
      })
      setSnapshot({ query, report: result })
      setFilter(filters)
    } catch (err) {
      setError(reportError(err))
    } finally {
      setBusy(false)
    }
  }

  async function suggestLives() {
    if (lives) return
    setLives([])
    try {
      const page = await client.scopes('life', {})
      setLives((page.scopes ?? []).map(s => s.id))
    } catch {
      /* A life ID can always be supplied directly. */
    }
  }

  return (
    <div className="ci-page fc-page">
      <div className="fc-layout">
        <header className="ci-header">
          <div>
            <h1>Forecasts</h1>
            <p>
              Compare predicted goal attainment with observed outcomes. Replay
              runs only on request.
            </p>
          </div>
        </header>
        <form className="fc-card" onSubmit={run}>
          <fieldset disabled={busy} className="fc-run">
            <label>
              Memory life
              <input
                list="fc-lives"
                placeholder="Sophia default"
                value={query.life}
                onFocus={suggestLives}
                onChange={e => setQuery({ ...query, life: e.target.value })}
              />
            </label>
            <datalist id="fc-lives">
              {lives?.map(id => (
                <option key={id} value={id} />
              ))}
            </datalist>
            {(['first', 'last'] as const).map(key => (
              <label key={key}>
                {key === 'first' ? 'First sequence' : 'Last sequence'}
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={query[key]}
                  placeholder={key === 'first' ? '1' : 'Latest'}
                  onChange={e => setQuery({ ...query, [key]: e.target.value })}
                />
              </label>
            ))}
            <button
              className="fc-primary"
              disabled={busy || invalid}
              type="submit"
            >
              {busy ? 'Running…' : 'Run report'}
            </button>
          </fieldset>
          <p>
            Both endpoints are included. Narrow a loaded range instantly. Run
            again to expand it or fetch new reviews.
          </p>
          {invalid && (
            <p role="alert">
              Enter positive sequence numbers in ascending order.
            </p>
          )}
        </form>
        {busy && (
          <p role="status">
            Replaying feedback through each decision’s original cutoff…
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        {!snapshot && !error && !busy && (
          <section className="fc-card fc-empty">
            <h2>Select a memory life and range</h2>
            <p>
              Leave the fields blank to use the configured life and full
              history. Each run can display up to 5,000 reviews.
            </p>
            <p>
              Only actions and prerequisites with execution feedback appear
              here. Conversations and maintenance do not produce reviews.
            </p>
          </section>
        )}
        {snapshot && report && (
          <div className="fc-heading">
            <p role="status">
              <b>{report.lifeId}</b> · journal through #{report.highWatermark} ·{' '}
              {report.reviews.length} reviews loaded · {report.pendingRows}{' '}
              pending
            </p>
            <button
              onClick={() => {
                setQuery(snapshot.query)
                setFilter(filters)
              }}
            >
              Reset selection
            </button>
          </div>
        )}
        {snapshot && report && !invalid && (
          <>
            {!inside ? (
              <p role="status">
                Run the report for this new life or wider range.
              </p>
            ) : !report.reviews.length ? (
              <section className="fc-card fc-empty">
                <h2>No reviewed decisions in this range</h2>
                <p>
                  Only actions and pursued prerequisites with execution feedback
                  appear here. Conversation and maintenance records do not
                  qualify.
                </p>
              </section>
            ) : (
              <>
                <div className="fc-filters">
                  <Select
                    label="Choice"
                    options={kinds}
                    value={filter.kind}
                    onChange={kind => setFilter({ ...filter, kind })}
                  />
                  <Select
                    label="Result"
                    options={statuses}
                    value={filter.status}
                    onChange={status => setFilter({ ...filter, status })}
                  />
                  <Select
                    label="Source"
                    options={sources}
                    value={filter.source}
                    onChange={source => setFilter({ ...filter, source })}
                  />
                  <Select
                    label="Critic"
                    options={{ Yes: 'Positive', No: 'Negative' }}
                    value={filter.critic}
                    onChange={critic => setFilter({ ...filter, critic })}
                  />
                  <label>
                    From date
                    <input
                      type="date"
                      value={filter.from}
                      onChange={e =>
                        setFilter({ ...filter, from: e.target.value })
                      }
                    />
                  </label>
                  <label>
                    Through date
                    <input
                      type="date"
                      value={filter.through}
                      onChange={e =>
                        setFilter({ ...filter, through: e.target.value })
                      }
                    />
                  </label>
                </div>
                {badDates ? (
                  <p role="alert">
                    The start date must precede or match the end date.
                  </p>
                ) : !rows.length ? (
                  <p role="status">No reviews match this selection.</p>
                ) : (
                  <>
                    <Summary rows={rows} />
                    <Comparisons rows={rows} />
                    <Reviews
                      rows={rows}
                      key={JSON.stringify([filter, first, last])}
                    />
                  </>
                )}
              </>
            )}
          </>
        )}
      </div>
    </div>
  )
}
