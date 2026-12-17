/**
 * Extract only Oura's primary nightly "long_sleep" period. Avoid mixing naps
 * with overnight sleep and avoid deriving a false HRV from daily readiness.
 */
const inRange = (value, min, max) =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
const validId = id => typeof id === 'string' && id.length > 0 && id.length <= 256
const validDay = day => typeof day === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(day) &&
  Number.isFinite(Date.parse(day + 'T12:00:00Z')) &&
  new Date(day + 'T12:00:00Z').toISOString().slice(0,10) === day

export function nightlyOuraSleep(periods = []) {
  if (!Array.isArray(periods)) throw new Error('invalid_oura_sleep_periods')
  const byDay = new Map()
  for (const period of periods) {
    if (!period || period.type !== 'long_sleep' || !validId(period.id) ||
        !validDay(period.day)) continue
    const seconds = period.total_sleep_duration
    const minutes = Number.isInteger(seconds) && inRange(seconds,0,86400)
      ? Math.round(seconds / 60) : null
    const hr = inRange(period.lowest_heart_rate,20,250) ? period.lowest_heart_rate : null
    const hrv = inRange(period.average_hrv,0,500) ? period.average_hrv : null
    const previous = byDay.get(period.day)
    // Multiple qualifying periods on one day: prefer the longest verified one.
    if (previous && (previous.sleep_duration_minutes ?? -1) >= (minutes ?? -1)) continue
    byDay.set(period.day, {
      day: period.day,
      sleep_detail_source_id: period.id,
      sleep_duration_minutes: minutes,
      average_hrv_ms: hrv,
      lowest_sleep_hr_bpm: hr,
    })
  }
  return [...byDay.values()].sort((a,b)=>a.day.localeCompare(b.day))
}
