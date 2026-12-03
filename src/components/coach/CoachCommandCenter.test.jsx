import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import CoachCommandCenter from './CoachCommandCenter'
import { coachBackend } from '../../lib/coachBackend'
import { dateKey } from '../../lib/appointmentScheduling'

vi.mock('../../lib/coachBackend', () => ({
  coachBackend: {
    listScheduledSessions: vi.fn().mockResolvedValue([]),
  },
}))

vi.mock('./CoachTodaySchedule', () => ({
  default: () => <div data-testid="coach-today-schedule" />,
}))

vi.mock('./CoachAttentionQueue', () => ({
  default: () => null,
}))

vi.mock('./CoachSessionDetailHost', () => ({
  default: ({ children }) => children(() => {}),
}))

const basePortfolio = {
  hero: { activeClients: 1, activeAssignments: 0 },
  rosterEntries: [
    {
      client: { id: 'bc-jake', business_client_id: 'bc-jake', athlete_id: 'athlete-jake', status: 'active' },
      clientName: 'Jake',
      status: 'on_track',
      attentionCount: 0,
      card: {},
    },
  ],
  attentionQueue: [],
  reviewQueue: [],
}

beforeEach(() => {
  coachBackend.listScheduledSessions.mockReset().mockResolvedValue([])
})

describe('Coach Today schedule reliability', () => {
  const session = (id, status = 'scheduled') => ({
    id,
    business_client_id: 'bc-jake',
    session_date: dateKey(new Date()),
    start_time: '08:00',
    duration_minutes: 60,
    status,
  })

  const renderToday = () => render(
    <CoachCommandCenter
      clients={[{ id: 'bc-jake', business_client_id: 'bc-jake', status: 'active' }]}
      portfolio={basePortfolio}
      loading={false}
    />,
  )

  it('counts completed sessions as part of the full day', async () => {
    const today = dateKey(new Date())
    coachBackend.listScheduledSessions.mockImplementation(({ startDate, endDate }) =>
      startDate === today && endDate === today
        ? Promise.resolve([session('finished', 'completed'), session('later')])
        : Promise.resolve([]),
    )
    renderToday()
    await waitFor(() => {
      expect(screen.getByText('Sessions today').closest('article')).toHaveTextContent('2')
    })
    expect(screen.queryByText(/Some schedule details could not refresh/i)).not.toBeInTheDocument()
  })

  it('keeps real appointments visible when a secondary history request fails', async () => {
    const today = dateKey(new Date())
    coachBackend.listScheduledSessions.mockImplementation(({ startDate, endDate }) => {
      if (startDate < today && endDate === today) return Promise.reject(new Error('History unavailable'))
      if (startDate === today && endDate === today) return Promise.resolve([session('mary-lou')])
      return Promise.resolve([])
    })
    renderToday()
    await waitFor(() => {
      expect(screen.getByText('Sessions today').closest('article')).toHaveTextContent('1')
      expect(screen.getByRole('alert')).toHaveTextContent('Previous appointments are retained')
    })
    expect(screen.getByRole('button', { name: /retry schedule/i })).toBeInTheDocument()
  })

  it('does not erase the previous day count on a failed background refresh', async () => {
    const today = dateKey(new Date())
    coachBackend.listScheduledSessions.mockImplementation(({ startDate, endDate }) =>
      startDate === today && endDate === today
        ? Promise.resolve([session('first'), session('second')])
        : Promise.resolve([]),
    )
    renderToday()
    await waitFor(() =>
      expect(screen.getByText('Sessions today').closest('article')).toHaveTextContent('2'),
    )

    coachBackend.listScheduledSessions.mockRejectedValue(new Error('Temporary network issue'))
    fireEvent.focus(window)

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Previous appointments are retained')
    })
    expect(screen.getByText('Sessions today').closest('article')).toHaveTextContent('2')
  })
})

describe('CoachCommandCenter Add client', () => {
  it('opens add client flow instead of legacy invite validation', async () => {
    const user = userEvent.setup()
    const onAddClient = vi.fn()
    const onInvite = vi.fn()

    render(
      <CoachCommandCenter
        clients={[{ id: 'bc-jake', athlete_id: 'athlete-jake' }]}
        portfolio={basePortfolio}
        onAddClient={onAddClient}
        onInvite={onInvite}
        notice=""
      />,
    )

    await user.click(screen.getByRole('button', { name: /^add client$/i }))

    expect(onAddClient).toHaveBeenCalledTimes(1)
    expect(onInvite).not.toHaveBeenCalled()
    expect(
      screen.queryByText(/enter a valid athlete email/i),
    ).not.toBeInTheDocument()
  })

  it('does not show stale invite validation on command center', () => {
    render(
      <CoachCommandCenter
        clients={[{ id: 'bc-jake', athlete_id: 'athlete-jake' }]}
        portfolio={basePortfolio}
        notice=""
      />,
    )

    expect(
      screen.queryByText(/enter a valid athlete email/i),
    ).not.toBeInTheDocument()
  })
})

describe('CoachCommandCenter roster density', () => {
  const rosterEntries = Array.from({ length: 10 }, (_, index) => ({
    client: {
      id: `bc-${index}`,
      business_client_id: `bc-${index}`,
      status: 'active',
      linked_user_id: index % 2 === 0 ? `athlete-${index}` : null,
      athlete_id: index % 2 === 0 ? `athlete-${index}` : null,
    },
    clientName: `Client ${index + 1}`,
    attentionCount: index === 0 ? 1 : 0,
    intelligence:
      index === 0
        ? { attention: [{ id: 'inactive', title: 'Training gap detected' }] }
        : null,
    card: {},
  }))

  it('shows preview limit and routes to the Clients tab for full roster', async () => {
    const user = userEvent.setup()
    const onNavigateCoachScreen = vi.fn()

    render(
      <CoachCommandCenter
        clients={rosterEntries.map((entry) => entry.client)}
        portfolio={{ hero: { activeClients: 10 }, rosterEntries, attentionQueue: [] }}
        passAvaContextByBusinessClientId={{}}
        loading={false}
        portfolioLoading={false}
        onNavigateCoachScreen={onNavigateCoachScreen}
      />,
    )

    expect(screen.getAllByRole('button', { name: /^open client /i })).toHaveLength(6)
    expect(screen.getByText('6 of 10 active clients')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /show preview/i })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /open all 10 active clients/i }))
    expect(onNavigateCoachScreen).toHaveBeenCalledWith('clients')
    expect(coachBackend.listScheduledSessions).toHaveBeenCalled()
  })
})
