import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  mockFetchSuccess,
  mockFetchError,
  resetFetchMock,
} from '../__tests__/setup'
import Forecasts from './Forecasts'

const action = {
  sequence: 4,
  occurred_at: '2027-01-10T12:00:00Z',
  kind: 'action',
  source: 'replayed',
  status: 'correct',
  critic_positive: false,
  actor_positive: false,
  prediction: true,
  actual: true,
  support: 3,
  probability: 0.75,
}
const reviews = [
  action,
  {
    ...action,
    sequence: 6,
    occurred_at: '2027-01-14T12:00:00Z',
    kind: 'adoption',
    source: 'recorded',
    status: 'wrong',
    actual: false,
  },
  {
    sequence: 9,
    occurred_at: '2027-01-16T12:00:00Z',
    kind: 'action',
    source: 'replayed',
    status: 'abstained',
    critic_positive: true,
    support: 0,
    actual: false,
  },
]
const result = { life_id: 'demo', high_watermark: 11, pending_rows: 1, reviews }
function change(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}
function run() {
  fireEvent.click(screen.getByRole('button', { name: 'Run report' }))
}
function decisions() {
  return within(screen.getByRole('table', { name: 'Reviewed decisions' }))
}
function reset() {
  fireEvent.click(screen.getByRole('button', { name: 'Reset selection' }))
}

describe('Manual forecasting', () => {
  beforeEach(resetFetchMock)
  it('runs on demand, retains negative signals and compares only scored pairs', async () => {
    mockFetchSuccess(result)
    render(<Forecasts />)
    change('Memory life', 'demo')
    change('First sequence', '4')
    change('Last sequence', '9')
    expect(fetch).not.toHaveBeenCalled()
    run()
    expect(await screen.findByText('50.0%')).toBeInTheDocument()
    const url = new URL(String(vi.mocked(fetch).mock.calls[0][0]))
    expect(url.pathname).toBe('/diagnostics/cognition/forecasts')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      life_id: 'demo',
      start_sequence: '4',
      end_sequence: '9',
    })
    const critic = within(
      screen.getByRole('table', { name: 'Paired comparisons' })
    ).getAllByRole('row')[1]
    expect(
      within(critic)
        .getAllByRole('cell')
        .map(c => c.textContent)
    ).toEqual(['2', '1', '1', '0', '0'])
    change('First sequence', '6')
    change('Last sequence', '6')
    expect(decisions().getByText('#6')).toBeInTheDocument()
    expect(decisions().queryByText('#4')).toBeNull()
    expect(screen.getByText('0.0%')).toBeInTheDocument()
    change('First sequence', '3')
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.getByText(/wider range/)).toBeInTheDocument()
    reset()
    expect(decisions().getAllByRole('row')).toHaveLength(4)
    expect(fetch).toHaveBeenCalledTimes(1)
  })
  it.each([
    ['First sequence', '10'],
    ['Last sequence', '0'],
  ])(
    'resets an invalid %s to the loaded selection without rerunning',
    async (field, value) => {
      mockFetchSuccess(result)
      render(<Forecasts />)
      change('First sequence', '4')
      change('Last sequence', '9')
      run()
      await screen.findByText('#4')
      change('Result', 'correct')
      change(field, value)
      expect(screen.getByRole('alert')).toHaveTextContent('ascending order')
      expect(screen.getByRole('button', { name: 'Run report' })).toBeDisabled()
      expect(screen.queryByRole('table')).toBeNull()
      reset()
      expect(screen.queryByRole('alert')).toBeNull()
      expect(screen.getByLabelText('First sequence')).toHaveValue(4)
      expect(screen.getByLabelText('Last sequence')).toHaveValue(9)
      expect(screen.getByLabelText('Result')).toHaveValue('')
      expect(decisions().getAllByRole('row')).toHaveLength(4)
      expect(fetch).toHaveBeenCalledTimes(1)
    }
  )
  it('intersects filters, handles local dates and separates abstentions from errors', async () => {
    mockFetchSuccess(result)
    render(<Forecasts />)
    run()
    await screen.findByText('#4')
    change('From date', '2027-01-12')
    change('Through date', '2027-01-15')
    change('Choice', 'adoption')
    change('Source', 'recorded')
    change('Critic', 'No')
    expect(decisions().getAllByRole('row')).toHaveLength(2)
    change('Result', 'correct')
    expect(screen.getByText(/No reviews match/)).toBeInTheDocument()
    reset()
    change('Result', 'abstained')
    expect(screen.getByText(/0 scored · 1 reviewed/)).toBeInTheDocument()
    expect(screen.queryByText('0.0%')).toBeNull()
    expect(fetch).toHaveBeenCalledTimes(1)
  })
  it('blocks reversed bounds, handles empty lives, and keeps service failures visible', async () => {
    mockFetchSuccess({ ...result, reviews: [] })
    mockFetchError('hidden details', 403)
    render(<Forecasts />)
    change('First sequence', '10')
    change('Last sequence', '5')
    expect(screen.getByRole('button', { name: 'Run report' })).toBeDisabled()
    expect(fetch).not.toHaveBeenCalled()
    change('Last sequence', '10')
    run()
    expect(await screen.findByText(/No reviewed decisions/)).toBeInTheDocument()
    run()
    expect(await screen.findByRole('alert')).toHaveTextContent('denied access')
    expect(screen.queryByText(/hidden details/)).toBeNull()
    expect(screen.queryByText(/No reviewed decisions/)).toBeNull()
  })
  it('pages the loaded results and returns to the first page on filter changes', async () => {
    mockFetchSuccess({
      ...result,
      high_watermark: 29,
      reviews: Array.from({ length: 26 }, (_, i) => ({
        ...action,
        sequence: i + 1,
      })),
    })
    render(<Forecasts />)
    run()
    await screen.findByText('#26')
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(decisions().getByText('#1')).toBeInTheDocument()
    change('Result', 'correct')
    expect(decisions().getByText('#26')).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})
