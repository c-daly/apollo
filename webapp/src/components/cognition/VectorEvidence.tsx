import { useMemo, useRef, useState, type FormEvent } from 'react'
import {
  ResponseError,
  type InspectionRecord,
  type InspectionVector,
  type InspectionVectorReadback,
} from '@logos/sophia-sdk'
import type { CognitiveInspectionClient } from '../../lib/cognitive-inspection'
import { vectorStatistics } from './vector-statistics'
import './VectorEvidence.css'

type VectorKind = InspectionVector['kind']
type CoordinateView = 'magnitude' | 'real' | 'imaginary' | 'phase'
type Selection = { kind: VectorKind; index: number }

const names: Record<VectorKind, string> = {
  outer_whole: 'Outer whole',
  material_whole: 'Material whole',
  material_member: 'Material member',
  cue_member: 'Cue member',
  time: 'Time vector',
}

const coordinateViews: { id: CoordinateView; title: string }[] = [
  { id: 'magnitude', title: 'Magnitude' },
  { id: 'real', title: 'Real' },
  { id: 'imaginary', title: 'Imaginary' },
  { id: 'phase', title: 'Phase' },
]

const colors = {
  zero: [33, 40, 49],
  magnitude: [107, 232, 199],
  negative: [118, 142, 231],
  positive: [246, 165, 107],
}

function mix(target: number[], amount: number) {
  return `rgb(${colors.zero
    .map((value, i) => Math.round(value + (target[i] - value) * amount))
    .join(' ')})`
}

function concise(value: number) {
  return Number.isInteger(value) ? value.toLocaleString() : value.toPrecision(6)
}

function coordinateText(value: number) {
  return Object.is(value, -0) ? '-0' : String(value)
}

function selectionText({ kind, index }: Selection) {
  return kind === 'material_member' || kind === 'cue_member'
    ? `${names[kind]} [${index}]`
    : names[kind]
}

function matchesReadback(
  data: InspectionVectorReadback,
  record: InspectionRecord,
  selection: Selection
) {
  return (
    data.recordId === record.recordId &&
    (record.correlation.lifeId == null ||
      data.correlation.lifeId === record.correlation.lifeId) &&
    (data.vector == null ||
      (data.vector.kind === selection.kind &&
        data.vector.index === selection.index))
  )
}

function VectorCoordinates({ vector }: { vector: InspectionVector }) {
  const [view, setView] = useState<CoordinateView>('magnitude')
  const [coordinate, setCoordinate] = useState(0)
  const stats = useMemo(() => vectorStatistics(vector), [vector])
  const hasImaginary = vector.imaginary != null
  const columns = Math.min(64, Math.ceil(Math.sqrt(vector.width * 2)))
  const rows = Math.ceil(vector.width / columns)

  const values = useMemo(() => {
    if (view === 'magnitude') return stats.magnitudes
    if (view === 'real') return vector.real
    if (view === 'imaginary') return vector.imaginary ?? []
    return vector.real.map((real, index) =>
      Math.atan2(vector.imaginary?.[index] ?? 0, real)
    )
  }, [view, stats, vector])
  const scale = Math.max(...values.map(Math.abs), 0)

  function fill(value: number, index: number) {
    if (view === 'phase') {
      return stats.magnitudes[index] === 0
        ? mix(colors.zero, 0)
        : `hsl(${((value + Math.PI) / (2 * Math.PI)) * 360} 75% 57%)`
    }
    if (view === 'magnitude')
      return mix(colors.magnitude, scale === 0 ? 0 : value / scale)
    return mix(
      value < 0 ? colors.negative : colors.positive,
      scale === 0 ? 0 : Math.abs(value) / scale
    )
  }

  const selectedReal = vector.real[coordinate]
  const selectedImaginary = vector.imaginary?.[coordinate]
  const selectedMagnitude = stats.magnitudes[coordinate]
  const selectedPhase =
    selectedImaginary != null && selectedMagnitude !== 0
      ? Math.atan2(selectedImaginary, selectedReal)
      : undefined

  return (
    <div className="ci-vector-coordinates">
      <dl className="ci-vector-metrics">
        <div>
          <dt>Width · dtype</dt>
          <dd>
            {vector.width} · {vector.dtype}
          </dd>
        </div>
        <div>
          <dt>Nonzero coordinates</dt>
          <dd>
            {stats.nonzero} / {vector.width}
          </dd>
        </div>
        <div>
          <dt>Magnitude min</dt>
          <dd>{concise(stats.minimum)}</dd>
        </div>
        <div>
          <dt>Magnitude max</dt>
          <dd>{concise(stats.maximum)}</dd>
        </div>
        <div>
          <dt>L2 norm</dt>
          <dd>{concise(stats.norm)}</dd>
        </div>
      </dl>
      <p className="ci-vector-digest">
        <span>Vector digest</span>
        <code>{vector.digest}</code>
      </p>
      <div
        className="ci-vector-view-options"
        role="group"
        aria-label="Coordinate representation"
      >
        {coordinateViews.map(({ id, title }) => (
          <button
            key={id}
            type="button"
            aria-pressed={view === id}
            disabled={!hasImaginary && (id === 'imaginary' || id === 'phase')}
            onClick={() => setView(id)}
          >
            {title}
          </button>
        ))}
      </div>
      <div className="ci-vector-map">
        <svg
          className="ci-vector-heatmap"
          viewBox={`0 0 ${columns} ${rows}`}
          role="img"
          aria-label={`${coordinateViews.find(item => item.id === view)?.title} heatmap of ${vector.width} retained coordinates`}
          shapeRendering="crispEdges"
        >
          {values.map((value, index) => (
            <rect
              key={index}
              x={index % columns}
              y={Math.floor(index / columns)}
              width={1}
              height={1}
              fill={fill(value, index)}
              data-coordinate={index}
              onClick={() => setCoordinate(index)}
            />
          ))}
          <rect
            x={(coordinate % columns) + 0.07}
            y={Math.floor(coordinate / columns) + 0.07}
            width={0.86}
            height={0.86}
            fill="none"
            stroke="#fff"
            strokeWidth={0.14}
            pointerEvents="none"
            aria-hidden="true"
          />
        </svg>
        <div
          className={`ci-vector-scale ci-vector-scale-${view}`}
          aria-hidden="true"
        />
        <div className="ci-vector-scale-ticks">
          <span>
            {view === 'phase'
              ? '−π'
              : view === 'magnitude'
                ? '0'
                : concise(-scale)}
          </span>
          {view !== 'magnitude' && <span>0</span>}
          <span>{view === 'phase' ? 'π' : concise(scale)}</span>
        </div>
        <p className="ci-muted">
          {columns} columns · {rows} rows · row-major coordinate order.
          {view === 'phase'
            ? ' Phase in radians; zero magnitude has no phase.'
            : ' Color scale uses this vector’s maximum absolute displayed value.'}
        </p>
      </div>
      <label className="ci-vector-coordinate-input">
        Coordinate index
        <input
          type="number"
          min={0}
          max={vector.width - 1}
          step={1}
          value={coordinate}
          onChange={event => {
            const next = event.currentTarget.valueAsNumber
            if (Number.isInteger(next) && next >= 0 && next < vector.width)
              setCoordinate(next)
          }}
        />
      </label>
      <dl
        className="ci-vector-metrics ci-vector-coordinate-values"
        aria-live="polite"
      >
        <div>
          <dt>Real</dt>
          <dd>{coordinateText(selectedReal)}</dd>
        </div>
        <div>
          <dt>Imaginary</dt>
          <dd>
            {selectedImaginary == null
              ? 'Not stored'
              : coordinateText(selectedImaginary)}
          </dd>
        </div>
        <div>
          <dt>Magnitude</dt>
          <dd>{coordinateText(selectedMagnitude)}</dd>
        </div>
        <div>
          <dt>Phase (rad)</dt>
          <dd>
            {selectedPhase == null
              ? 'Unavailable'
              : coordinateText(selectedPhase)}
          </dd>
        </div>
      </dl>
    </div>
  )
}

function Composition({
  readback,
  selection,
  loading,
  onSelect,
}: {
  readback: InspectionVectorReadback
  selection: Selection | null
  loading: boolean
  onSelect: (selection: Selection) => void
}) {
  function node(
    kind: VectorKind,
    detail?: string,
    digest?: string | null,
    disabled = false
  ) {
    return (
      <button
        type="button"
        disabled={disabled || loading}
        aria-pressed={selection?.kind === kind}
        onClick={() => onSelect({ kind, index: 0 })}
      >
        <span>{names[kind]}</span>
        {detail && <small>{detail}</small>}
        {digest && (
          <code title={digest}>
            {digest.slice(0, 10)}…{digest.slice(-6)}
          </code>
        )}
      </button>
    )
  }
  function groupLabel(value: number | null | undefined) {
    return value == null
      ? 'Member count unavailable'
      : `${value.toLocaleString()} retained`
  }
  return (
    <div className="ci-vector-composition">
      <h5>Retained composition</h5>
      <ul aria-label="Vector composition">
        <li>
          {node('outer_whole', undefined, readback.outerWholeDigest)}
          <ul>
            <li>
              {node('material_whole', undefined, readback.materialWholeDigest)}
              <ul>
                <li>
                  {node(
                    'material_member',
                    groupLabel(readback.materialMemberCount),
                    undefined,
                    !readback.materialMemberCount
                  )}
                </li>
              </ul>
            </li>
            <li>
              {node(
                'cue_member',
                groupLabel(readback.cueMemberCount),
                undefined,
                !readback.cueMemberCount
              )}
            </li>
          </ul>
        </li>
      </ul>
      <div className="ci-vector-time">{node('time', 'Occurrence time')}</div>
      <p className="ci-muted">
        Tree branches show retained composition. Member coordinates are read
        individually.
      </p>
    </div>
  )
}

function MemberSelection({
  kind,
  index,
  count,
  loading,
  onSelect,
}: {
  kind: 'material_member' | 'cue_member'
  index: number
  count: number
  loading: boolean
  onSelect: (selection: Selection) => void
}) {
  const [draft, setDraft] = useState(String(index))
  const next = draft === '' ? NaN : Number(draft)
  const valid = Number.isInteger(next) && next >= 0 && next < count
  function submit(event: FormEvent) {
    event.preventDefault()
    if (valid) onSelect({ kind, index: next })
  }
  return (
    <form className="ci-vector-member-control" onSubmit={submit}>
      <label>
        {names[kind]} index (0–{count - 1})
        <input
          type="number"
          min={0}
          max={count - 1}
          step={1}
          value={draft}
          onChange={event => setDraft(event.target.value)}
          disabled={loading}
        />
      </label>
      <button type="submit" disabled={loading || !valid}>
        Read member
      </button>
    </form>
  )
}

function errorMessage(error: unknown) {
  if (
    error instanceof ResponseError &&
    [404, 405, 501].includes(error.response.status)
  )
    return `Vector endpoint or occurrence unavailable (HTTP ${error.response.status}). An older peer may lack vector inspection.`
  return error instanceof Error ? error.message : 'The vector request failed.'
}

function LiveVectors({
  client,
  record,
}: {
  client: CognitiveInspectionClient
  record: InspectionRecord
}) {
  const inFlight = useRef(false)
  const [selection, setSelection] = useState<Selection | null>(null)
  const [readback, setReadback] = useState<InspectionVectorReadback | null>(
    null
  )
  const [composition, setComposition] =
    useState<InspectionVectorReadback | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function read(next: Selection) {
    if (inFlight.current) return
    inFlight.current = true
    setLoading(true)
    setError(null)
    setSelection(next)
    setReadback(null)
    try {
      const data = await client.vector(record, next.kind, next.index)
      if (!matchesReadback(data, record, next))
        throw new Error(
          'Vector response does not identify the requested occurrence and selection.'
        )
      if (
        data.source === 'verified_retained' &&
        data.availability === 'available'
      ) {
        if (!data.vector)
          throw new Error('The owner supplied no verified coordinates.')
        vectorStatistics(data.vector)
        setComposition(data)
      }
      setReadback(data)
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setLoading(false)
      inFlight.current = false
    }
  }

  const vector =
    readback?.source === 'verified_retained' &&
    readback.availability === 'available'
      ? readback.vector
      : null
  const memberCount =
    selection?.kind === 'material_member'
      ? composition?.materialMemberCount
      : selection?.kind === 'cue_member'
        ? composition?.cueMemberCount
        : null

  return (
    <>
      {!composition && (
        <button
          type="button"
          disabled={loading}
          onClick={() => void read({ kind: 'outer_whole', index: 0 })}
        >
          Read outer whole vector
        </button>
      )}
      {composition && (
        <Composition
          readback={composition}
          loading={loading}
          selection={selection}
          onSelect={next => void read(next)}
        />
      )}
      {selection &&
        (selection.kind === 'material_member' ||
          selection.kind === 'cue_member') &&
        memberCount != null &&
        memberCount > 0 && (
          <MemberSelection
            key={`${selection.kind}:${selection.index}`}
            kind={selection.kind}
            count={memberCount}
            index={selection.index}
            loading={loading}
            onSelect={next => void read(next)}
          />
        )}
      {loading && (
        <p className="ci-muted" role="status">
          Reading {selection && selectionText(selection)}…
        </p>
      )}
      {error && (
        <p className="ci-warning" role="alert">
          {error}
        </p>
      )}
      {readback && !vector && (
        <p className="ci-warning" role="status">
          Vector readback {readback.availability}.
          {readback.reason && ` ${readback.reason}`}
        </p>
      )}
      {vector && (
        <>
          <div className="ci-vector-readback-title">
            <strong>{selectionText(vector)}</strong>
            <span>Verified retained</span>
          </div>
          {readback?.codecVersion && (
            <p className="ci-muted">Codec {readback.codecVersion}</p>
          )}
          <VectorCoordinates
            key={`${vector.kind}:${vector.index}:${vector.digest}`}
            vector={vector}
          />
        </>
      )}
    </>
  )
}

/** Inspect one independently verified stored vector on explicit request. */
export function VectorEvidence({
  client,
  record,
  live,
}: {
  client: CognitiveInspectionClient
  record: InspectionRecord
  live: boolean
}) {
  return (
    <section
      className="ci-detail-section ci-vector-evidence"
      aria-label="Retained vector representation"
    >
      <h4>Retained vector representation</h4>
      {live ? (
        <LiveVectors
          key={JSON.stringify([record.correlation.lifeId, record.recordId])}
          client={client}
          record={record}
        />
      ) : (
        <p className="ci-muted">
          No recorded vector coordinates are attached to this event.
        </p>
      )}
    </section>
  )
}
