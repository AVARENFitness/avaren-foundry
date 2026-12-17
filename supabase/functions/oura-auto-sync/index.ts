import { createClient } from 'npm:@supabase/supabase-js@2.112.0'
import { syncOuraDailyForAthlete } from '../_shared/ouraSync.ts'

const json=(data:object,status=200)=>new Response(JSON.stringify(data),{
 status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'},
})
/** Server-to-server only. This function deliberately has verify_jwt=false,
 * and instead authenticates a 256-bit credential backed by Supabase Vault.
 * It does not accept a user-id from the request body or expose user data.
 */
Deno.serve(async(request:Request)=>{
 if(request.method!=='POST')return json({error:'method_not_allowed'},405)
 const candidate=request.headers.get('x-avaren-cron-secret')
 if(!candidate || candidate.length!==64)return json({error:'unauthorized'},401)
 try{
  const url=Deno.env.get('SUPABASE_URL')??''
  const service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')??''
  if(!url||!service)throw new Error('not_configured')
  const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}})
  const {data:authorized,error:authError}=await admin.rpc('avaren_verify_oura_cron',{
    p_candidate:candidate,
  })
  if(authError||authorized!==true)return json({error:'unauthorized'},401)
  if(Deno.env.get('OURA_OAUTH_ENABLED')!=='true')return json({disabled:true})
  // Only explicit opt-in accounts. Bounded batch and stale-first ordering.
  const {data:connections,error:queryError}=await admin.from('oura_connections')
    .select('user_id,last_daily_sync_at').eq('auto_sync_enabled',true)
    .order('last_daily_sync_at',{ascending:true,nullsFirst:true}).limit(12)
  if(queryError)throw new Error('connection_list_failed')
  let synced=0,skipped=0,failed=0
  for(const connection of connections??[]){
    if(connection.last_daily_sync_at &&
       Date.now()-Date.parse(connection.last_daily_sync_at)<2*3600*1000){
      skipped++;continue
    }
    try{
      await syncOuraDailyForAthlete(admin,connection.user_id)
      synced++
    }catch(error){
      failed++
      const code=error instanceof Error?error.message:'unknown'
      // Only store a categorical reason, never tokens/provider payloads.
      await admin.from('oura_connections').update({
        last_daily_sync_error:['reconnect_required','refresh_in_progress','not_connected'].includes(code)
          ?code:'sync_unavailable',
      }).eq('user_id',connection.user_id)
    }
  }
  return json({synced,skipped,failed})
 }catch{
  return json({error:'background_sync_unavailable'},503)
 }
})
