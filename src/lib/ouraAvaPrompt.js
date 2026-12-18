/**
 * Build a minimal, athlete-reviewed Oura prompt. It is never sent until the
 * athlete presses Send in AVA; no provider tokens or record IDs are included.
 */
export function buildOuraAvaPrompt(day, recoveryView = null) {
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day.day||'')) return ''
  const facts = ['Oura report day ' + day.day]
  const score=(key,label)=> {
    if(Number.isInteger(day[key])&&day[key]>=0&&day[key]<=100)
      facts.push(label+': '+day[key]+'/100')
  }
  score('sleep_score','sleep score')
  score('readiness_score','Oura readiness score')
  score('activity_score','activity score')
  if(Number.isInteger(day.sleep_duration_minutes)&&day.sleep_duration_minutes>=0)
    facts.push('nighttime sleep: '+day.sleep_duration_minutes+' minutes')
  if(day.average_hrv_ms!=null&&Number.isFinite(Number(day.average_hrv_ms))&&Number(day.average_hrv_ms)>=0)
    facts.push('nighttime average HRV: '+day.average_hrv_ms+' ms')
  if(day.lowest_sleep_hr_bpm!=null&&Number.isFinite(Number(day.lowest_sleep_hr_bpm))&&Number(day.lowest_sleep_hr_bpm)>0)
    facts.push('lowest sleep heart rate: '+day.lowest_sleep_hr_bpm+' bpm')
  if(facts.length===1)return ''
  if (recoveryView?.trend?.state === 'trend') {
    facts.push('recent three-day Oura readiness average: ' + recoveryView.trend.baselineScore + '/100')
    facts.push('Oura readiness trend: ' + recoveryView.trend.direction)
  } else if (recoveryView?.trend?.state === 'stale') {
    facts.push('Oura readiness readings are currently stale; do not interpret as current')
  } else {
    facts.push('not enough Oura readings for a meaningful trend')
  }
  if (recoveryView?.selfReport) {
    facts.push('separate AVAREN subjective readiness check-in: ' +
      recoveryView.selfReport.score + '/100')
  } else {
    facts.push('no completed AVAREN self-reported readiness score provided')
  }
  if (Number.isInteger(recoveryView?.trainingWeek)) {
    facts.push('AVAREN logged workouts over last seven days: ' +
      recoveryView.trainingWeek)
  }
  return 'Please help me interpret these optional Oura measurements: ' +
    facts.join('; ')+'. Explain evidence quality and the general recovery trend cautiously, distinguish device estimates from my subjective AVAREN check-in, and ask how I feel. If observations disagree, explain the uncertainty rather than averaging them. Do not make a medical diagnosis, prescribe intensity, or change an assigned workout.'
}
