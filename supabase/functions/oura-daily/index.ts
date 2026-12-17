import { createClient } from 'npm:@supabase/supabase-js@2.112.0'
import { loadOuraDailyHistory, syncOuraDailyForAthlete } from '../_shared/ouraSync.ts'

const allowed=new Set([
 'https://avaren-foundry.vercel.app',
 'https://avaren-foundry-avarenfitness-projects.vercel.app',
 'https://avarenfitness.com',
 'https://avaren-foundry-git-feat-oura-oaut-6eb6ee-avarenfitness-projects.vercel.app',
])
const cors=(origin:string|null)=>({
 ...(origin&&allowed.has(origin)?{'Access-Control-Allow-Origin':origin}:{}),
 'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info',
 'Access-Control-Allow-Methods':'POST, OPTIONS',
 'Cache-Control':'no-store','Vary':'Origin',
})
const respond=(body:object,status:number,origin:string|null)=>
 new Response(JSON.stringify(body),{status,headers:{...cors(origin),'Content-Type':'application/json'}})

Deno.serve(async(request:Request)=>{
 const origin=request.headers.get('origin')
 if(request.method==='OPTIONS')
   return new Response(null,{status:allowed.has(origin??'')?204:403,headers:cors(origin)})
 if(request.method!=='POST')return respond({error:'method_not_allowed'},405,origin)
 if(!origin||!allowed.has(origin))return respond({error:'origin_not_allowed'},403,origin)
 const auth=request.headers.get('Authorization')
 if(!auth?.startsWith('Bearer '))return respond({error:'unauthorized'},401,origin)
 try {
   const url=Deno.env.get('SUPABASE_URL')??''
   const anon=Deno.env.get('SUPABASE_ANON_KEY')??''
   const service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')??''
   if(!url||!anon||!service)throw new Error('not_configured')
   const client=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}})
   const {data:identity,error:authError}=await client.auth.getUser(auth.slice(7))
   if(authError||!identity.user?.id)return respond({error:'unauthorized'},401,origin)
   const userId=identity.user.id
   let body:{action?:string}={}
   try{body=await request.json()}catch{return respond({error:'invalid_body'},400,origin)}
   const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}})
   if(body.action==='delete_data'){
     const {data,error}=await admin.rpc('oura_delete_daily_summaries',{p_user_id:userId})
     if(error||data!==true)throw new Error('oura_delete_failed')
     return respond({deleted:true},200,origin)
   }
   if(body.action==='history'){
     const [days,{data:connection,error}]=await Promise.all([
       loadOuraDailyHistory(admin,userId),
       admin.from('oura_connections').select('last_daily_sync_at,auto_sync_enabled')
        .eq('user_id',userId).maybeSingle(),
     ])
     if(error)throw new Error('oura_status_failed')
     return respond({days,lastSyncedAt:connection?.last_daily_sync_at??null,
       automaticSync:Boolean(connection?.auto_sync_enabled)},200,origin)
   }
   if(body.action!=='sync')return respond({error:'invalid_action'},400,origin)
   if(Deno.env.get('OURA_OAUTH_ENABLED')!=='true')
     return respond({error:'sync_disabled'},503,origin)
   const result=await syncOuraDailyForAthlete(admin,userId)
   return respond({...result,synced:true,lastSyncedAt:new Date().toISOString()},200,origin)
 }catch(error){
   const code=error instanceof Error?error.message:'unknown'
   console.error('Oura data request failed',code)
   return respond({error:['reconnect_required','not_connected','refresh_in_progress'].includes(code)?code:'sync_unavailable'},
     code==='reconnect_required'?409:503,origin)
 }
})
