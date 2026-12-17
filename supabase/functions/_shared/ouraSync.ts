import { ensureOuraAccessToken } from './ouraSession.ts'
import { OURA_DAILY_ENDPOINTS, aggregateOuraDaily, validateOuraDailyResponse } from './ouraDaily.js'
import { nightlyOuraSleep } from './ouraSleep.js'

const selectColumns='day,sleep_score,readiness_score,activity_score,steps,active_calories,sleep_duration_minutes,average_hrv_ms,lowest_sleep_hr_bpm,synced_at'

export async function loadOuraDailyHistory(admin: any,userId: string) {
  const {data,error}=await admin.from('oura_daily_summaries')
    .select(selectColumns).eq('user_id',userId)
    .order('day',{ascending:false}).limit(14)
  if (error) throw new Error('daily_history_failed')
  return data ?? []
}
async function fetchOuraCollection(kind: string,token: string,start: string,end: string) {
  const allowed=new Set([...OURA_DAILY_ENDPOINTS,'sleep'])
  if (!allowed.has(kind)) throw new Error('invalid_oura_endpoint')
  const records:unknown[]=[]
  let nextToken:string|null=null
  const seen=new Set<string>()
  for(let page=0;page<5;page++){
    const url=new URL('https://api.ouraring.com/v2/usercollection/'+kind)
    url.searchParams.set('start_date',start)
    url.searchParams.set('end_date',end)
    if(nextToken)url.searchParams.set('next_token',nextToken)
    const result=await fetch(url,{
      headers:{Authorization:'Bearer '+token,Accept:'application/json'},
      redirect:'error',signal:AbortSignal.timeout(12000),
    })
    if(result.status===401||result.status===403)throw new Error('reconnect_required')
    if(!result.ok)throw new Error('oura_provider_unavailable')
    const payload=await result.json()
    if(!validateOuraDailyResponse(payload))throw new Error('invalid_daily_response')
    records.push(...payload.data)
    if(records.length>200)throw new Error('daily_limit_exceeded')
    nextToken=payload.next_token??null
    if(!nextToken)return records
    if(seen.has(nextToken))throw new Error('repeating_page_token')
    seen.add(nextToken)
  }
  throw new Error('daily_page_limit')
}
export async function syncOuraDailyForAthlete(admin: any,userId: string) {
  const {accessToken,version,syncVersion}=await ensureOuraAccessToken(admin,userId)
  const end=new Date().toISOString().slice(0,10)
  const today=new Date(end+'T12:00:00Z')
  const start=new Date(today.getTime()-13*86400000).toISOString().slice(0,10)
  const sleep=await fetchOuraCollection('daily_sleep',accessToken,start,end)
  const readiness=await fetchOuraCollection('daily_readiness',accessToken,start,end)
  const activity=await fetchOuraCollection('daily_activity',accessToken,start,end)
  const periods=await fetchOuraCollection('sleep',accessToken,start,end)
  const byDay=new Map(aggregateOuraDaily(sleep,readiness,activity).map(row=>[row.day,row]))
  for(const detail of nightlyOuraSleep(periods)){
    byDay.set(detail.day,{...(byDay.get(detail.day)??{day:detail.day}),...detail})
  }
  const rows=[...byDay.values()]
  // Even an empty provider result updates freshness only after all queries
  // succeed and connection/deletion epoch is checked under a database lock.
  const {data:saved,error}=await admin.rpc('oura_store_daily_summaries',{
    p_user_id:userId,p_token_version:version,
    p_sync_version:syncVersion,p_days:rows,
  })
  if(error||saved!==true)throw new Error('sync_permission_changed')
  return {count:rows.length,days:await loadOuraDailyHistory(admin,userId)}
}
