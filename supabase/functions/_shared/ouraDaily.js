/**
 * Oura daily API adapter. Keeps provider scores separate from AVAREN's own
 * readiness check-in and never writes workout, calorie intake, or activity logs.
 * Only documented daily fields and valid values are retained.
 */
export const OURA_DAILY_ENDPOINTS = Object.freeze(['daily_sleep','daily_readiness','daily_activity'])
const isoDay = (day) => typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) &&
  Number.isFinite(Date.parse(day+'T00:00:00Z')) &&
  new Date(day+'T00:00:00Z').toISOString().slice(0,10) === day
const score = (n) => Number.isInteger(n) && n >= 0 && n <= 100 ? n : null
const boundedInt = (n, max) => Number.isInteger(n) && n >= 0 && n <= max ? n : null
const validId = (id) => typeof id === 'string' && id.length > 0 && id.length <= 256 ? id : null

export function aggregateOuraDaily(sleep, readiness, activity) {
  const days = new Map()
  const collect = (entries, type) => {
    if (!Array.isArray(entries)) throw new Error('invalid_oura_daily_collection')
    for (const item of entries) {
      if (!item || !isoDay(item.day) || !validId(item.id)) continue
      const previous = days.get(item.day) ?? { day: item.day }
      if (type === 'daily_sleep') {
        previous.sleep_score = score(item.score)
        previous.sleep_source_id = validId(item.id)
      } else if (type === 'daily_readiness') {
        previous.readiness_score = score(item.score)
        previous.readiness_source_id = validId(item.id)
      } else if (type === 'daily_activity') {
        previous.activity_score = score(item.score)
        previous.steps = boundedInt(item.steps, 500000)
        previous.active_calories = boundedInt(item.active_calories, 50000)
        previous.activity_source_id = validId(item.id)
      }
      days.set(item.day, previous)
    }
  }
  collect(sleep,'daily_sleep')
  collect(readiness,'daily_readiness')
  collect(activity,'daily_activity')
  return [...days.values()].sort((a,b)=>a.day.localeCompare(b.day))
}
export const validateOuraDailyResponse = (payload) =>
  payload && typeof payload === 'object' && Array.isArray(payload.data) &&
  (payload.next_token == null || typeof payload.next_token === 'string')
