export const calendarTimeMinutes = (value) => {
  const match = /^(\d{1,2}):(\d{2})/.exec(String(value ?? ''))
  if (!match) return null
  const hour = Number(match[1])
  const minute = Number(match[2])
  if (hour > 23 || minute > 59) return null
  return hour * 60 + minute
}

const eventDuration = (item) => {
  const duration = Number(item.durationMinutes ?? item.duration_minutes ?? 60)
  return Number.isFinite(duration) && duration > 0 ? duration : 60
}

export const buildCalendarDayTimeline = (items = [], { startHour = 6, endHour = 21 } = {}) => {
  const timed = (items ?? []).map((item, originalIndex) => {
    const start = calendarTimeMinutes(item.startTime ?? item.start_time)
    if (start == null) return null
    return {
      item,
      originalIndex,
      start,
      end: Math.min(1440, start + eventDuration(item)),
    }
  }).filter((item) => item && item.end > item.start)
    .sort((a, b) => a.start - b.start || b.end - a.end || a.originalIndex - b.originalIndex)

  const firstHour = Math.max(0, Math.min(startHour, Math.floor((timed[0]?.start ?? startHour * 60) / 60)))
  const lastEventEnd = timed.reduce((max, event) => Math.max(max, event.end), endHour * 60)
  const lastHour = Math.min(24, Math.max(firstHour + 1, Math.ceil(lastEventEnd / 60)))
  const rangeStart = firstHour * 60
  const rangeEnd = lastHour * 60
  const minutes = rangeEnd - rangeStart

  // Partition events into connected overlap groups. Each group receives the
  // fewest columns required for concurrent sessions, without obscuring events.
  const groups = []
  let group = []
  let groupEnd = -1
  for (const event of timed) {
    if (group.length && event.start >= groupEnd) {
      groups.push(group)
      group = []
      groupEnd = -1
    }
    group.push(event)
    groupEnd = Math.max(groupEnd, event.end)
  }
  if (group.length) groups.push(group)

  const positioned = groups.flatMap((events) => {
    const columnEnds = []
    const assigned = events.map((event) => {
      let column = columnEnds.findIndex((end) => end <= event.start)
      if (column < 0) {
        column = columnEnds.length
        columnEnds.push(event.end)
      } else {
        columnEnds[column] = event.end
      }
      return { ...event, column }
    })
    return assigned.map((event) => ({
      ...event,
      columns: columnEnds.length,
      topPercent: (event.start - rangeStart) / minutes * 100,
      heightPercent: (event.end - event.start) / minutes * 100,
    }))
  })

  const blocking = timed.filter(({ item }) =>
    String(item.status ?? 'scheduled').toLowerCase() === 'scheduled',
  )
  const slots = []
  for (let minute = rangeStart; minute < rangeEnd; minute += 30) {
    slots.push({
      minute,
      occupied: blocking.some((item) => minute < item.end && minute + 30 > item.start),
    })
  }

  return {
    startHour: firstHour,
    endHour: lastHour,
    minutes,
    events: positioned,
    slots,
    hours: Array.from({ length: lastHour - firstHour + 1 }, (_, i) => firstHour + i),
  }
}
