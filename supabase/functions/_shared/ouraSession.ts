import { decryptSecret, encryptSecret } from './ouraCrypto.ts'
import { validateOuraTokenPayload } from './ouraProtocol.js'
import { shouldRefreshOura, isOuraRefreshLeaseExpired, OURA_REFRESH_LEASE_MS } from './ouraRefreshPolicy.js'

/**
 * Server-only refresh. Never retry a refresh token after an uncertain network
 * outcome. Compare-and-swap lease prevents concurrent use of single-use tokens.
 */
export async function ensureOuraAccessToken(admin: any, userId: string) {
  const { data: current, error } = await admin.from('oura_connections')
    .select('access_cipher,refresh_cipher,refresh_status,refresh_lease_until,token_expires_at,token_version,daily_sync_version')
    .eq('user_id',userId).maybeSingle()
  if (error || !current) throw new Error('not_connected')
  if (isOuraRefreshLeaseExpired(current)) throw new Error('reconnect_required')
  const decision = shouldRefreshOura(current)
  if (decision === 'not_due') {
    return { accessToken: await decryptSecret(current.access_cipher),
      version: current.token_version, syncVersion:current.daily_sync_version }
  }
  if (decision !== 'refresh') throw new Error(decision)
  const leaseId=crypto.randomUUID()
  const {data:claimed,error:claimError}=await admin.from('oura_connections')
    .update({refresh_status:'refreshing',refresh_lease_id:leaseId,
      refresh_lease_until:new Date(Date.now()+OURA_REFRESH_LEASE_MS).toISOString()})
    .eq('user_id',userId).eq('refresh_status','active')
    .eq('token_version',current.token_version)
    .select('refresh_cipher,token_version').maybeSingle()
  if (claimError || !claimed) throw new Error('refresh_in_progress')
  try {
    const clientId=Deno.env.get('OURA_CLIENT_ID')
    const clientSecret=Deno.env.get('OURA_CLIENT_SECRET')
    if (!clientId || !clientSecret) throw new Error('oauth_not_configured')
    const response=await fetch('https://api.ouraring.com/oauth/token',{
      method:'POST',redirect:'error',headers:{'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},
      body:new URLSearchParams({grant_type:'refresh_token',
        refresh_token:await decryptSecret(claimed.refresh_cipher),
        client_id:clientId,client_secret:clientSecret}),signal:AbortSignal.timeout(10000),
    })
    if (!response.ok) throw new Error('provider_refresh_failed')
    const token=validateOuraTokenPayload(await response.json())
    if (!token) throw new Error('provider_refresh_invalid')
    const {data:saved,error:saveError}=await admin.from('oura_connections').update({
      access_cipher:await encryptSecret(token.accessToken),
      refresh_cipher:await encryptSecret(token.refreshToken),
      token_expires_at:new Date(Date.now()+token.expiresIn*1000).toISOString(),
      token_version:Number(claimed.token_version)+1,
      refresh_status:'active',refresh_lease_id:null,refresh_lease_until:null,
      updated_at:new Date().toISOString(),
    }).eq('user_id',userId).eq('token_version',claimed.token_version)
      .eq('refresh_lease_id',leaseId).eq('refresh_status','refreshing')
      .select('daily_sync_version').maybeSingle()
    if (saveError || !saved) throw new Error('rotation_commit_failed')
    return {accessToken:token.accessToken,
      version:Number(claimed.token_version)+1,syncVersion:saved.daily_sync_version}
  } catch {
    await admin.from('oura_connections').update({
      refresh_status:'reconnect_required',refresh_lease_id:null,refresh_lease_until:null,
    }).eq('user_id',userId).eq('token_version',claimed.token_version)
      .eq('refresh_lease_id',leaseId).eq('refresh_status','refreshing')
    throw new Error('reconnect_required')
  }
}
