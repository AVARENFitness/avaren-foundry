/**
 * Read-only Recovery Insights for the athlete's Oura history.
 * No diagnosis, performance prediction, score blending, workout mutation,
 * provider token processing, or coach sharing belongs in this layer.
 *
 * Inputs come from the authenticated athlete-only Oura history endpoint and
 * the existing AVA app packet. This module intentionally stays pure.
 */
const isoDate = (day) => {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false
  const timestamp = Date.parse(day + 'T12:00:00Z')
  return Number.isFinite(timestamp) &&
    new Date(timestamp).toISOString().slice(0, 10) === day
}
const score = value => Number.isInteger(value) && value >= 0 && value <= 100
const allowedDays = (rows) => {
  if (!Array.isArray(rows)) return []
  const byDay = new Map()
  for (const row of rows) {
    if (!row || !isoDate(row.day)) continue
    // First copy is already sorted newest-first by the authenticated server,
    // but sort here so our UI does not depend on response ordering.
    const previous = byDay.get(row.day)
    if (!previous || (!score(previous.readiness_score) && score(row.readiness_score))) byDay.set(row.day, row)
  }
  return [...byDay.values()].sort((a, b) => b.day.localeCompare(a.day)).slice(0, 14)
}
const daysBetween = (earlier, later) =>
  Math.round((Date.parse(later + 'T12:00:00Z') - Date.parse(earlier + 'T12:00:00Z')) / 86400000)
const localToday = (now) => [
  now.getFullYear(),
  String(now.getMonth() + 1).padStart(2, '0'),
  String(now.getDate()).padStart(2, '0'),
].join('-')

/** A cautious comparison with the prior three valid Oura reporting days. */
export function summarizeOuraReadinessTrend(rows, now = new Date()) {
  const ordered = allowedDays(rows)
  const measured = ordered.filter(row => score(row.readiness_score))
  const recent = measured[0]
  if (!recent) return { state:'no_data', headline:'No Oura readiness data yet', detail:'Sync Oura to see your available scores.', day:null }
  const daysOld = daysBetween(recent.day, localToday(now))
  // Future data might be a time zone boundary. Never compare future or stale days.
  if (daysOld < -1 || daysOld > 2) {
    return { state:'stale', headline:'Oura readiness has not updated recently', detail:'The latest available Oura readiness report is from ' + recent.day + '.', day:recent.day }
  }
  // Exclude scattered historical values; a trend must use recent days.
  const previous = measured.slice(1).filter(row =>
    daysBetween(row.day, recent.day) >= 1 && daysBetween(row.day, recent.day) <= 7
  ).slice(0, 3)
  if (previous.length < 3) {
    return { state:'baseline_building', headline:'Building your Oura trend', detail:'At least three recent Oura readiness days within the previous week are needed before showing a meaningful comparison.', day:recent.day }
  }
  const average = previous.reduce((total, row) => total + row.readiness_score, 0) / previous.length
  const change = Math.round(recent.readiness_score - average)
  const direction = Math.abs(change) <= 4 ? 'similar' : change < 0 ? 'lower' : 'higher'
  const headline = direction === 'similar'
    ? 'Oura readiness is close to your recent range'
    : direction === 'lower'
      ? 'Oura readiness is below your recent average'
      : 'Oura readiness is above your recent average'
  return {
    state:'trend', headline,
    detail:'Oura readiness: ' + recent.readiness_score + '/100 on ' + recent.day +
      '; prior three reported days averaged ' + Math.round(average) + '/100.',
    day:recent.day,
    direction,
    latestScore:recent.readiness_score,
    baselineScore:Math.round(average),
  }
}

/**
 * Preserve two independent sources of readiness. Self-reported AVAREN readiness
 * does not become a physiological measurement, and Oura is not a medical grade
 * readiness assessment.
 */
export function buildOuraRecoveryView(rows, avaPacket = null, now = new Date()) {
  const history = allowedDays(rows)
  const trend = summarizeOuraReadinessTrend(history, now)
  const latest = history[0] ?? null
  const checkIn = avaPacket?.readiness
  const selfReport = checkIn?.completed && score(checkIn?.score)
    ? { score:checkIn.score, status:typeof checkIn.status === 'string' ? checkIn.status : null }
    : null
  const sessionCount = avaPacket?.training?.recentSessionCount
  const trainingWeek = Number.isInteger(sessionCount) && sessionCount >= 0 && sessionCount <= 35
    ? sessionCount : null
  const evidence = []
  if (trend.state === 'trend') evidence.push(trend.detail)
  if (selfReport) evidence.push('AVAREN self-reported readiness: ' + selfReport.score + '/100' +
    (selfReport.status ? ' (' + selfReport.status.slice(0, 32) + ')' : '') + '.')
  if (trainingWeek != null) evidence.push('AVAREN logged workouts in the last seven days: ' + trainingWeek + '.')
  const sourceNote = 'Oura and AVAREN check-ins use different scoring systems and cannot be treated as the same measurement.'
  return {
    trend, latest, selfReport, trainingWeek, evidence,
    sourceNote,
    canCompare:trend.state === 'trend',
    // Never claim an athlete should change an assigned session from these values.
    guidance:'Compare these observations with how you feel today. Continue to follow your coach-assigned plan unless you and your coach decide otherwise.',
  }
}
