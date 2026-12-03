import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import CoachScheduleSessionSheet from '../components/CoachScheduleSessionSheet'
import { addDaysKey, dateKey, formatScheduleDateLong } from '../lib/appointmentScheduling'

const baseClients = [
  {
    id: '1',
    athlete_id: 'a1',
    athlete_email: 'athlete@example.com',
    coach_label: 'Jake',
  },
]

const baseDraft = {
  athleteId: 'a1',
  sessionDate: '2026-08-07',
  startTime: '09:00',
  durationMinutes: '60',
  coachNote: '',
}

describe('CoachScheduleSessionSheet', () => {
  it('keeps recurring controls optional for a one-off client appointment', async () => {
    const user = userEvent.setup()
    const draft = { ...baseDraft, recurrence: { enabled: false } }
    const onDraftChange = vi.fn()
    const onSubmit = vi.fn()
    const { rerender } = render(
      <CoachScheduleSessionSheet open clients={baseClients} draft={draft}
        onDraftChange={onDraftChange} onClose={vi.fn()} onSubmit={onSubmit} />,
    )
    expect(screen.queryByRole('group', { name: 'Repeat' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /more options/i }))
    expect(screen.getByRole('group', { name: 'Repeat' })).toBeInTheDocument()

    rerender(
      <CoachScheduleSessionSheet open clients={baseClients}
        draft={{ ...draft, coachNote: 'Bring bands' }}
        onDraftChange={onDraftChange} onClose={vi.fn()} onSubmit={onSubmit} />,
    )
    expect(screen.getByRole('group', { name: 'Repeat' })).toBeInTheDocument()
  })

  it('shows recurring settings when reopening an existing repeating draft', () => {
    render(
      <CoachScheduleSessionSheet open clients={baseClients}
        draft={{ ...baseDraft, recurrence: { enabled: true, mode: 'weekly', weekdays: [5] } }}
        onDraftChange={vi.fn()} onClose={vi.fn()} onSubmit={vi.fn()} />,
    )
    expect(screen.getByRole('group', { name: 'Repeat' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /more options · repeats/i })).toBeInTheDocument()
  })

  it('offers active connected and offline clients without archived clients in new bookings', async () => {
    const user = userEvent.setup()
    render(
      <CoachScheduleSessionSheet open
        clients={[
          { id: 'bc-offline', business_client_id: 'bc-offline', status: 'active', first_name: 'Mary Lou', linked_user_id: null },
          { id: 'bc-archive', business_client_id: 'bc-archive', status: 'archived', first_name: 'Past Client', linked_user_id: null },
        ]}
        draft={{ ...baseDraft, athleteId: '', businessClientId: '' }}
        onDraftChange={vi.fn()} onClose={vi.fn()} onSubmit={vi.fn()} />,
    )
    await user.click(screen.getByRole('button', { name: /select client/i }))
    expect(screen.getByRole('option', { name: 'Mary Lou' })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'Past Client' })).not.toBeInTheDocument()
  })

  it('filters a longer client roster without adding a scheduling step', async () => {
    const user = userEvent.setup()
    const clients = Array.from({ length: 8 }, (_, i) => ({
      id: String(i + 1), athlete_id: 'a' + (i + 1),
      coach_label: i === 5 ? 'Michelle' : 'Client ' + (i + 1),
    }))
    render(<CoachScheduleSessionSheet open clients={clients} draft={{ ...baseDraft, athleteId: '' }} onDraftChange={vi.fn()} onClose={vi.fn()} onSubmit={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: /select client/i }))
    await user.type(screen.getByRole('searchbox', { name: /search clients/i }), 'michelle')
    expect(screen.getByRole('option', { name: 'Michelle' })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'Client 1' })).not.toBeInTheDocument()
  })

  it('opens immediately as a focused dialog without requiring page scroll', () => {
    if (!document.getElementById('root')) {
      const root = document.createElement('div')
      root.id = 'root'
      document.body.appendChild(root)
    }

    render(
      <CoachScheduleSessionSheet
        open
        clients={baseClients}
        draft={baseDraft}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />,
    )

    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(document.querySelector('[data-app-ui-backdrop="open"]')).not.toBeNull()
    expect(screen.getByText('Jake')).toBeInTheDocument()
    expect(screen.getAllByText('Jake')).toHaveLength(1)
    expect(screen.getByText('Personal training')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^today$/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^tomorrow$/i })).not.toBeInTheDocument()
    expect(screen.queryByText('Today')).not.toBeInTheDocument()
    expect(screen.queryByText('Tomorrow')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^save personal training$/i })).toBeInTheDocument()
    expect(document.getElementById('root').style.position).toBe('fixed')
    expect(document.documentElement.style.overflow).toBe('hidden')
  })

  it('exposes a tappable native date field with the selected date visible', () => {
    render(
      <CoachScheduleSessionSheet
        open
        clients={baseClients}
        draft={baseDraft}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />,
    )

    const dateInput = screen.getByLabelText('Personal training date')
    expect(dateInput).toHaveAttribute('type', 'date')
    expect(dateInput).toHaveValue('2026-08-07')
    expect(dateInput).toHaveClass('coach-schedule-date-input')
    expect(
      screen.getByText(formatScheduleDateLong('2026-08-07')),
    ).toBeInTheDocument()
    expect(document.querySelector('.coach-schedule-hidden-date')).toBeNull()
  })

  it('uses a compact native five-minute time picker and duration presets', () => {
    const onDraftChange = vi.fn()
    render(
      <CoachScheduleSessionSheet
        open
        clients={baseClients}
        draft={{ ...baseDraft, startTime: '16:00', durationMinutes: '60' }}
        onDraftChange={onDraftChange}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />,
    )

    const time = screen.getByLabelText('Personal training start time')
    expect(time).toHaveAttribute('type', 'time')
    expect(time).toHaveAttribute('step', '300')
    expect(time).toHaveValue('16:00')
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(screen.getByRole('button', { name: '30 min' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '45 min' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '60 min' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '90 min' })).toBeNull()

    fireEvent.change(time, { target: { value: '16:35' } })
    expect(onDraftChange).toHaveBeenCalledWith(
      expect.objectContaining({ startTime: '16:35' }),
    )
  })

  it('persists a newly selected date into form state and submission', () => {
    const futureDate = addDaysKey(dateKey(new Date()), 14)
    const onDraftChange = vi.fn()
    const onSubmit = vi.fn()
    const draft = { ...baseDraft }

    const { rerender } = render(
      <CoachScheduleSessionSheet
        open
        clients={baseClients}
        draft={draft}
        onDraftChange={onDraftChange}
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />,
    )

    fireEvent.change(screen.getByLabelText('Personal training date'), {
      target: { value: futureDate },
    })

    expect(onDraftChange).toHaveBeenCalledWith({
      ...baseDraft,
      sessionDate: futureDate,
    })

    const nextDraft = { ...baseDraft, sessionDate: futureDate }
    rerender(
      <CoachScheduleSessionSheet
        open
        clients={baseClients}
        draft={nextDraft}
        onDraftChange={onDraftChange}
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />,
    )

    expect(screen.getByLabelText('Personal training date')).toHaveValue(futureDate)
    expect(
      screen.getByText(formatScheduleDateLong(futureDate)),
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /^save personal training$/i }))
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })

  it('keeps edit/reschedule date selection wired through draft changes', () => {
    const onDraftChange = vi.fn()

    render(
      <CoachScheduleSessionSheet
        open
        clients={baseClients}
        draft={{ ...baseDraft, sessionDate: '2026-09-01' }}
        onDraftChange={onDraftChange}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />,
    )

    expect(screen.getByLabelText('Personal training date')).toHaveValue('2026-09-01')
    fireEvent.change(screen.getByLabelText('Personal training date'), {
      target: { value: '2026-09-12' },
    })
    expect(onDraftChange).toHaveBeenCalledWith(
      expect.objectContaining({ sessionDate: '2026-09-12' }),
    )
  })

  it('closes exactly once on Escape when idle and does not dismiss an in-flight booking', () => {
    const onClose = vi.fn()
    const { rerender } = render(
      <CoachScheduleSessionSheet
        open clients={baseClients} draft={baseDraft}
        onClose={onClose} onSubmit={vi.fn()} />,
    )
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)

    onClose.mockClear()
    rerender(
      <CoachScheduleSessionSheet
        open submitting clients={baseClients} draft={baseDraft}
        onClose={onClose} onSubmit={vi.fn()} />,
    )
    fireEvent.keyDown(window, { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: /^close$/i }))
    expect(screen.getByRole('button', { name: /^close$/i })).toBeDisabled()
    expect(screen.getByRole('button', { name: /^cancel$/i })).toBeDisabled()
    expect(screen.getByRole('button', { name: /^save personal training$/i })).toBeDisabled()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('does not render when closed', () => {
    render(
      <CoachScheduleSessionSheet
        open={false}
        clients={[]}
        draft={baseDraft}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />,
    )

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('uses an opaque dropdown surface for client selection', async () => {
    const user = userEvent.setup()
    const scheduleCss = readFileSync(
      resolve(process.cwd(), 'src/styles/screens/coach-schedule.css'),
      'utf8',
    )

    render(
      <CoachScheduleSessionSheet
        open
        clients={[
          ...baseClients,
          {
            id: '2',
            athlete_id: 'a2',
            athlete_email: 'other@example.com',
            coach_label: 'Sam',
          },
        ]}
        draft={baseDraft}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />,
    )

    await user.click(document.querySelector('.coach-schedule-control--client'))

    const menu = document.querySelector('.coach-schedule-menu')
    expect(menu).not.toBeNull()
    expect(scheduleCss).toContain('background-color: #0d1014')
    expect(scheduleCss).toMatch(/z-index:\s*12/)
    expect(scheduleCss).toContain('.coach-schedule-date-input')
    expect(scheduleCss).not.toContain('.coach-schedule-hidden-date')
  })
  it('allows a business client without an athlete account to be scheduled', () => {
    const offlineClient = {
      id: 'business-1',
      business_client_id: 'business-1',
      display_name: 'Offline Client',
      athlete_id: null,
    }
    const offlineDraft = {
      ...baseDraft,
      athleteId: '',
      businessClientId: 'business-1',
    }

    render(
      <CoachScheduleSessionSheet
        open
        clients={[offlineClient]}
        draft={offlineDraft}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />,
    )

    expect(
      screen.getByRole('button', { name: /^save personal training$/i }),
    ).not.toBeDisabled()
  })

})
