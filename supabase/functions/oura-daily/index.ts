import { createClient } from 'npm:@supabase/supabase-js@2.112.0'
import { decryptSecret } from '../_shared/ouraCrypto.ts'
import { aggregateOuraDaily, OURA_DAILY_ENDPOINTS, validateOuraDailyResponse } from '../_shared/ouraDaily.js'

// Explicit origin allowlist. Do not use "*" with authenticated data.
const allowed = new Set([
  'https://avaren-foundry.vercel.app',
  'https://avaren-foundry-avarenfitness-projects.vercel.app',
  'https://avarenfitness.com',
  'https://avaren-foundry-git-feat-oura-oaut-6eb6ee-avarenfitness-projects.vercel.app',
])
const cors = (origin: string | null) => ({
  ...(origin && allowed.has(origin) ? { 'Access-Control-Allow-Origin': origin } : {}),
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store', 'Vary': 'Origin',
})
const respond = (body: object, status: number, origin: string | null) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(origin), 'Content-Type': 'application/json' } })
const dayWindow = () => {
  const today = new Date()
  const end = today.toISOString().slice(0,10)
  const past = new Date(Date.UTC(today.getUTCFullYear(),today.getUTCMonth(),today.getUTCDate()-13))
  return {start:past.toISOString().slice(0,10),end}
}
const fetchDaily = async (metric: string, token: string, start: string, end: string) => {
  const records: unknown[] = []
  let nextToken: string | null = null
  const seen = new Set<string>()
  // Explicit page/record limits and fixed API host prevent unbounded downloads
  // or dynamic provider URLs.
  for (let page = 0; page < 5; page++) {
    const address = new URL(`https://api.ouraring.com/v2/usercollection/${metric}`)
    address.searchParams.set('start_date',start)
    address.searchParams.set('end_date',end)
    if (nextToken) address.searchParams.set('next_token',nextToken)
    const response = await fetch(address, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(12000),
    })
    if (response.status === 401 || response.status === 403) throw new Error('authorization_expired')
    if (!response.ok) throw new Error('oura_provider_unavailable')
    const payload = await response.json()
    if (!validateOuraDailyResponse(payload)) throw new Error('invalid_daily_response')
    records.push(...payload.data)
    if (records.length > 200) throw new Error('daily_result_too_large')
    nextToken = payload.next_token ?? null
    if (!nextToken) return records
    if (seen.has(nextToken)) throw new Error('repeating_pagination_token')
    seen.add(nextToken)
  }
  throw new Error('daily_page_limit')
}

Deno.serve(async (request: Request) => {
  const origin = request.headers.get('origin')
  if (request.method === 'OPTIONS')
    return new Response(null,{ status:allowed.has(origin??'')?204:403, headers:cors(origin) })
  if (request.method !== 'POST') return respond({error:'method_not_allowed'},405,origin)
  if (!origin || !allowed.has(origin)) return respond({error:'origin_not_allowed'},403,origin)
  const auth = request.headers.get('Authorization')
  if (!auth?.startsWith('Bearer ')) return respond({error:'unauthorized'},401,origin)
  try {
    if (Deno.env.get('OURA_OAUTH_ENABLED') !== 'true') return respond({error:'not_enabled'},503,origin)
    const url = Deno.env.get('SUPABASE_URL') ?? ''
    const anon = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
    const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    if (!url || !anon || !service) throw new Error('not_configured')
    const client = createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}})
    const {data:identity,error:authError} = await client.auth.getUser(auth.slice(7))
    if (authError || !identity.user?.id) return respond({error:'unauthorized'},401,origin)
    const userId = identity.user.id
    let body: { action?: string } = {}
    try { body = await request.json() } catch { return respond({error:'invalid_body'},400,origin) }
    const admin = createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}})
    if (body.action === 'delete_data') {
      // Athlete controls their own imported Oura measurement retention.
      const {error:deletionError} = await admin.from('oura_daily_summaries')
        .delete().eq('user_id',userId)
      if (deletionError) throw new Error('oura_data_deletion_failed')
      return respond({deleted:true},200,origin)
    }
    if (body.action === 'history') {
      const {data,error} = await admin.from('oura_daily_summaries')
        .select('day,sleep_score,readiness_score,activity_score,steps,active_calories,synced_at')
        .eq('user_id',userId).order('day',{ascending:false}).limit(14)
      if (error) throw new Error('daily_history_read_failed')
      return respond({days:data??[]},200,origin)
    }
    if (body.action !== 'sync') return respond({error:'invalid_action'},400,origin)
    const {data:connection,error:readError} = await admin.from('oura_connections')
      .select('access_cipher,token_expires_at,refresh_status,updated_at')
      .eq('user_id',userId).maybeSingle()
    if (readError) throw new Error('connection_lookup_failed')
    if (!connection) return respond({error:'not_connected'},404,origin)
    if (connection.refresh_status !== 'active') return respond({error:'reconnect_required'},409,origin)
    // Avoid attempting provider calls on expired access tokens. Refreshing is
    // handled by the separately guarded Oura connection endpoint.
    if (Date.parse(connection.token_expires_at) < Date.now()+30_000)
      return respond({error:'token_refresh_required'},409,origin)

    const token = await decryptSecret(connection.access_cipher)
    const {start,end} = dayWindow()
    const results: Record<string,unknown[]> = {}
    for (const metric of OURA_DAILY_ENDPOINTS)
      results[metric] = await fetchDaily(metric,token,start,end)
    const rows = aggregateOuraDaily(
      results.daily_sleep,results.daily_readiness,results.daily_activity,
    )
    // Use a single upsert after all three provider calls succeed; never write
    // partial/placeholder readings if the API errors. Keep source provenance.
    if (rows.length) {
      const {data:previous,error:existingError} = await admin.from('oura_daily_summaries')
        .select('day,sleep_score,readiness_score,activity_score,steps,active_calories,sleep_source_id,readiness_source_id,activity_source_id')
        .eq('user_id',userId).gte('day',start).lte('day',end)
      if (existingError) throw new Error('daily_existing_read_failed')
      const oldByDay = new Map((previous??[]).map(row=>[row.day,row]))
      const incoming = rows.map(row => ({
        ...(oldByDay.get(row.day)??{}), ...row, user_id:userId,
        synced_at:new Date().toISOString(),
      }))
      const {error:saveError} = await admin.from('oura_daily_summaries')
        .upsert(incoming,{onConflict:'user_id,day'})
      if (saveError) throw new Error('daily_summary_save_failed')
    }
    const {data:history,error:historyError} = await admin.from('oura_daily_summaries')
      .select('day,sleep_score,readiness_score,activity_score,steps,active_calories,synced_at')
      .eq('user_id',userId).order('day',{ascending:false}).limit(14)
    if (historyError) throw new Error('daily_history_read_failed')
    return respond({synced:true,count:rows.length,days:history??[]},200,origin)
  } catch (err) {
    // No user IDs, access tokens, provider URLs or raw measurements in logs.
    const message = err instanceof Error ? err.message : 'unknown'
    console.error('Oura daily sync unavailable',message)
    return respond({error:message==='authorization_expired'?'reconnect_required':'sync_unavailable'},503,origin)
  }
})
