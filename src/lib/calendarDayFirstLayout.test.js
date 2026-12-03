import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const coach = readFileSync(resolve(process.cwd(), 'src/components/CoachSessionCalendar.jsx'), 'utf8')
const athlete = readFileSync(resolve(process.cwd(), 'src/screens/AthleteInPersonScheduleScreen.jsx'), 'utf8')
const styles = readFileSync(resolve(process.cwd(), 'src/styles/screens/calendar-shared-polish.css'), 'utf8')

describe('full-screen day-first calendar controls', () => {
  it('lets a coach create both a client appointment and a personal block on the selected date', () => {
    expect(coach).toContain('aria-label="Schedule training on selected day"')
    expect(coach).toContain('aria-label="Add private event on selected day"')
    expect(coach).toContain('onClick={openScheduleComposer}')
    expect(coach).toContain('onClick={openPrivateEventComposer}')
    expect(coach).toContain('sessionDate: selectedDayKey')
    expect(coach).toContain('createCoachCalendarEventDraft(selectedDayKey)')
  })

  it('lets athletes add an event from month/week selection and day detail', () => {
    expect(athlete).toContain('aria-label="Add an event to selected day"')
    expect(athlete).toContain('aria-label="Add event on this day"')
    expect(athlete).toContain('onClick={openAddEvent}')
    expect(athlete).toContain('createAthleteCalendarEventDraft(selectedDayKey)')
  })

  it('uses the available calendar width and keeps mobile actions thumb sized', () => {
    expect(styles).toContain('.coach-shell--calendar .coach-shell-main')
    expect(styles).toContain('.app-shell--calendar main.screen')
    expect(styles).toContain('max-width: none;')
    expect(styles).toContain('.avaren-calendar-day-actions')
    expect(styles).toContain('min-height: 40px;')
    expect(styles).toContain('env(safe-area-inset-left)')
  })
})
