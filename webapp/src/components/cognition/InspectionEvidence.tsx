import type {
  BindingReference,
  EvidenceReference,
  InspectionReadback,
  InspectionRecord,
} from '@logos/sophia-sdk'
import { Link } from 'react-router-dom'
import { useState, type ReactNode } from 'react'

type FieldValue = ReactNode | null | undefined

function dateLabel(date?: Date | null) {
  return date && Number.isFinite(date.getTime())
    ? date.toISOString()
    : undefined
}

function displayed(value: FieldValue): ReactNode {
  if (value === undefined || value === null || value === '')
    return <span className="ci-muted">Not recorded</span>
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  return value
}

function Fields({ values }: { values: [string, FieldValue][] }) {
  return (
    <dl className="ci-fields">
      {values.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{displayed(value)}</dd>
        </div>
      ))}
    </dl>
  )
}

function GraphLink({ id, label }: { id: string; label?: string }) {
  const query = new URLSearchParams({ node: id, inspection: '1' })
  return (
    <Link
      title="Open current graph neighborhood in a new tab"
      className="ci-reference-link"
      to={`/explorer?${query.toString()}`}
      target="_blank"
      rel="noopener noreferrer"
    >
      {label || id}
    </Link>
  )
}

type ReferenceHandler = (
  eventId: string,
  lifeId?: string,
  owner?: 'sophia' | 'hermes'
) => boolean

function EventLink({
  id,
  lifeId,
  owner,
  onEvent,
}: {
  id: string
  lifeId?: string
  owner?: 'sophia' | 'hermes'
  onEvent?: ReferenceHandler
}) {
  const [notice, setNotice] = useState<string | null>(null)
  return (
    <>
      {onEvent ? (
        <button
          className="ci-inline-link"
          type="button"
          onClick={() => {
            if (!onEvent(id, lifeId, owner))
              setNotice(
                'Reference could not be resolved uniquely in the loaded evidence.'
              )
          }}
        >
          {id}
        </button>
      ) : (
        <code>{id}</code>
      )}
      {notice && <span className="ci-muted"> {notice}</span>}
    </>
  )
}

function References({
  references,
  onEvent,
}: {
  references?: EvidenceReference[]
  onEvent?: ReferenceHandler
}) {
  if (!references?.length)
    return <p className="ci-muted">No references recorded.</p>
  return (
    <ul className="ci-reference-list">
      {references.map((ref, index) => (
        <li key={`${ref.kind}:${ref.id}:${index}`}>
          <span className="ci-tag">{ref.kind}</span>
          {['graph_node', 'node', 'node_uuid', 'graph_edge'].includes(
            ref.kind
          ) ? (
            <GraphLink id={ref.id} label={ref.label ?? undefined} />
          ) : [
              'experience',
              'occurrence',
              'retained_whole',
              'event',
              'receipt',
              'graph_step',
              'inspection_record',
            ].includes(ref.kind) ? (
            <EventLink
              id={ref.id}
              lifeId={ref.lifeId ?? undefined}
              owner={
                ref.relation === 'cached_cue' ||
                ref.relation === 'cached_query' ||
                ref.relation === 'cached_support'
                  ? 'sophia'
                  : undefined
              }
              onEvent={onEvent}
            />
          ) : (
            <code>{ref.label ? `${ref.label} (${ref.id})` : ref.id}</code>
          )}
          {ref.relation && <span className="ci-muted">{ref.relation}</span>}
          {ref.digest && <code className="ci-digest">{ref.digest}</code>}
        </li>
      ))}
    </ul>
  )
}

function Bindings({
  title,
  bindings,
  onEvent,
}: {
  title: string
  bindings?: BindingReference[]
  onEvent?: ReferenceHandler
}) {
  return (
    <section className="ci-detail-section">
      <h4>{title}</h4>
      {!bindings?.length ? (
        <p className="ci-muted">No bindings recorded.</p>
      ) : (
        <ul className="ci-bindings">
          {bindings.map(binding => (
            <li key={binding.bindingId}>
              <GraphLink
                id={binding.nodeUuid}
                label={binding.name ?? 'Unlabeled graph reference'}
              />
              <Fields
                values={[
                  ['Node ID', binding.nodeUuid],
                  ['Binding ID', binding.bindingId],
                  ['Node type', binding.nodeType],
                  ['Representation', binding.representation],
                  ['Meaning digest', binding.meaningDigest],
                  ['Vector digest', binding.vectorDigest],
                  [
                    'Established event',
                    binding.establishedEventId && (
                      <EventLink
                        id={binding.establishedEventId}
                        onEvent={onEvent}
                      />
                    ),
                  ],
                ]}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Material({ value }: { value: unknown }) {
  return (
    <pre className="ci-material">
      {typeof value === 'string'
        ? value
        : (JSON.stringify(value, null, 2) ?? 'Not recorded')}
    </pre>
  )
}

/** Typed details come from the owner, not a reconstruction of a cognitive decision. */
export function InspectionEvidence({
  record,
  onEvent,
}: {
  record: InspectionRecord
  onEvent?: ReferenceHandler
}) {
  const c = record.correlation
  const detail = record.detail
  return (
    <div className="ci-evidence">
      <div className="ci-panel-title">
        <span className="ci-tag">{record.producer}</span>
        <span
          className={`ci-status ci-status-${record.availability ?? 'uninstrumented'}`}
        >
          {record.availability ?? 'availability unrecorded'}
        </span>
      </div>
      <h3>
        {detail.kind === 'receipt' && detail.role
          ? detail.role.replace(/_/g, ' ')
          : detail.kind.replace(/_/g, ' ')}
      </h3>
      <p>
        <strong>Outcome:</strong> {record.outcome}
        {record.reason && <> · {record.reason}</>}
      </p>
      <Fields
        values={[
          ['Record ID', record.recordId],
          ['Reporting producer', record.producer],
          ['Event ID', c.eventId],
          ['Run', c.runId],
          ['Case', c.caseId],
          ['Life', c.lifeId],
          ['Conversation', c.conversationId],
          ['Request', c.requestId],
          ['Sequence', c.sequence],
          ['Attempt', c.attempt],
          ['Observed at', dateLabel(c.observedAt)],
          ['Occurred at', dateLabel(c.occurredAt)],
          ['Produced at', dateLabel(c.producedAt)],
          ['Trace ID', c.traceId],
          ['Span ID', c.spanId],
        ]}
      />
      {detail.kind === 'receipt' && (
        <section className="ci-detail-section">
          <h4>Admission receipt</h4>
          <Fields
            values={[
              ['Receipt status', detail.status],
              ['Experience kind', detail.experienceKind],
              ['Source', detail.source],
              ['Role', detail.role],
              ['Codec', detail.codecVersion],
              ['Whole digest', detail.wholeDigest],
              ['Material digest', detail.materialDigest],
              ['Material members digest', detail.materialMembersDigest],
              ['Cue members digest', detail.cueMembersDigest],
              ['Time digest', detail.timeDigest],
            ]}
          />
        </section>
      )}
      {detail.kind === 'graph' && (
        <section className="ci-detail-section">
          <h4>Recorded HCG operation</h4>
          <Fields
            values={[
              ['Operation', detail.operation],
              ['Candidates', detail.candidateCount],
              ['Distance', detail.distance],
              ['Measure', detail.distanceMeasure],
              ['Cutoff', detail.cutoff],
            ]}
          />
          <h5>Resolved mentions</h5>
          {detail.resolvedMentions?.length ? (
            <ul className="ci-reference-list">
              {detail.resolvedMentions.map((mention, index) => (
                <li key={`${mention.nodeUuid}:${index}`}>
                  {mention.index} ·{' '}
                  <GraphLink id={mention.nodeUuid} label={mention.name} />
                  <code>{mention.nodeUuid}</code>
                </li>
              ))}
            </ul>
          ) : (
            <p className="ci-muted">No resolved mentions recorded.</p>
          )}
          <h5>Stored nodes and reified edges</h5>
          <p className="ci-muted">
            Graph links open the current scoped HCG neighborhood. Historical
            graph contents are only established by the captured records.
          </p>
          <ul className="ci-reference-list">
            {detail.nodeIds?.map(id => (
              <li key={`n:${id}`}>
                <span className="ci-tag">Node</span>
                <GraphLink id={id} />
              </li>
            ))}
            {detail.edgeIds?.map(id => (
              <li key={`e:${id}`}>
                <span className="ci-tag">Edge</span>
                <GraphLink id={id} />
              </li>
            ))}
          </ul>
          {detail.selected && (
            <References references={[detail.selected]} onEvent={onEvent} />
          )}
        </section>
      )}
      {detail.kind === 'binding' && (
        <>
          <Fields
            values={[
              ['Binding status', detail.status],
              ['Bindings complete', detail.bindingsComplete],
            ]}
          />
          <Bindings
            title="Graph correspondence"
            bindings={
              detail.bindings ?? (detail.binding ? [detail.binding] : [])
            }
            onEvent={onEvent}
          />
        </>
      )}
      {detail.kind === 'association' && (
        <section className="ci-detail-section">
          <h4>Association decision</h4>
          <Fields
            values={[
              ['Status', detail.status],
              ['Reason', detail.reason],
              ['Qualification rule', detail.qualificationRule],
              ['Before sequence', detail.beforeSequence],
              ['Duration (ms)', detail.durationMs],
              ['Recall minimum', detail.recallMinimum],
              ['Candidate score availability', detail.scoreAvailability],
            ]}
          />
          <div className="ci-stage-counts">
            {(
              [
                ['Candidates', detail.candidateCount],
                ['Matched', detail.matchedCount],
                ['Earlier', detail.earlierCount],
                ['Same conversation', detail.sameConversationCount],
                ['Distinct request', detail.distinctRequestCount],
                ['Eligible', detail.eligibleCount],
                ['Supporting', detail.supportingCount],
                ['Distinct extras', detail.distinctExtraCount],
              ] as [string, number | null | undefined][]
            ).map(([label, count]) => (
              <div key={label}>
                <span>{label}</span>
                <strong>{count ?? '—'}</strong>
              </div>
            ))}
          </div>
          <p className="ci-muted">
            A dash indicates an unrecorded count. Each count retains its
            recorded stage meaning.
          </p>
          <Bindings
            title="Actual cues"
            bindings={detail.cues}
            onEvent={onEvent}
          />
          <Bindings
            title="Selected extra binding"
            bindings={detail.associated ? [detail.associated] : []}
            onEvent={onEvent}
          />
          <h5>
            Returned candidates {detail.candidatesTruncated && '(truncated)'}
          </h5>
          {detail.candidatesTruncated &&
            detail.candidatesOmittedCount != null && (
              <p className="ci-muted">
                {detail.candidatesOmittedCount} observed candidates omitted by
                the capture bound.
              </p>
            )}
          {detail.candidates == null ? (
            <p className="ci-muted">
              Individual candidate evidence was not recorded or is unavailable.
            </p>
          ) : detail.candidates.length === 0 ? (
            <p className="ci-muted">No returned candidates were recorded.</p>
          ) : (
            <ul className="ci-candidates">
              {detail.candidates.map((candidate, index) => (
                <li key={`${candidate.eventId}:${candidate.sequence}:${index}`}>
                  <div className="ci-candidate-heading">
                    <strong>{candidate.disposition.replace(/_/g, ' ')}</strong>
                    <span className="ci-tag">
                      Sequence {candidate.sequence}
                    </span>
                  </div>
                  <EventLink
                    id={candidate.eventId}
                    lifeId={c.lifeId ?? undefined}
                    owner={record.producer === 'sophia' ? 'sophia' : undefined}
                    onEvent={onEvent}
                  />
                  {candidate.reason && <p>{candidate.reason}</p>}
                  <Fields
                    values={[
                      ['Conversation', candidate.conversationId],
                      ['Request', candidate.requestId],
                      ['Source', candidate.source],
                      ['Role', candidate.role],
                      ['Score', candidate.score],
                      ['Whole digest', candidate.wholeDigest],
                      [
                        'Material member digest',
                        candidate.materialMembersDigest,
                      ],
                      ['Cue member digest', candidate.cueMembersDigest],
                    ]}
                  />
                  {candidate.proposalEventId && (
                    <p>
                      Proposal{' '}
                      <EventLink
                        id={candidate.proposalEventId}
                        lifeId={c.lifeId ?? undefined}
                        owner={
                          record.producer === 'sophia' ? 'sophia' : undefined
                        }
                        onEvent={onEvent}
                      />
                    </p>
                  )}
                  {candidate.extras?.length ? (
                    <Bindings
                      title="Observed extra bindings"
                      bindings={candidate.extras}
                      onEvent={onEvent}
                    />
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          {detail.scoreAvailability &&
            detail.scoreAvailability !== 'available' && (
              <p className="ci-muted">
                Individual recall scores were {detail.scoreAvailability}. No
                score has been inferred from candidate selection.
              </p>
            )}
          <h5>
            Eligible support evidence{' '}
            {detail.evidenceTruncated && '(truncated)'}
          </h5>
          {detail.evidence?.length ? (
            <ul className="ci-reference-list">
              {detail.evidence.map(e => (
                <li key={e.eventId}>
                  <EventLink
                    id={e.eventId}
                    lifeId={c.lifeId ?? undefined}
                    owner={record.producer === 'sophia' ? 'sophia' : undefined}
                    onEvent={onEvent}
                  />
                  <span className="ci-tag">Sequence {e.sequence}</span>
                  {e.proposalEventId && (
                    <EventLink
                      id={e.proposalEventId}
                      lifeId={c.lifeId ?? undefined}
                      owner={
                        record.producer === 'sophia' ? 'sophia' : undefined
                      }
                      onEvent={onEvent}
                    />
                  )}
                  <code className="ci-digest">{e.wholeDigest}</code>
                  {e.materialMembersDigest && (
                    <small>
                      Material members <code>{e.materialMembersDigest}</code>
                    </small>
                  )}
                  {e.cueMembersDigest && (
                    <small>
                      Cue members <code>{e.cueMembersDigest}</code>
                    </small>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="ci-muted">
              No eligible supporting occurrences recorded.
            </p>
          )}
          {detail.contribution && (
            <div className="ci-contribution">
              <h5>Actual decoded contribution</h5>
              <EventLink
                id={detail.contribution.eventId}
                lifeId={c.lifeId ?? undefined}
                owner={record.producer === 'sophia' ? 'sophia' : undefined}
                onEvent={onEvent}
              />
              <Fields
                values={[
                  [
                    'Annotation event',
                    <EventLink
                      id={detail.contribution.annotationEventId}
                      lifeId={c.lifeId ?? undefined}
                      owner={
                        record.producer === 'sophia' ? 'sophia' : undefined
                      }
                      onEvent={onEvent}
                    />,
                  ],
                  ['Sequence', detail.contribution.sequence],
                  ['Source', detail.contribution.source],
                  ['Role', detail.contribution.role],
                  ['Occurred at', dateLabel(detail.contribution.occurredAt)],
                  ['Whole digest', detail.contribution.wholeDigest],
                ]}
              />
              <Material
                value={detail.contribution.text ?? 'No decoded text recorded.'}
              />
              {detail.contribution.mentions?.map((mention, index) => (
                <span
                  key={`${mention.nodeUuid}:${index}`}
                  className="ci-mention"
                >
                  <GraphLink id={mention.nodeUuid} label={mention.name} />{' '}
                  <span className="ci-muted">{mention.type}</span>
                </span>
              ))}
            </div>
          )}
        </section>
      )}
      {detail.kind === 'context' && (
        <section className="ci-detail-section">
          <h4>Recorded context use</h4>
          <Fields
            values={[
              ['Disposition', detail.disposition],
              ['Generation', detail.generation],
              ['Status', detail.status],
              ['Provider request ID', detail.providerRequestId],
              ['Response ID', detail.responseId],
            ]}
          />
          <h5>Graph references</h5>
          <References references={detail.hcgReferences} onEvent={onEvent} />
          <h5>Associative references</h5>
          <References
            references={detail.associationReferences}
            onEvent={onEvent}
          />
          {detail.preparedInput != null ? (
            <details className="ci-raw">
              <summary>Actual prepared provider input</summary>
              <Material value={detail.preparedInput} />
            </details>
          ) : (
            <p className="ci-muted">Prepared provider input unavailable.</p>
          )}
          <p className="ci-muted">
            Context supplied to the provider is evidence of input; the actual
            reply establishes the observed outcome.
          </p>
        </section>
      )}
      {detail.kind === 'delivery' && (
        <Fields
          values={[
            ['Delivery status', detail.status],
            ['Queue event', detail.queueEventId],
            ['Provider request', detail.providerRequestId],
            ['Source', detail.source],
            ['Role', detail.role],
            ['Payload kind', detail.payloadKind],
            ['Context generation', detail.contextGeneration],
          ]}
        />
      )}
      {detail.kind === 'checkpoint' && (
        <Fields
          values={[
            ['Operation', detail.operation],
            ['Status', detail.status],
            ['Generation', detail.generation],
            ['Sequence', detail.sequence],
            ['Size (bytes)', detail.sizeBytes],
            ['Replayed count', detail.replayedCount],
            ['Recovered', detail.recovered],
            ['Duration (ms)', detail.durationMs],
          ]}
        />
      )}
      {detail.kind === 'maintenance' && (
        <>
          <Fields
            values={[
              ['Job type', detail.jobType],
              ['Status', detail.status],
              ['Job ID', detail.jobId],
              ['Duration (ms)', detail.durationMs],
            ]}
          />
          <ul className="ci-reference-list">
            {[...(detail.nodeIds ?? []), ...(detail.edgeIds ?? [])].map(id => (
              <li key={id}>
                <GraphLink id={id} />
              </li>
            ))}
          </ul>
        </>
      )}
      {detail.kind === 'body' && (
        <section className="ci-detail-section">
          <h4>Action and observed outcome</h4>
          <Fields
            values={[
              ['Operation', detail.operation],
              ['Status', detail.status],
              ['Measured effect', detail.measuredEffect],
              ['Effect unit', detail.effectUnit],
            ]}
          />
          <References
            references={[
              ...(detail.goal ? [detail.goal] : []),
              ...(detail.candidates ?? []),
              ...(detail.selected ? [detail.selected] : []),
              ...(detail.intent ? [detail.intent] : []),
              ...(detail.observation ? [detail.observation] : []),
            ]}
            onEvent={onEvent}
          />
        </section>
      )}
      <section className="ci-detail-section">
        <h4>Source links</h4>
        <References references={record.references} onEvent={onEvent} />
        <h5>Related events</h5>
        {c.relatedEventIds?.length ? (
          <ul className="ci-reference-list">
            {c.relatedEventIds.map(id => (
              <li key={id}>
                <EventLink id={id} onEvent={onEvent} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="ci-muted">No related event recorded.</p>
        )}
      </section>
    </div>
  )
}

export function ReadbackEvidence({
  readback,
}: {
  readback: InspectionReadback
}) {
  return (
    <section className="ci-detail-section ci-readback">
      <h4>Retained material</h4>
      <Fields
        values={[
          ['Source', readback.source],
          ['Availability', readback.availability],
          ['Reason', readback.reason],
          ['Record ID', readback.recordId],
          ['Event ID', readback.correlation.eventId],
          ['Sequence', readback.correlation.sequence],
          ['Whole digest', readback.receipt?.wholeDigest],
          ['Material digest', readback.receipt?.materialDigest],
          ['Material members digest', readback.receipt?.materialMembersDigest],
          ['Cue members digest', readback.receipt?.cueMembersDigest],
          ['Time digest', readback.receipt?.timeDigest],
        ]}
      />
      {readback.content != null ? (
        <Material value={readback.content} />
      ) : (
        <p className="ci-muted">No material available.</p>
      )}
    </section>
  )
}
