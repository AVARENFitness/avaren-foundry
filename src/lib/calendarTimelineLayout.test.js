import { describe, expect, it } from 'vitest'
import { buildCalendarDayTimeline, calendarTimeMinutes } from './calendarTimelineLayout'

const at = (id, time, duration, extra = {}) => ({
  id, startTime: time, durationMinutes: duration, status: 'scheduled', ...extra,
})

describe('calendar timeline positioning', () => {
  it('converts minutes safely and rejects invalid times', () => {
    expect(calendarTimeMinutes('09:30')).toBe(570)
    expect(calendarTimeMinutes('23:59:00')).toBe(1439)
    expect(calendarTimeMinutes('25:00')).toBeNull()
    expect(calendarTimeMinutes('08:99')).toBeNull()
    expect(calendarTimeMinutes(undefined)).toBeNull()
  })

  it('shows longer appointments proportionally and preserves original data', () => {
    const items = [at('short', '09:00', 30), at('long', '11:00', 90)]
    const data = buildCalendarDayTimeline(items)
    const short = data.events.find((event) => event.item.id === 'short')
    const long = data.events.find((event) => event.item.id === 'long')
    expect(long.heightPercent / short.heightPercent).toBe(3)
    expect(long.topPercent).toBeGreaterThan(short.topPercent)
    expect(items[0]).toEqual(at('short', '09:00', 30))
  })

  it('puts overlapping appointments side by side rather than hiding either one', () => {
    const data = buildCalendarDayTimeline([
      at('a', '09:00', 60),
      at('b', '09:30', 60),
      at('c', '10:30', 30),
    ])
    const a = data.events.find((event) => event.item.id === 'a')
    const b = data.events.find((event) => event.item.id === 'b')
    expect(a.columns).toBe(2)
    expect(b.columns).toBe(2)
    expect(a.column).not.toBe(b.column)
    expect(data.events).toHaveLength(3)
  })

  it('marks overlapping half-hour slots occupied but permits adjacent slots', () => {
    const data = buildCalendarDayTimeline([at('training', '09:15', 60)])
    expect(data.slots.find((s) => s.minute === 540).occupied).toBe(true)
    expect(data.slots.find((s) => s.minute === 570).occupied).toBe(true)
    expect(data.slots.find((s) => s.minute === 600).occupied).toBe(true)
    expect(data.slots.find((s) => s.minute === 630).occupied).toBe(false)
  })

  it('keeps cancelled or completed records visible but does not block their time', () => {
    const data = buildCalendarDayTimeline([
      at('cancelled', '10:00', 60, { status: 'cancelled' }),
      at('completed', '11:00', 30, { status: 'completed' }),
    ])
    expect(data.events).toHaveLength(2)
    expect(data.slots.find((s) => s.minute === 600).occupied).toBe(false)
    expect(data.slots.find((s) => s.minute === 660).occupied).toBe(false)
  })

  it('extends the hour grid for an appointment before 6 AM or beyond 9 PM', () => {
    const data = buildCalendarDayTimeline([at('early', '05:30', 30), at('late', '22:00', 90)])
    expect(data.startHour).toBe(5)
    expect(data.endHour).toBe(24)
    expect(data.events.every((entry) => entry.topPercent >= 0 && entry.heightPercent > 0)).toBe(true)
  })
})
