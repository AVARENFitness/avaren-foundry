/**
 * Build a minimal, athlete-reviewed Oura prompt. It is never sent until the
 * athlete presses Send in AVA; no provider tokens or record IDs are included.
 */
export function buildOuraAvaPrompt(day) {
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
  return 'Please help me interpret these optional Oura measurements: ' +
    facts.join('; ')+'. Explain the general recovery trend cautiously, distinguish device estimates from my AVAREN check-in, and ask about how I feel. Do not modify a workout or make a medical diagnosis.'
}
