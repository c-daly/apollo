import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
  ResponseError,
  type InspectionRecord,
  type InspectionVector,
  type InspectionVectorReadback,
} from '@logos/sophia-sdk'
import type { CognitiveInspectionClient } from '../../lib/cognitive-inspection'
import { VectorEvidence } from './VectorEvidence'
import { vectorStatistics } from './vector-statistics'

const correlation = {
  lifeId: 'life-1',
  conversationId: 'conversation-1',
  requestId: 'request-1',
  sequence: 10,
  eventId: 'event-1',
}
const record: InspectionRecord = {
  recordId: 'event-1',
  producer: 'sophia',
  correlation,
  availability: 'available',
  outcome: 'committed',
  detail: { kind: 'receipt', status: 'committed' },
}
const sample: InspectionVector = {
  kind: 'outer_whole',
  index: 0,
  width: 4,
  dtype: 'complex64',
  digest: 'outer-whole-digest',
  real: [3, 0, 0, -4],
  imaginary: [4, 0, 2, 0],
}

function response(vector = sample): InspectionVectorReadback {
  return {
    recordId: record.recordId,
    correlation,
    availability: 'available',
    source: 'verified_retained',
    codecVersion: '1',
    outerWholeDigest: 'outer-whole-digest',
    materialWholeDigest: 'material-whole-digest',
    materialMemberCount: 4,
    cueMemberCount: 2,
    vector,
  }
}

function setup(
  vector = vi.fn(
    async (
      _record: InspectionRecord,
      kind: InspectionVector['kind'],
      index: number
    ) => response({ ...sample, kind, index })
  ),
  live = true
) {
  const client = { vector } as unknown as CognitiveInspectionClient
  const rendered = render(
    <VectorEvidence client={client} record={record} live={live} />
  )
  return { client, rendered, vector }
}

describe('Retained vector statistics', () => {
  it('measures complex magnitude, exact nonzero coordinates and L2 norm', () => {
    const stats = vectorStatistics(sample)
    expect(stats.magnitudes).toEqual([5, 0, 2, 4])
    expect(stats.nonzero).toBe(3)
    expect(stats.norm).toBeCloseTo(Math.sqrt(45))
    expect(stats.minimum).toBe(0)
    expect(stats.maximum).toBe(5)
    const realOnly = vectorStatistics({
      ...sample,
      real: [0, -2, 0, 3],
      imaginary: null,
    })
    expect(realOnly.nonzero).toBe(2)
    expect(realOnly.magnitudes).toEqual([0, 2, 0, 3])
  })

  it('rejects a malformed coordinate representation', () => {
    expect(() => vectorStatistics({ ...sample, width: 5 })).toThrow(
      /dimensions/
    )
    expect(() => vectorStatistics({ ...sample, imaginary: [1] })).toThrow(
      /dimensions/
    )
    expect(() => vectorStatistics({ ...sample, real: [NaN, 0, 0, 4] })).toThrow(
      /dimensions/
    )
  })
})

describe('Retained vector evidence', () => {
  it('does not access a live API in recorded mode', () => {
    const { vector } = setup(undefined, false)
    expect(
      screen.getByText(/No recorded vector coordinates/)
    ).toBeInTheDocument()
    expect(vector).not.toHaveBeenCalled()
    expect(
      screen.queryByRole('button', { name: /Read outer whole vector/ })
    ).not.toBeInTheDocument()
  })

  it('reads an actual vector explicitly and permits exact coordinate selection', async () => {
    const actual: InspectionVector = {
      ...sample,
      width: 2048,
      real: Array.from({ length: 2048 }, (_, index) =>
        index === 2047 ? -3 : 0
      ),
      imaginary: Array.from({ length: 2048 }, (_, index) =>
        index === 2047 ? 4 : 0
      ),
    }
    const vector = vi.fn(async () => response(actual))
    const { rendered } = setup(vector)
    expect(vector).not.toHaveBeenCalled()
    fireEvent.click(
      screen.getByRole('button', { name: 'Read outer whole vector' })
    )
    const map = await screen.findByRole('img', {
      name: 'Magnitude heatmap of 2048 retained coordinates',
    })
    expect(vector).toHaveBeenCalledTimes(1)
    expect(vector).toHaveBeenCalledWith(record, 'outer_whole', 0)
    expect(map.querySelectorAll('[data-coordinate]')).toHaveLength(2048)
    expect(screen.getByText('1 / 2048')).toBeInTheDocument()
    const last = map.querySelector('[data-coordinate="2047"]')
    expect(last).not.toBeNull()
    fireEvent.click(last!)
    expect(
      screen.getByRole('spinbutton', { name: 'Coordinate index' })
    ).toHaveValue(2047)
    const readout = rendered.container.querySelector(
      '.ci-vector-coordinate-values'
    )
    expect(readout).not.toBeNull()
    expect(within(readout! as HTMLElement).getByText('-3')).toBeInTheDocument()
    expect(within(readout! as HTMLElement).getByText('4')).toBeInTheDocument()
    expect(within(readout! as HTMLElement).getByText('5')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Phase' }))
    expect(
      screen.getByRole('img', {
        name: 'Phase heatmap of 2048 retained coordinates',
      })
    ).toBeInTheDocument()
    expect(screen.getByText(/zero magnitude has no phase/)).toBeInTheDocument()
    expect(vector).toHaveBeenCalledTimes(1)
  })

  it('reads a selected real member only within the actual count and keeps its scope', async () => {
    const { vector } = setup()
    fireEvent.click(
      screen.getByRole('button', { name: 'Read outer whole vector' })
    )
    fireEvent.click(
      await screen.findByRole('button', { name: /Material member.*4 retained/ })
    )
    const input = await screen.findByRole('spinbutton', {
      name: /Material member index/,
    })
    expect(input).toHaveAttribute('max', '3')
    fireEvent.change(input, { target: { value: '4' } })
    expect(screen.getByRole('button', { name: 'Read member' })).toBeDisabled()
    fireEvent.change(input, { target: { value: '3' } })
    fireEvent.click(screen.getByRole('button', { name: 'Read member' }))
    await waitFor(() =>
      expect(vector).toHaveBeenLastCalledWith(record, 'material_member', 3)
    )
    expect(await screen.findByText('Material member [3]')).toBeInTheDocument()
    expect(vector).toHaveBeenCalledTimes(3)
  })

  it('preserves an owner-reported unavailable status without generating coordinates', async () => {
    const vector = vi.fn(
      async (): Promise<InspectionVectorReadback> => ({
        recordId: record.recordId,
        correlation,
        source: 'unavailable',
        availability: 'unavailable',
        reason: 'Inactive life owner',
      })
    )
    setup(vector)
    fireEvent.click(
      screen.getByRole('button', { name: 'Read outer whole vector' })
    )
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(
        'Inactive life owner'
      )
    )
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    expect(screen.queryByText('Verified retained')).not.toBeInTheDocument()
  })

  it('identifies an older peer or missing vector operation explicitly', async () => {
    const vector = vi.fn(async () => {
      throw new ResponseError(new Response(null, { status: 404 }), 'Missing')
    })
    setup(vector)
    fireEvent.click(
      screen.getByRole('button', { name: 'Read outer whole vector' })
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /older peer may lack vector inspection/
    )
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })

  it('does not draw a mismatched occurrence or requested vector', async () => {
    const vector = vi.fn(async () => ({
      ...response(),
      recordId: 'other-occurrence',
    }))
    setup(vector)
    fireEvent.click(
      screen.getByRole('button', { name: 'Read outer whole vector' })
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /does not identify the requested occurrence/
    )
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })
})
